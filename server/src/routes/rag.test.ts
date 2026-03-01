import { describe, it, expect, vi, beforeEach } from "vitest";
import request from "supertest";
import { app } from "../index.js";

vi.mock("../services/hybridSearch.js", () => ({
  searchHybrid: vi.fn().mockResolvedValue([
    {
      doc_id: "1",
      text: "Chunk one",
      document_title: "Doc 1",
      page: null,
      score: 0.9,
      source: "vector",
    },
  ]),
}));

describe("POST /api/rag/query", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 400 when query is missing", async () => {
    await request(app)
      .post("/api/rag/query")
      .send({})
      .expect(400);
  });

  it("returns 400 when query is empty string", async () => {
    await request(app)
      .post("/api/rag/query")
      .send({ query: "   " })
      .expect(400);
  });

  it("returns 200 and results array when query is valid", async () => {
    const res = await request(app)
      .post("/api/rag/query")
      .send({ query: "test search" })
      .expect(200);
    expect(res.body).toHaveProperty("results");
    expect(Array.isArray(res.body.results)).toBe(true);
    expect(res.body.results.length).toBeGreaterThan(0);
    expect(res.body.results[0]).toHaveProperty("doc_id");
    expect(res.body.results[0]).toHaveProperty("score");
    expect(res.body.results[0]).toHaveProperty("text");
  });

  it("returns strategy in response, defaults to hybrid", async () => {
    const res = await request(app)
      .post("/api/rag/query")
      .send({ query: "test" })
      .expect(200);
    expect(res.body).toHaveProperty("strategy", "hybrid");
  });

  it("accepts explicit strategy parameter", async () => {
    const res = await request(app)
      .post("/api/rag/query")
      .send({ query: "BERT", strategy: "keyword" })
      .expect(200);
    expect(res.body).toHaveProperty("strategy", "keyword");
  });
});
