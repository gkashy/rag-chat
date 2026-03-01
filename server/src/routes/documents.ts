/**
 * Document CRUD and file serving. List documents, get by id, serve file, page text, delete (file + DB + Qdrant vectors).
 */
import { Router, Request, Response } from "express";
import path from "path";
import { fileURLToPath } from "url";
import fs from "fs/promises";
import {
  listDocuments,
  getDocumentById,
  deleteDocumentById,
  deleteChunksFtsByDocId,
  type DocumentRow,
} from "../db/index.js";
import { deleteVectorsByDocId } from "../services/vectorStore.js";
import { getTextContentWithPages } from "../utils/fileContent.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const uploadsDir = path.join(__dirname, "..", "..", "uploads");

const router = Router();

function toPublicDoc(row: DocumentRow) {
  let reference_analytics: unknown = null;
  if (row.reference_analytics) {
    try {
      reference_analytics = JSON.parse(row.reference_analytics);
    } catch {
      reference_analytics = null;
    }
  }
  return {
    id: row.id,
    file_name: row.file_name,
    document_title: row.document_title,
    primary_topic: row.primary_topic,
    required_access_level: row.required_access_level,
    created_at: row.created_at,
    reference_analytics,
  };
}

router.get("/", (_req: Request, res: Response) => {
  try {
    const docs = listDocuments();
    res.json({ documents: docs.map(toPublicDoc) });
  } catch (err) {
    console.error("List documents error:", err);
    res.status(500).json({ error: "Failed to list documents" });
  }
});

router.post("/resolve-view", (req: Request, res: Response) => {
  const { doc_id, page, pages } = req.body ?? {};
  if (Array.isArray(pages) && pages.length > 0) {
    console.error("Chunk spans multiple pages; single page expected.");
    return res.status(400).json({
      error: "Chunk spans multiple pages; single page expected.",
    });
  }
  const id = typeof doc_id === "string" ? parseInt(doc_id, 10) : Number(doc_id);
  if (Number.isNaN(id)) {
    return res.status(400).json({ error: "Invalid document id" });
  }
  const doc = getDocumentById(id);
  if (!doc) {
    return res.status(404).json({ error: "Document not found" });
  }
  const pageNum = typeof page === "number" && Number.isInteger(page) && page >= 1 ? page : undefined;
  res.json({ docId: doc.id, page: pageNum });
});

router.get("/:id/page-text", async (req: Request, res: Response) => {
  const id = parseInt(req.params.id, 10);
  const pageParam = req.query.page;
  if (Number.isNaN(id)) {
    return res.status(400).json({ error: "Invalid document id" });
  }
  const pageNum =
    typeof pageParam === "string" ? parseInt(pageParam, 10) : Number(pageParam);
  if (Number.isNaN(pageNum) || pageNum < 1) {
    return res.status(400).json({ error: "Invalid or missing page query" });
  }
  const doc = getDocumentById(id);
  if (!doc) {
    return res.status(404).json({ error: "Document not found" });
  }
  const absolutePath = path.resolve(uploadsDir, doc.file_path);
  const relativePath = path.relative(uploadsDir, absolutePath);
  if (relativePath.startsWith("..") || path.isAbsolute(relativePath)) {
    return res.status(400).json({ error: "Invalid file path" });
  }
  try {
    const { pages } = await getTextContentWithPages(absolutePath);
    const text = pages[pageNum - 1] ?? "";
    res.type("text/plain").send(text);
  } catch (err) {
    console.error("Page text error:", err);
    res.status(500).json({ error: "Failed to get page text" });
  }
});

router.get("/:id/file", (req: Request, res: Response) => {
  const id = parseInt(req.params.id, 10);
  if (Number.isNaN(id)) {
    return res.status(400).json({ error: "Invalid document id" });
  }
  const doc = getDocumentById(id);
  if (!doc) {
    return res.status(404).json({ error: "Document not found" });
  }
  const absolutePath = path.resolve(uploadsDir, doc.file_path);
  const relativePath = path.relative(uploadsDir, absolutePath);
  if (relativePath.startsWith("..") || path.isAbsolute(relativePath)) {
    return res.status(400).json({ error: "Invalid file path" });
  }
  res.sendFile(absolutePath, (err) => {
    if (err && !res.headersSent) {
      console.error("Send file error:", err);
      res.status(500).json({ error: "File not found or unreadable" });
    }
  });
});

router.get("/:id", (req: Request, res: Response) => {
  const id = parseInt(req.params.id, 10);
  if (Number.isNaN(id)) {
    return res.status(400).json({ error: "Invalid document id" });
  }
  const doc = getDocumentById(id);
  if (!doc) {
    return res.status(404).json({ error: "Document not found" });
  }
  res.json(toPublicDoc(doc));
});

router.delete("/:id", async (req: Request, res: Response) => {
  const id = parseInt(req.params.id, 10);
  if (Number.isNaN(id)) {
    return res.status(400).json({ error: "Invalid document id" });
  }
  const doc = getDocumentById(id);
  if (!doc) {
    return res.status(404).json({ error: "Document not found" });
  }
  try {
    console.log(`[documents] DELETE /api/documents/${id} — doc_id=${doc.id}, title="${doc.document_title}"`);
    const vectorsRemoved = await deleteVectorsByDocId(String(doc.id));
    deleteChunksFtsByDocId(String(doc.id));
    console.log(`[documents] Qdrant: removed ${vectorsRemoved} embedding(s) for doc_id=${doc.id}`);
    const absolutePath = path.join(uploadsDir, doc.file_path);
    await fs.unlink(absolutePath).catch(() => {});
    const deleted = deleteDocumentById(doc.id);
    console.log(`[documents] SQLite: document id=${doc.id} ${deleted ? "deleted" : "not found"}`);
    res.status(204).send();
  } catch (err) {
    console.error("Delete document error:", err);
    res.status(500).json({ error: "Failed to delete document" });
  }
});

export { router as documentsRouter };
