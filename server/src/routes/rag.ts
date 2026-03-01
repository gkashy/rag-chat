/**
 * RAG query: accept a text query and optional search strategy,
 * run hybrid/vector/keyword search, return top results.
 */
import { Router, Request, Response } from "express";
import { searchHybrid } from "../services/hybridSearch.js";
import type { QueryAnalysis } from "../services/queryEnhancer.js";

const VALID_STRATEGIES = ["keyword", "semantic", "hybrid"] as const;
type Strategy = (typeof VALID_STRATEGIES)[number];

const router = Router();

router.post("/query", async (req: Request, res: Response) => {
  const { query } = req.body;
  if (typeof query !== "string" || !query.trim()) {
    return res.status(400).json({ error: "Missing or invalid query" });
  }
  const limit = Math.min(Number(req.body.limit) || 10, 50);
  const rawStrategy = req.body.strategy;
  const strategy: Strategy =
    typeof rawStrategy === "string" && VALID_STRATEGIES.includes(rawStrategy as Strategy)
      ? (rawStrategy as Strategy)
      : "hybrid";

  try {
    const analysis: QueryAnalysis = {
      enhancedQuery: query.trim(),
      alternateQueries: [],
      searchStrategy: strategy,
    };
    const hits = await searchHybrid(analysis, limit);
    res.json({ results: hits, strategy });
  } catch (err) {
    console.error("RAG query error:", err);
    res.status(500).json({
      error: err instanceof Error ? err.message : "Query failed",
    });
  }
});

export { router as ragRouter };
