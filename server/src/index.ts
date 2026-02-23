/**
 * KnowledgeSync API: uploads, document metadata (SQLite), RAG query (Qdrant), chat stub.
 */
import express from "express";
import cors from "cors";
import path from "path";
import { fileURLToPath } from "url";
import { uploadRouter } from "./routes/upload.js";
import { chatRouter } from "./routes/chat.js";
import { documentsRouter } from "./routes/documents.js";
import { ragRouter } from "./routes/rag.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const uploadsDir = path.join(__dirname, "..", "uploads");

const app = express();
app.use(cors({ origin: true }));
app.use(express.json());

app.use("/api/upload", uploadRouter);
app.use("/api/documents", documentsRouter);
app.use("/api/rag", ragRouter);
app.use("/api/chat", chatRouter);
app.use("/uploads", express.static(uploadsDir));

const PORT = process.env.PORT ?? 3030;
if (process.env.NODE_ENV !== "test") {
  const server = app.listen(PORT, () => {
    console.log(`KnowledgeSync API listening on http://localhost:${PORT}`);
  });
  function shutdown() {
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(1), 3000).unref();
  }
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

export { app };
