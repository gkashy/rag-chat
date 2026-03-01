import { useState } from "react";
import axios from "axios";
import { useViewer } from "../context/ViewerContext";

type Strategy = "keyword" | "semantic" | "hybrid";

interface HybridHit {
  doc_id: string;
  text: string;
  document_title: string;
  page: number | null;
  score: number;
  source: "vector" | "keyword" | "both";
}

const STRATEGY_LABELS: Record<Strategy, string> = {
  keyword: "Lexical",
  semantic: "Semantic",
  hybrid: "Hybrid",
};

const STRATEGY_BADGE: Record<string, { bg: string; fg: string; label: string }> = {
  keyword: { bg: "var(--color-warn-bg, #fef3c7)", fg: "var(--color-warn, #92400e)", label: "Lexical" },
  vector: { bg: "var(--color-success-bg, #d1fae5)", fg: "var(--color-success, #065f46)", label: "Semantic" },
  both: { bg: "var(--color-accent-bg, #dbeafe)", fg: "var(--color-accent, #1e40af)", label: "Hybrid" },
};

export function RagQueryPage() {
  const { openViewer, showViewError } = useViewer();
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<HybridHit[]>([]);
  const [strategy, setStrategy] = useState<Strategy>("hybrid");
  const [usedStrategy, setUsedStrategy] = useState<Strategy | null>(null);

  const handleViewHit = async (hit: HybridHit) => {
    if (!hit.doc_id) return;
    try {
      const { data } = await axios.post<{ docId: number; page?: number }>("/api/documents/resolve-view", {
        doc_id: hit.doc_id,
        page: hit.page,
      });
      openViewer(data.docId, data.page ?? undefined, hit.text);
    } catch {
      showViewError();
    }
  };

  const handleSearch = async () => {
    if (!query.trim()) return;
    setError(null);
    setLoading(true);
    try {
      const { data } = await axios.post<{ results: HybridHit[]; strategy?: Strategy }>("/api/rag/query", {
        query: query.trim(),
        limit: 10,
        strategy,
      });
      setResults(data.results ?? []);
      setUsedStrategy(data.strategy ?? strategy);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Query failed");
      setResults([]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <h1 className="text-lg font-semibold text-[var(--color-ink)] pb-1">RAG Query</h1>
      <section>
        <p className="mb-3 text-sm" style={{ color: "var(--color-ink-faint)" }}>
          Search your documents using different retrieval strategies. Run the seed script first to index documents.
        </p>
        <div
          className="rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-5"
          style={{ boxShadow: "var(--shadow-card)" }}
        >
          <div className="flex gap-1 mb-3">
            {(["keyword", "semantic", "hybrid"] as Strategy[]).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setStrategy(s)}
                className="rounded-[var(--radius-md)] px-3 py-1.5 text-xs font-medium transition"
                style={{
                  backgroundColor: strategy === s ? "var(--color-ink)" : "var(--color-canvas)",
                  color: strategy === s ? "white" : "var(--color-ink-muted)",
                  border: `1px solid ${strategy === s ? "var(--color-ink)" : "var(--color-border)"}`,
                }}
              >
                {STRATEGY_LABELS[s]}
              </button>
            ))}
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleSearch()}
              placeholder="Enter a question or search phrase..."
              className="min-w-0 flex-1 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-canvas)] px-3 py-2 text-sm text-[var(--color-ink)] placeholder-[var(--color-ink-faint)] focus:border-[var(--color-accent)] focus:outline-none focus:ring-1 focus:ring-[var(--color-accent)]"
            />
            <button
              type="button"
              onClick={handleSearch}
              disabled={loading}
              className="shrink-0 rounded-[var(--radius-md)] bg-[var(--color-accent)] px-4 py-2 text-sm font-medium text-white transition hover:bg-[var(--color-accent-hover)] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {loading ? "Searching…" : "Search"}
            </button>
          </div>
          {error && (
            <p className="mt-3 text-sm" style={{ color: "var(--color-danger)" }}>
              {error}
            </p>
          )}
        </div>
      </section>

      {results.length > 0 && (
        <section>
          <h2 className="mb-2 text-sm font-medium" style={{ color: "var(--color-ink-muted)" }}>
            Top results
            {usedStrategy && (
              <span className="ml-2 text-xs font-normal" style={{ color: "var(--color-ink-faint)" }}>
                ({STRATEGY_LABELS[usedStrategy]} search)
              </span>
            )}
          </h2>
          <div className="space-y-3">
            {results.map((hit, i) => {
              const badge = STRATEGY_BADGE[hit.source];
              return (
                <div
                  key={`${hit.doc_id}-${i}`}
                  className="rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-4"
                  style={{ boxShadow: "var(--shadow-card)" }}
                >
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className="flex items-center gap-2 text-xs font-medium" style={{ color: "var(--color-ink-faint)" }}>
                      #{i + 1}
                      {hit.page != null && (
                        <> · Page {hit.page}</>
                      )}
                      {" · score: "}{hit.score.toFixed(4)}
                      {badge && (
                        <span
                          className="rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider"
                          style={{ backgroundColor: badge.bg, color: badge.fg }}
                        >
                          {badge.label}
                        </span>
                      )}
                    </span>
                    <div className="flex items-center gap-2">
                      {hit.document_title && (
                        <span className="text-xs font-medium text-[var(--color-ink-muted)] truncate max-w-[200px]">
                          {hit.document_title}
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => handleViewHit(hit)}
                        className="shrink-0 rounded-[var(--radius-md)] border border-[var(--color-border-strong)] bg-[var(--color-surface)] px-2 py-1 text-xs font-medium transition hover:bg-[var(--color-canvas)]"
                        style={{ color: "var(--color-ink)" }}
                      >
                        View
                      </button>
                    </div>
                  </div>
                  <p
                    className="text-sm leading-relaxed"
                    style={{
                      color: "var(--color-ink)",
                      fontFamily: "var(--font-serif)",
                    }}
                  >
                    {hit.text || "(no text)"}
                  </p>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
