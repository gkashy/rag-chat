/**
 * RAG query: accept a text query, run similarity search against Qdrant, return top results.
 */
import { Router, Request, Response } from "express";
import { searchSimilar } from "../services/vectorStore.js";

const router = Router();

router.post("/query", async (req: Request, res: Response) => {
  const { query } = req.body;
  if (typeof query !== "string" || !query.trim()) {
    return res.status(400).json({ error: "Missing or invalid query" });
  }
  const limit = Math.min(Number(req.body.limit) || 10, 50);
  try {
    const hits = await searchSimilar(query.trim(), limit);
    res.json({ results: hits });
  } catch (err) {
    console.error("RAG query error:", err);
    res.status(500).json({
      error: err instanceof Error ? err.message : "Query failed",
    });
  }
});

export { router as ragRouter };
