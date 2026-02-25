import { describe, it, expect, vi } from "vitest";
import request from "supertest";
import { app } from "../index.js";

vi.mock("../services/vectorStore.js", () => ({
  searchSimilar: vi.fn().mockResolvedValue([
    {
      id: "1",
      score: 0.9,
      payload: { doc_id: "1", text: "Elephants are large mammals.", document_title: "Elephants" },
    },
  ]),
}));

vi.mock("@langchain/openai", () => ({
  ChatOpenAI: vi.fn().mockImplementation(() => ({
    invoke: vi.fn().mockResolvedValue({
      content: "Based on the documents, elephants are large mammals.",
    }),
  })),
}));

describe("POST /api/chat", () => {
  it("returns 400 when message is missing", async () => {
    await request(app).post("/api/chat").send({}).expect(400);
  });

  it("returns 400 when message is empty", async () => {
    await request(app).post("/api/chat").send({ message: "   " }).expect(400);
  });

  it("returns a message in the response body", async () => {
    const res = await request(app)
      .post("/api/chat")
      .send({ message: "Tell me about elephants" })
      .expect(200);
    expect(res.body).toHaveProperty("message");
    expect(typeof res.body.message).toBe("string");
    expect(res.body.message.length).toBeGreaterThan(0);
  });

  it("returns an AI-generated response based on retrieved context", async () => {
    const res = await request(app)
      .post("/api/chat")
      .send({ message: "What are elephants?" })
      .expect(200);
    expect(res.body.message).toContain("elephants");
  });
});
