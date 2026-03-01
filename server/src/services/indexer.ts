import path from "path";
import { getTextContentWithPages } from "../utils/fileContent.js";
import { getQdrantClient, getEmbeddings } from "./vectorStore.js";
import { insertChunkFts } from "../db/index.js";
import { RecursiveCharacterTextSplitter } from "@langchain/textsplitters";
import { randomUUID } from "crypto";

const COLLECTION = "knowledgesync_docs";
const VECTOR_SIZE = 1536;

const splitter = new RecursiveCharacterTextSplitter({
  chunkSize: 800,
  chunkOverlap: 120,
});

export async function ensureCollection(): Promise<void> {
  const qdrant = getQdrantClient();
  const collections = await qdrant.getCollections();
  const exists = collections.collections.some((c) => c.name === COLLECTION);
  if (exists) return;
  await qdrant.createCollection(COLLECTION, {
    vectors: {
      size: VECTOR_SIZE,
      distance: "Cosine",
    },
  });
}

function pageOffsets(pages: string[]): number[] {
  const offsets: number[] = [0];
  let acc = 0;
  for (const p of pages) {
    acc += p.length;
    offsets.push(acc);
  }
  return offsets;
}

function pagesForChunk(chunkStart: number, chunkEnd: number, offsets: number[]): number[] {
  const indices: number[] = [];
  for (let i = 0; i < offsets.length - 1; i++) {
    const segStart = offsets[i];
    const segEnd = offsets[i + 1];
    if (chunkStart < segEnd && chunkEnd > segStart) indices.push(i + 1);
  }
  return indices;
}

/**
 * Chunks the document at filePath, embeds chunks, and upserts to Qdrant with doc_id, document_title, and page or pages in payload.
 */
export async function indexDocumentToQdrant(
  docId: string,
  filePath: string,
  documentTitle: string
): Promise<{ chunksIndexed: number }> {
  const absolutePath = path.isAbsolute(filePath) ? filePath : path.resolve(filePath);
  const { pages, fullText } = await getTextContentWithPages(absolutePath);
  if (!fullText.trim()) return { chunksIndexed: 0 };

  const chunks = await splitter.splitText(fullText);
  if (chunks.length === 0) return { chunksIndexed: 0 };

  const offsets = pageOffsets(pages);
  let searchFrom = 0;
  const payloads: {
    doc_id: string;
    text: string;
    document_title: string;
    page?: number;
    pages?: number[];
    start_char?: number;
    end_char?: number;
  }[] = [];
  for (const chunk of chunks) {
    const idx = fullText.indexOf(chunk, searchFrom);
    const chunkStart = idx >= 0 ? idx : searchFrom;
    const chunkEnd = chunkStart + chunk.length;
    if (idx >= 0) searchFrom = idx + 1;
    const pageList = pagesForChunk(chunkStart, chunkEnd, offsets);
    const base = { doc_id: docId, text: chunk, document_title: documentTitle };
    if (pageList.length === 1) {
      const pageNum = pageList[0];
      const pageStart = offsets[pageNum - 1];
      const start_char = chunkStart - pageStart;
      const end_char = chunkEnd - pageStart;
      payloads.push({ ...base, page: pageNum, start_char, end_char });
    } else if (pageList.length > 1) {
      payloads.push({ ...base, pages: pageList });
    } else {
      payloads.push(base);
    }
  }

  await ensureCollection();
  const embed = getEmbeddings();
  const vectors = await embed.embedDocuments(chunks);
  const qdrant = getQdrantClient();

  const points = chunks.map((chunk, i) => ({
    id: randomUUID(),
    vector: vectors[i],
    payload: payloads[i],
  }));

  await qdrant.upsert(COLLECTION, {
    wait: true,
    points,
  });

  for (const p of payloads) {
    insertChunkFts(p.text, p.doc_id, p.document_title, p.page ?? null);
  }

  return { chunksIndexed: points.length };
}
