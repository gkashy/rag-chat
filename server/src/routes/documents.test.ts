import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import request from "supertest";
import { app } from "../index.js";
import {
  insertDocument,
  resetDb,
  getDb,
} from "../db/index.js";

const mockDeleteVectorsByDocId = vi.fn().mockResolvedValue(3);
vi.mock("../services/vectorStore.js", () => ({
  deleteVectorsByDocId: (...args: unknown[]) => mockDeleteVectorsByDocId(...args),
}));
vi.mock("fs/promises", async (importOriginal) => {
  const actual = (await importOriginal()) as typeof import("fs/promises");
  return {
    ...actual,
    unlink: vi.fn().mockResolvedValue(undefined),
  };
});

describe("documents API", () => {
  beforeEach(() => {
    mockDeleteVectorsByDocId.mockClear();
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

  it("GET /api/documents returns empty list when no documents", async () => {
    const res = await request(app).get("/api/documents").expect(200);
    expect(res.body).toHaveProperty("documents");
    expect(res.body.documents).toEqual([]);
  });

  it("GET /api/documents returns stored documents", async () => {
    insertDocument("path.pdf", "name.pdf", "My Doc", "Backend", "internal");
    const res = await request(app).get("/api/documents").expect(200);
    expect(res.body.documents).toHaveLength(1);
    expect(res.body.documents[0].document_title).toBe("My Doc");
    expect(res.body.documents[0].primary_topic).toBe("Backend");
    expect(res.body.documents[0].id).toBe(1);
  });

  it("GET /api/documents/:id returns 400 for non-numeric id", async () => {
    await request(app).get("/api/documents/abc").expect(400);
  });

  it("GET /api/documents/:id returns 404 when document not found", async () => {
    await request(app).get("/api/documents/999").expect(404);
  });

  it("GET /api/documents/:id returns document when found", async () => {
    const row = insertDocument("p", "n", "Title", "Data", "public");
    const res = await request(app).get(`/api/documents/${row.id}`).expect(200);
    expect(res.body.document_title).toBe("Title");
    expect(res.body.id).toBe(row.id);
  });

  it("DELETE /api/documents/:id removes document and calls deleteVectorsByDocId with doc id", async () => {
    const row = insertDocument("path.pdf", "name.pdf", "My Doc", "Backend", "internal");
    await request(app).delete(`/api/documents/${row.id}`).expect(204);
    expect(mockDeleteVectorsByDocId).toHaveBeenCalledTimes(1);
    expect(mockDeleteVectorsByDocId).toHaveBeenCalledWith(String(row.id));
    const docs = getDb().prepare("SELECT * FROM documents").all();
    expect(docs).toHaveLength(0);
  });

  it("POST /api/documents/resolve-view returns docId and page for valid doc_id and single page", async () => {
    const row = insertDocument("path.pdf", "name.pdf", "My Doc", "Backend", "internal");
    const res = await request(app)
      .post("/api/documents/resolve-view")
      .send({ doc_id: String(row.id), page: 3 })
      .expect(200);
    expect(res.body).toHaveProperty("docId", row.id);
    expect(res.body).toHaveProperty("page", 3);
  });
});
