import { describe, it, expect, beforeEach, afterEach } from "vitest";
import {
  getDb,
  insertDocument,
  listDocuments,
  getDocumentById,
  deleteDocumentById,
  resetDb,
} from "./index.js";

describe("documents db", () => {
  beforeEach(() => {
    process.env.DOCUMENTS_DB_PATH = ":memory:";
    resetDb();
    getDb().exec(`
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
  });

  afterEach(() => {
    resetDb();
    delete process.env.DOCUMENTS_DB_PATH;
  });

  it("inserts a document and returns row with id and created_at", () => {
    const row = insertDocument(
      "file.pdf",
      "original.pdf",
      "My Doc",
      "Backend",
      "internal"
    );
    expect(row.id).toBe(1);
    expect(row.file_path).toBe("file.pdf");
    expect(row.document_title).toBe("My Doc");
    expect(row.primary_topic).toBe("Backend");
    expect(row.required_access_level).toBe("internal");
    expect(row.created_at).toBeDefined();
    expect(typeof row.created_at).toBe("string");
  });

  it("listDocuments returns newest first", () => {
    const db = getDb();
    db.prepare(
      "INSERT INTO documents (file_path, file_name, document_title, primary_topic, required_access_level, created_at) VALUES (?, ?, ?, ?, ?, ?)"
    ).run("a", "a", "First", "Frontend", "public", "2024-01-01 10:00:00");
    db.prepare(
      "INSERT INTO documents (file_path, file_name, document_title, primary_topic, required_access_level, created_at) VALUES (?, ?, ?, ?, ?, ?)"
    ).run("b", "b", "Second", "Data", "restricted", "2024-01-01 11:00:00");
    const list = listDocuments();
    expect(list).toHaveLength(2);
    expect(list[0].document_title).toBe("Second");
    expect(list[1].document_title).toBe("First");
  });

  it("getDocumentById returns undefined for missing id", () => {
    expect(getDocumentById(999)).toBeUndefined();
  });

  it("getDocumentById returns the row when present", () => {
    const inserted = insertDocument("p", "n", "Title", "DevOps", "public");
    const found = getDocumentById(inserted.id);
    expect(found).toBeDefined();
    expect(found!.document_title).toBe("Title");
  });

  it("deleteDocumentById removes the row and returns true", () => {
    const row = insertDocument("p", "n", "T", "Data", "internal");
    const deleted = deleteDocumentById(row.id);
    expect(deleted).toBe(true);
    expect(getDocumentById(row.id)).toBeUndefined();
  });

  it("deleteDocumentById returns false when id does not exist", () => {
    expect(deleteDocumentById(999)).toBe(false);
  });
});
