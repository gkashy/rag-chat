import React, { useState, useEffect, useRef } from "react";
import axios from "axios";
import { XCircle, FileText, Trash2, ChevronDown, ChevronRight } from "lucide-react";
import { useViewer } from "../context/ViewerContext";

export interface ReferenceAnalytics {
  nodes: string[];
  edges: { from: string; to: string }[];
  influence: Record<string, number>;
}

function DocumentReferenceAnalytics({ analytics }: { analytics: ReferenceAnalytics }) {
  const nodes = analytics.nodes ?? [];
  const edges = analytics.edges ?? [];
  const influence = analytics.influence ?? {};

  const refsFrom = React.useMemo(() => {
    const m = new Map<string, string[]>();
    for (const n of nodes) m.set(n, []);
    for (const { from, to } of edges) {
      if (m.has(from) && from !== to) m.get(from)!.push(to);
    }
    return m;
  }, [nodes, edges]);

  const sortedByInfluence = [...nodes].sort((a, b) => (influence[b] ?? 0) - (influence[a] ?? 0));

  if (nodes.length === 0) {
    return (
      <div className="ref-analytics">
        <p className="ref-analytics-summary">No section labels (e.g. “Section A”, “See Section B”) were found in this document.</p>
      </div>
    );
  }

  return (
    <div className="ref-analytics">
      <p className="ref-analytics-summary">
        {edges.length === 0
          ? `We found ${nodes.length} section label${nodes.length === 1 ? "" : "s"} (${nodes.slice(0, 5).join(", ")}${nodes.length > 5 ? "…" : ""}) but no cross-references like “See Section X” between them.`
          : `This document has ${nodes.length} sections that reference each other. Below: who points to whom, and how that affects relative importance.`}
      </p>
      {edges.length > 0 && (
        <>
          <h4 className="ref-analytics-heading">Reference map</h4>
          <p className="ref-analytics-hint">Each section lists the other sections it explicitly references in the text.</p>
          <ul className="ref-analytics-map">
            {nodes.map((name) => {
              const tos = refsFrom.get(name) ?? [];
              return (
                <li key={name} className="ref-analytics-map-item">
                  <strong>{name}</strong>
                  {tos.length > 0 ? (
                    <> → {tos.join(", ")}</>
                  ) : (
                    <span className="ref-analytics-no-ref"> (no outgoing references)</span>
                  )}
                </li>
              );
            })}
          </ul>
          {sortedByInfluence.some((n) => (influence[n] ?? 0) > 1) && (
            <p className="ref-analytics-importance">
              <strong>Relative importance</strong> (sections that are cited more by others rank higher):{" "}
              {sortedByInfluence.map((n) => `${n} (${influence[n] ?? 0})`).join(", ")}.
            </p>
          )}
        </>
      )}
    </div>
  );
}

interface DocumentRecord {
  id: number;
  file_name: string;
  document_title: string;
  primary_topic: string;
  required_access_level: string;
  created_at: string;
  reference_analytics?: ReferenceAnalytics | null;
}

interface UploadResponse {
  id: number;
  documentTitle: string;
  primaryTopic: string;
  requiredAccessLevel: string;
  file_name: string;
  created_at: string;
}

