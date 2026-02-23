import { describe, it, expect } from "vitest";
import request from "supertest";
import { app } from "../index.js";

describe("POST /api/chat", () => {
  it("returns a message in the response body", async () => {
    const res = await request(app)
      .post("/api/chat")
      .send({ message: "Hello" })
      .expect(200);
    expect(res.body).toHaveProperty("message");
    expect(typeof res.body.message).toBe("string");
    expect(res.body.message.length).toBeGreaterThan(0);
  });

  it("returns the stub message content", async () => {
    const res = await request(app)
      .post("/api/chat")
      .send({ message: "Anything" })
      .expect(200);
    expect(res.body.message).toContain("NOT DONE");
    expect(res.body.message).toContain("CANDIDATE");
  });
});
