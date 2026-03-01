import Database from "better-sqlite3";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const defaultDbPath = path.join(__dirname, "..", "..", "data", "documents.db");

let db: Database.Database | null = null;

/**
 * Returns the singleton database connection. Uses DOCUMENTS_DB_PATH when set (e.g. for tests).
 */
function ensureReferenceAnalyticsColumn(database: Database.Database): void {
  const info = database.prepare("PRAGMA table_info(documents)").all() as { name: string }[];
  if (!info.some((c) => c.name === "reference_analytics")) {
    database.exec("ALTER TABLE documents ADD COLUMN reference_analytics TEXT");
  }
}

export function getDb(): Database.Database {
  if (!db) {
    const dbPath = process.env.DOCUMENTS_DB_PATH ?? defaultDbPath;
    db = new Database(dbPath);
    db.exec(`
      CREATE TABLE IF NOT EXISTS documents (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        file_path TEXT NOT NULL,
        file_name TEXT NOT NULL,
        document_title TEXT NOT NULL,
        primary_topic TEXT NOT NULL,
        required_access_level TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      )
    `);
    ensureReferenceAnalyticsColumn(db);
    db.exec(`
      CREATE VIRTUAL TABLE IF NOT EXISTS chunks_fts USING fts5(
        text, doc_id UNINDEXED, document_title UNINDEXED, page UNINDEXED
      )
    `);
  }
  return db;
}

export interface DocumentRow {
  id: number;
  file_path: string;
  file_name: string;
  document_title: string;
  primary_topic: string;
  required_access_level: string;
  created_at: string;
  reference_analytics?: string | null;
}

/** Inserts a document and returns the created row with id and created_at. */
export function insertDocument(
  filePath: string,
  fileName: string,
  documentTitle: string,
  primaryTopic: string,
  requiredAccessLevel: string,
  referenceAnalyticsJson: string | null = null
): DocumentRow {
  const db = getDb();
  const stmt = db.prepare(`
    INSERT INTO documents (file_path, file_name, document_title, primary_topic, required_access_level, reference_analytics)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  const result = stmt.run(
    filePath,
    fileName,
    documentTitle,
    primaryTopic,
    requiredAccessLevel,
    referenceAnalyticsJson
  );
  const row = db.prepare("SELECT * FROM documents WHERE id = ?").get(result.lastInsertRowid) as DocumentRow;
  return row;
}

/** Returns all documents, newest first. */
export function listDocuments(): DocumentRow[] {
  const db = getDb();
  const stmt = db.prepare("SELECT * FROM documents ORDER BY created_at DESC");
  return stmt.all() as DocumentRow[];
}

/** Returns one document by id, or undefined if not found. */
export function getDocumentById(id: number): DocumentRow | undefined {
  const db = getDb();
  return db.prepare("SELECT * FROM documents WHERE id = ?").get(id) as DocumentRow | undefined;
}

/** Deletes a document by id. Returns true if a row was deleted. */
export function deleteDocumentById(id: number): boolean {
  const db = getDb();
  const result = db.prepare("DELETE FROM documents WHERE id = ?").run(id);
  return result.changes > 0;
}

export interface FtsChunkRow {
  text: string;
  doc_id: string;
  document_title: string;
  page: string;
  rank: number;
}

export function insertChunkFts(
  text: string,
  docId: string,
  documentTitle: string,
  page: number | null
): void {
  const db = getDb();
  db.prepare(
    "INSERT INTO chunks_fts (text, doc_id, document_title, page) VALUES (?, ?, ?, ?)"
  ).run(text, docId, documentTitle, page != null ? String(page) : "");
}

export function searchChunksFts(query: string, limit: number = 10): FtsChunkRow[] {
  const db = getDb();
  const sanitized = query.replace(/[^\w\s]/g, " ").trim();
  if (!sanitized) return [];
  const terms = sanitized.split(/\s+/).map((t) => `"${t}"`).join(" OR ");
  return db.prepare(
    `SELECT text, doc_id, document_title, page, rank
     FROM chunks_fts
     WHERE chunks_fts MATCH ?
     ORDER BY rank
     LIMIT ?`
  ).all(terms, limit) as FtsChunkRow[];
}

export function deleteChunksFtsByDocId(docId: string): void {
  const db = getDb();
  db.prepare("DELETE FROM chunks_fts WHERE doc_id = ?").run(docId);
}

/**
 * Closes the database and clears the singleton. Used by tests to isolate state.
 */
export function resetDb(): void {
  if (db) {
    db.close();
    db = null;
  }
}