export function DocumentsPage() {
  const { openViewer } = useViewer();
  const [documents, setDocuments] = useState<DocumentRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [uploading, setUploading] = useState(false);
  const [cancelled, setCancelled] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const uploadIdRef = useRef<string | null>(null);

  const fetchDocuments = async () => {
    setLoading(true);
    try {
      const { data } = await axios.get<{ documents: DocumentRecord[] }>("/api/documents");
      setDocuments(data.documents);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load documents");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDocuments();
  }, []);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setFile(e.target.files?.[0] ?? null);
    setError(null);
  };

  const handleAbort = () => {
    if (uploadIdRef.current) {
      axios.post("/api/upload/cancel", { uploadId: uploadIdRef.current }).catch(() => {});
      uploadIdRef.current = null;
    }
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      setCancelled(true);
    }
  };

  const handleUpload = async () => {
    if (!file) return;
    setError(null);
    setCancelled(false);
    setUploading(true);
    abortControllerRef.current = new AbortController();
    uploadIdRef.current = null;
    try {
      const { data: startData } = await axios.post<{ uploadId: string }>("/api/upload/start");
      const uploadId = startData.uploadId;
      uploadIdRef.current = uploadId;
      const formData = new FormData();
      formData.append("file", file);
      await axios.post<UploadResponse>("/api/upload", formData, {
        headers: { "Content-Type": "multipart/form-data", "X-Upload-Id": uploadId },
        signal: abortControllerRef.current.signal,
      });
      setFile(null);
      await fetchDocuments();
    } catch (err) {
      if (axios.isCancel(err)) {
        setCancelled(true);
      } else {
        setError(err instanceof Error ? err.message : "Upload failed");
      }
    } finally {
      setUploading(false);
      abortControllerRef.current = null;
      uploadIdRef.current = null;
    }
  };

  const handleView = (id: number, page?: number) => {
    openViewer(id, page);
  };

  const handleDelete = async (id: number) => {
    if (!confirm("Delete this document? All associated embeddings will be removed from the vector store.")) return;
    try {
      await axios.delete(`/api/documents/${id}`);
      setDocuments((prev) => prev.filter((d) => d.id !== id));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Delete failed");
    }
  };

  const formatDate = (s: string) => {
    try {
      return new Date(s).toLocaleDateString(undefined, {
        dateStyle: "short",
        timeStyle: "short",
      });
    } catch {
      return s;
    }
  };

  return (
    <div className="space-y-6">
      <h1 className="text-lg font-semibold text-[var(--color-ink)] pb-1">Documents</h1>
      <section>
        <h2 className="mb-2 text-sm font-medium" style={{ color: "var(--color-ink-muted)" }}>
          Upload new document
        </h2>
        <div
          className="rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-5"
          style={{ boxShadow: "var(--shadow-card)" }}
        >
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <label className="block flex-1">
              <span
                className="mb-1.5 block text-xs font-medium"
                style={{ color: "var(--color-ink-faint)" }}
              >
                PDF or Markdown
              </span>
              <input
                type="file"
                accept=".pdf,.md,.txt"
                onChange={handleFileChange}
                className="block w-full text-sm text-[var(--color-ink)] file:mr-3 file:rounded file:border-0 file:bg-[var(--color-ink)] file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-white file:transition hover:file:opacity-90"
              />
            </label>
            <div className="flex shrink-0 gap-2">
              <button
                type="button"
                onClick={handleUpload}
                disabled={!file || uploading}
                className="rounded-[var(--radius-md)] bg-[var(--color-accent)] px-4 py-2 text-sm font-medium text-white transition hover:bg-[var(--color-accent-hover)] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {uploading ? "Extracting…" : "Upload & extract"}
              </button>
              <button
                type="button"
                onClick={handleAbort}
                disabled={!uploading}
                className="flex items-center gap-1.5 rounded-[var(--radius-md)] border border-[var(--color-border-strong)] bg-[var(--color-surface)] px-4 py-2 text-sm font-medium transition hover:bg-[var(--color-canvas)] disabled:cursor-not-allowed disabled:opacity-50"
                style={{ color: "var(--color-warn)" }}
              >
                <XCircle className="h-4 w-4" strokeWidth={1.8} />
                Abort
              </button>
            </div>
          </div>
          {cancelled && (
            <p className="mt-3 text-sm" style={{ color: "var(--color-warn)" }}>
              Extraction cancelled.
            </p>
          )}
          {error && (
            <p className="mt-3 text-sm" style={{ color: "var(--color-danger)" }}>
              {error}
            </p>
          )}
        </div>
      </section>

      <section>
        <h2 className="mb-2 text-sm font-medium" style={{ color: "var(--color-ink-muted)" }}>
          Library ({documents.length})
        </h2>
        {loading ? (
          <p className="text-sm" style={{ color: "var(--color-ink-faint)" }}>
            Loading…
          </p>
        ) : documents.length === 0 ? (
          <p className="text-sm" style={{ color: "var(--color-ink-faint)" }}>
            No documents yet. Upload a file above.
          </p>
        ) : (
          <div
            className="rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] overflow-hidden"
            style={{ boxShadow: "var(--shadow-card)" }}
          >
            <table className="w-full text-sm">
              <thead>
                <tr style={{ borderBottom: "1px solid var(--color-border)", backgroundColor: "var(--color-canvas)" }}>
                  <th className="w-8 py-3 px-2" />
                  <th className="text-left py-3 px-4 font-medium" style={{ color: "var(--color-ink-muted)" }}>
                    Title
                  </th>
                  <th className="text-left py-3 px-4 font-medium" style={{ color: "var(--color-ink-muted)" }}>
                    Topic
                  </th>
                  <th className="text-left py-3 px-4 font-medium" style={{ color: "var(--color-ink-muted)" }}>
                    Access
                  </th>
                  <th className="text-left py-3 px-4 font-medium" style={{ color: "var(--color-ink-muted)" }} title="Number of sections detected in the document that reference each other">
                    Ref. sections
                  </th>
                  <th className="text-left py-3 px-4 font-medium" style={{ color: "var(--color-ink-muted)" }}>
                    Added
                  </th>
                  <th className="w-0 py-3 px-4" />
                </tr>
              </thead>
              <tbody>
                {documents.map((doc) => {
                  const analytics = doc.reference_analytics;
                  const sectionCount =
                    analytics && Array.isArray(analytics.nodes)
                      ? analytics.nodes.length
                      : null;
                  const hasDetails = sectionCount != null && sectionCount > 0;
                  const hasAnalytics = analytics != null;
                  const isExpanded = expandedId === doc.id;
                  return (
                    <React.Fragment key={doc.id}>
                      <tr
                        className="border-b border-[var(--color-border)] last:border-b-0"
                      >
                        <td className="py-2 px-2">
                          {hasDetails ? (
                            <button
                              type="button"
                              onClick={() => setExpandedId(isExpanded ? null : doc.id)}
                              className="p-0.5 rounded text-[var(--color-ink-faint)] hover:bg-[var(--color-border)] hover:text-[var(--color-ink)]"
                              aria-label={isExpanded ? "Collapse" : "Expand reference structure"}
                            >
                              {isExpanded ? (
                                <ChevronDown className="h-4 w-4" />
                              ) : (
                                <ChevronRight className="h-4 w-4" />
                              )}
                            </button>
                          ) : (
                            <span className="w-4 inline-block" />
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <span className="font-medium text-[var(--color-ink)]">
                            {doc.document_title || doc.file_name}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-[var(--color-ink-muted)]">
                          {doc.primary_topic}
                        </td>
                        <td className="py-3 px-4 text-[var(--color-ink-muted)]">
                          {doc.required_access_level}
                        </td>
                        <td className="py-3 px-4 text-[var(--color-ink-muted)]">
                          {sectionCount != null
                            ? sectionCount
                            : hasAnalytics
                              ? "0"
                              : "—"}
                        </td>
                        <td className="py-3 px-4 text-[var(--color-ink-faint)]">
                          {formatDate(doc.created_at)}
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => handleView(doc.id)}
                              className="flex items-center gap-1 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] px-2 py-1.5 text-xs font-medium text-[var(--color-ink)] hover:bg-[var(--color-canvas)]"
                            >
                              <FileText className="h-3.5 w-3.5" />
                              View
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDelete(doc.id)}
                              className="flex items-center gap-1 rounded-[var(--radius-md)] border border-[var(--color-border)] px-2 py-1.5 text-xs font-medium hover:bg-[var(--color-danger-bg)]"
                              style={{ color: "var(--color-danger)" }}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              Delete
                            </button>
                          </div>
                        </td>
                      </tr>
                      {isExpanded && analytics && (
                        <tr key={`${doc.id}-detail`} className="border-b border-[var(--color-border)] bg-[var(--color-canvas)]">
                          <td colSpan={7} className="py-4 px-4">
                            <DocumentReferenceAnalytics analytics={analytics} />
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
