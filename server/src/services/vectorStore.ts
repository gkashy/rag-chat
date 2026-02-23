import { QdrantClient } from "@qdrant/js-client-rest";
import { OpenAIEmbeddings } from "@langchain/openai";

const COLLECTION = "knowledgesync_docs";
const QDRANT_URL = process.env.QDRANT_URL ?? "http://localhost:6333";

let client: QdrantClient | null = null;
let embeddings: OpenAIEmbeddings | null = null;

/** Returns the singleton Qdrant client (url from QDRANT_URL env or localhost:6333). */
export function getQdrantClient(): QdrantClient {
  if (!client)
    client = new QdrantClient({ url: QDRANT_URL, checkCompatibility: false });
  return client;
}

/** Returns the singleton OpenAI embeddings model (text-embedding-3-small). */
export function getEmbeddings(): OpenAIEmbeddings {
  if (!embeddings) {
    embeddings = new OpenAIEmbeddings({ modelName: "text-embedding-3-small" });
  }
  return embeddings;
}

export interface SearchHit {
  id: string;
  score: number;
  payload: {
    doc_id: string;
    text?: string;
    document_title?: string;
    page?: number;
    pages?: number[];
    start_char?: number;
    end_char?: number;
  };
}

/**
 * Embeds the query and runs similarity search against the Qdrant collection.
 * Returns up to `limit` hits with id, score, and payload. Returns [] if the collection does not exist.
 */
export async function searchSimilar(
  query: string,
  limit: number = 10
): Promise<SearchHit[]> {
  const qdrant = getQdrantClient();
  const embed = getEmbeddings();
  const [queryVector] = await embed.embedDocuments([query]);

  const collections = await qdrant.getCollections();
  const exists = collections.collections.some((c) => c.name === COLLECTION);
  if (!exists) {
    return [];
  }

  const points = await qdrant.search(COLLECTION, {
    vector: queryVector,
    limit,
    with_payload: true,
  });

  return (points ?? []).map((p) => ({
    id: p.id?.toString() ?? "",
    score: typeof p.score === "number" ? p.score : 0,
    payload: (p.payload ?? {}) as SearchHit["payload"],
  }));
}

/**
 * Deletes all vectors in the collection whose payload.doc_id equals the given id.
 * No-op if the collection does not exist. Returns the number of vectors removed (for logging).
 */
export async function deleteVectorsByDocId(docId: string): Promise<number> {
  const qdrant = getQdrantClient();
  const collections = await qdrant.getCollections();
  const exists = collections.collections.some((c) => c.name === COLLECTION);
  if (!exists) return 0;

  const filter = {
    must: [{ key: "doc_id", match: { value: docId } }] as const,
  };
  const countRes = await qdrant.count(COLLECTION, { filter, exact: true });
  const count = typeof countRes.count === "number" ? countRes.count : 0;

  await qdrant.delete(COLLECTION, {
    filter: { must: [{ key: "doc_id", match: { value: docId } }] },
  });

  return count;
}
