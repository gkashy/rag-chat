/**
 * Hybrid search: routes to vector search, FTS5 keyword search, or both + RRF merge
 * based on the classifier's recommended strategy.
 */
import { searchSimilar, type SearchHit } from "./vectorStore.js";
import { searchChunksFts, type FtsChunkRow } from "../db/index.js";
import type { QueryAnalysis } from "./queryEnhancer.js";

export interface HybridHit {
  doc_id: string;
  text: string;
  document_title: string;
  page: number | null;
  score: number;
  source: "vector" | "keyword" | "both";
}

function ftsToHit(row: FtsChunkRow): HybridHit {
  return {
    doc_id: row.doc_id,
    text: row.text,
    document_title: row.document_title,
    page: row.page ? parseInt(row.page, 10) : null,
    score: -row.rank,
    source: "keyword",
  };
}

function vectorToHit(hit: SearchHit): HybridHit {
  return {
    doc_id: hit.payload.doc_id,
    text: hit.payload.text ?? "",
    document_title: hit.payload.document_title ?? "",
    page: hit.payload.page ?? null,
    score: hit.score,
    source: "vector",
  };
}

/**
 * Reciprocal Rank Fusion: merges two ranked lists into one.
 * Each item's score = sum of 1/(k + rank) across all lists it appears in.
 */
function rrfMerge(
  vectorHits: HybridHit[],
  ftsHits: HybridHit[],
  k: number = 60
): HybridHit[] {
  const merged = new Map<string, { hit: HybridHit; score: number }>();

  const makeKey = (h: HybridHit) => `${h.doc_id}:${h.text.slice(0, 80)}`;

  vectorHits.forEach((hit, rank) => {
    const key = makeKey(hit);
    const existing = merged.get(key);
    const rrfScore = 1 / (k + rank + 1);
    if (existing) {
      existing.score += rrfScore;
      existing.hit.source = "both";
    } else {
      merged.set(key, { hit, score: rrfScore });
    }
  });

  ftsHits.forEach((hit, rank) => {
    const key = makeKey(hit);
    const existing = merged.get(key);
    const rrfScore = 1 / (k + rank + 1);
    if (existing) {
      existing.score += rrfScore;
      existing.hit.source = "both";
    } else {
      merged.set(key, { hit, score: rrfScore });
    }
  });

  return Array.from(merged.values())
    .sort((a, b) => b.score - a.score)
    .map((e) => ({ ...e.hit, score: e.score }));
}

/**
 * Runs the appropriate search(es) based on the classifier's strategy,
 * using the enhanced query and any alternate queries for broader recall.
 */
export async function searchHybrid(
  analysis: QueryAnalysis,
  limit: number = 10
): Promise<HybridHit[]> {
  const { enhancedQuery, alternateQueries, searchStrategy } = analysis;
  const allQueries = [enhancedQuery, ...alternateQueries];

  if (searchStrategy === "semantic") {
    const hits = await searchSimilar(enhancedQuery, limit);
    return hits.map(vectorToHit);
  }

  if (searchStrategy === "keyword") {
    const combined: FtsChunkRow[] = [];
    for (const q of allQueries) {
      const rows = searchChunksFts(q, limit);
      combined.push(...rows);
    }
    const deduped = dedupeByText(combined.map(ftsToHit));
    return normalizeScores(deduped.slice(0, limit));
  }

  const [vectorHits, ftsHits] = await Promise.all([
    searchSimilar(enhancedQuery, limit).then((hits) => hits.map(vectorToHit)),
    Promise.resolve(
      allQueries.flatMap((q) => searchChunksFts(q, limit).map(ftsToHit))
    ),
  ]);

  const merged = rrfMerge(vectorHits, dedupeByText(ftsHits), k);
  return merged.slice(0, limit);
}

const k = 60;

function normalizeScores(hits: HybridHit[]): HybridHit[] {
  if (hits.length === 0) return hits;
  const maxScore = Math.max(...hits.map((h) => h.score));
  if (maxScore <= 0) return hits;
  return hits.map((h) => ({ ...h, score: h.score / maxScore }));
}

function dedupeByText(hits: HybridHit[]): HybridHit[] {
  const seen = new Set<string>();
  return hits.filter((h) => {
    const key = `${h.doc_id}:${h.text.slice(0, 80)}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
