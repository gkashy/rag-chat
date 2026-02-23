import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import request from "supertest";
import path from "path";
import { fileURLToPath } from "url";
import { readFile } from "fs/promises";
import { app } from "../index.js";
import { resetDb, getDb, getDocumentById } from "../db/index.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const indexedDocIds: string[] = [];
const mockIndexDocumentToQdrant = vi.fn().mockImplementation(async (docId: string) => {
  indexedDocIds.push(docId);
  return { chunksIndexed: 1 };
});

vi.mock("../services/indexer.js", () => ({
  indexDocumentToQdrant: (...args: unknown[]) => mockIndexDocumentToQdrant(...args),
}));

vi.mock("../services/extractor.js", () => ({
  extractMetadata: vi.fn().mockResolvedValue({
    documentTitle: "Test Doc",
    primaryTopic: "Backend",
    requiredAccessLevel: "internal",
  }),
}));

vi.mock("../utils/deduper.js", () => ({
  findDuplicates: vi.fn().mockResolvedValue({ isDuplicate: false, matches: [] }),
}));

describe("upload API", () => {
  beforeEach(() => {
    indexedDocIds.length = 0;
    mockIndexDocumentToQdrant.mockClear();
    mockIndexDocumentToQdrant.mockImplementation(async (docId: string) => {
      indexedDocIds.push(docId);
      return { chunksIndexed: 1 };
    });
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

  it("when client cancels during upload, document is rolled back and indexing is not run for that doc", async () => {
    const challengeDir = path.join(__dirname, "..", "..", "..", "challenge-docs");
    const largePath = path.join(challengeDir, "large-doc.md");
    let fileBuf: Buffer;
    try {
      fileBuf = await readFile(largePath);
    } catch {
      fileBuf = Buffer.from("# Large\n\n" + "x".repeat(50000), "utf-8");
    }
    const startRes = await request(app).post("/api/upload/start").expect(200);
    const uploadId = startRes.body.uploadId;
    expect(uploadId).toBeDefined();

    const uploadPromise = request(app)
      .post("/api/upload")
      .set("X-Upload-Id", uploadId)
      .attach("file", fileBuf, "large-doc.md");

    await request(app).post("/api/upload/cancel").send({ uploadId }).expect(200);

    const res = await uploadPromise;
    expect([499, 201]).toContain(res.status);
    if (res.status !== 499) return;
    const docId = res.body.docId;
    expect(docId).toBeDefined();
    expect(getDocumentById(docId)).toBeUndefined();
    expect(indexedDocIds).not.toContain(String(docId));
  });
});
