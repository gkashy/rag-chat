/**
 * File upload: save to disk, extract metadata, run deduper, persist document in SQLite.
 */
import { Router, Request } from "express";
import multer from "multer";
import path from "path";
import { fileURLToPath } from "url";
import { randomUUID } from "crypto";
import fs from "fs/promises";
import { extractMetadata } from "../services/extractor.js";
import { findDuplicates } from "../utils/deduper.js";
import { getTextContent } from "../utils/fileContent.js";
import { analyzeDocumentReferences } from "../services/analytics.js";
import { insertDocument, deleteDocumentById } from "../db/index.js";
import { indexDocumentToQdrant } from "../services/indexer.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const uploadsDir = path.join(__dirname, "..", "..", "uploads");
const registryPath = path.join(__dirname, "..", "..", "data", "registry.json");

const uploadsInProgress = new Map<string, { cancelled: boolean }>();

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, uploadsDir),
  filename: (_req, file, cb) =>
    cb(null, `${Date.now()}-${file.originalname.replace(/[^a-zA-Z0-9.-]/g, "_")}`),
});

const upload = multer({ storage });

const uploadRouter = Router();

uploadRouter.post("/start", (_req, res) => {
  const uploadId = randomUUID();
  uploadsInProgress.set(uploadId, { cancelled: false });
  res.status(200).json({ uploadId });
});

uploadRouter.post("/cancel", (req, res) => {
  const uploadId = req.body?.uploadId;
  if (typeof uploadId !== "string") {
    return res.status(400).json({ error: "uploadId required" });
  }
  const entry = uploadsInProgress.get(uploadId);
  if (entry) entry.cancelled = true;
  res.status(200).json({ ok: true });
});

uploadRouter.post("/", upload.single("file"), async (req: Request, res) => {
  const uploadId = req.headers["x-upload-id"] as string | undefined;
  if (!uploadId || !uploadsInProgress.has(uploadId)) {
    return res.status(400).json({ error: "X-Upload-Id required" });
  }
  try {
    if (!req.file) {
      return res.status(400).json({ error: "No file uploaded" });
    }
    const text = await getTextContent(req.file.path);
    const referenceAnalytics = analyzeDocumentReferences(text);
    const metadata = await extractMetadata(text);
    await findDuplicates(metadata, registryPath);
    const filePath = path.basename(req.file.path);
    const fileName = req.file.originalname;
    const doc = insertDocument(
      filePath,
      fileName,
      metadata.documentTitle,
      metadata.primaryTopic,
      metadata.requiredAccessLevel,
      JSON.stringify(referenceAnalytics)
    );
    const absolutePath = path.join(uploadsDir, doc.file_path);
    const entry = uploadsInProgress.get(uploadId);
    if (entry?.cancelled) {
      uploadsInProgress.delete(uploadId);
      deleteDocumentById(doc.id);
      await fs.unlink(absolutePath).catch(() => {});
      return res.status(499).json({ cancelled: true, docId: doc.id });
    }
    await indexDocumentToQdrant(String(doc.id), absolutePath, doc.document_title);
    uploadsInProgress.delete(uploadId);
    res.status(201).json({
      id: doc.id,
      documentTitle: doc.document_title,
      primaryTopic: doc.primary_topic,
      requiredAccessLevel: doc.required_access_level,
      file_name: doc.file_name,
      created_at: doc.created_at,
    });
  } catch (err) {
    console.error("Upload error:", err);
    if (uploadId) uploadsInProgress.delete(uploadId);
    if (req.file?.path) {
      await fs.unlink(req.file.path).catch(() => {});
    }
    res.status(500).json({
      error: err instanceof Error ? err.message : "Extraction failed",
    });
  }
});

export { uploadRouter };
