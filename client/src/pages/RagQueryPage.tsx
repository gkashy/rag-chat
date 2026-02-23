import { useState } from "react";
import axios from "axios";
import { useViewer } from "../context/ViewerContext";

interface SearchHit {
  id: string;
  score: number;
  payload: {
    doc_id?: string;
    text?: string;
    document_title?: string;
    page?: number;
    pages?: number[];
    start_char?: number;
    end_char?: number;
  };
}

export function RagQueryPage() {
  const { openViewer, showViewError } = useViewer();
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<SearchHit[]>([]);

  const handleViewHit = async (hit: SearchHit) => {
    const docId = hit.payload.doc_id;
    if (!docId) return;
    try {
      const { data } = await axios.post<{ docId: number; page?: number }>("/api/documents/resolve-view", {
        doc_id: docId,
        page: hit.payload.page,
        pages: hit.payload.pages,
      });
      const range =
        hit.payload.start_char != null && hit.payload.end_char != null
          ? { start_char: hit.payload.start_char, end_char: hit.payload.end_char }
          : undefined;
      const openPage =
        data.page != null && data.page >= 2 ? data.page - 1 : data.page ?? undefined;
      const contentPage = range ? data.page ?? undefined : undefined;
      openViewer(data.docId, openPage, hit.payload.text, range, contentPage);
    } catch {
      showViewError();
    }
  };

  const handleSearch = async () => {
    if (!query.trim()) return;
    setError(null);
    setLoading(true);
    try {
      const { data } = await axios.post<{ results: SearchHit[] }>("/api/rag/query", {
        query: query.trim(),
        limit: 10,
      });
      setResults(data.results ?? []);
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
          Search the vector store for relevant chunks. Run the seed script first to index documents.
        </p>
        <div
          className="rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-5"
          style={{ boxShadow: "var(--shadow-card)" }}
        >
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
          </h2>
          <div className="space-y-3">
            {results.map((hit, i) => (
              <div
                key={hit.id}
                className="rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-4"
                style={{ boxShadow: "var(--shadow-card)" }}
              >
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="text-xs font-medium" style={{ color: "var(--color-ink-faint)" }}>
                    #{i + 1}
                    {hit.payload.page != null && (
                      <> · Page {hit.payload.page}</>
                    )}
                    {" · score: "}{hit.score.toFixed(4)}
                  </span>
                  <div className="flex items-center gap-2">
                    {hit.payload.document_title && (
                      <span className="text-xs font-medium text-[var(--color-ink-muted)] truncate max-w-[200px]">
                        {hit.payload.document_title}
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
                  {hit.payload.text ?? "(no text)"}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
