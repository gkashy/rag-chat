import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { pdfjs, Document, Page } from "react-pdf";
import ReactMarkdown from "react-markdown";
import axios from "axios";
import { X } from "lucide-react";
import type { HighlightRange } from "../context/ViewerContext.js";
import "react-pdf/dist/Page/AnnotationLayer.css";
import "react-pdf/dist/Page/TextLayer.css";

const workerSrc =
  typeof window !== "undefined"
    ? `https://unpkg.com/pdfjs-dist@${pdfjs.version}/build/pdf.worker.min.mjs`
    : "";
if (workerSrc) pdfjs.GlobalWorkerOptions.workerSrc = workerSrc;

const PARAGRAPHS_PER_PAGE = 3;
const EXCERPT_PREVIEW_MAX = 280;

function excerptPreview(full: string): string {
  const t = full.trim();
  if (t.length <= EXCERPT_PREVIEW_MAX) return t;
  return t.slice(0, EXCERPT_PREVIEW_MAX).trimEnd() + "…";
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** Map Unicode subscript/superscript and math symbols to ASCII for matching. */
const SUBSCRIPT_DIGITS = "\u2080\u2081\u2082\u2083\u2084\u2085\u2086\u2087\u2088\u2089";
const SUPERSCRIPT_DIGITS = "\u2070\u00B9\u00B2\u00B3\u2074\u2075\u2076\u2077\u2078\u2079";
const SUBSCRIPT_LETTERS: Record<string, string> = {
  "\u2090": "a", "\u2091": "e", "\u2092": "o", "\u2093": "x", "\u2095": "h",
  "\u2096": "k", "\u2097": "l", "\u2098": "m", "\u2099": "n", "\u209A": "p",
  "\u209B": "s", "\u209C": "t",
};

function normalizeSubscriptSuperscript(s: string): string {
  let out = "";
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    const subIdx = SUBSCRIPT_DIGITS.indexOf(c);
    if (subIdx >= 0) {
      out += String(subIdx);
      continue;
    }
    const supIdx = SUPERSCRIPT_DIGITS.indexOf(c);
    if (supIdx >= 0) {
      out += String(supIdx);
      continue;
    }
    out += (SUBSCRIPT_LETTERS as Record<string, string>)[c] ?? c;
  }
  return out;
}

/** Normalize text so pdf-parse output can match PDF.js text layer output. */
function normalizeForMatch(s: string): string {
  return normalizeSubscriptSuperscript(s)
    .replace(/\uFB00/g, "ff")
    .replace(/\uFB01/g, "fi")
    .replace(/\uFB02/g, "fl")
    .replace(/\uFB03/g, "ffi")
    .replace(/\uFB04/g, "ffl")
    .replace(/[\u2010-\u2015\u2212]/g, "-")
    .replace(/\u00AD/g, "")
    .replace(/-\s+/g, "")
    .replace(/[\r\n]+/g, " ")
    .replace(/\s+/g, " ")
    .replace(/\s+([,.:;!?)}\]\-])/g, "$1")
    .replace(/([\[({\-])\s+/g, "$1")
    .replace(/\s*=\s*/g, "=")
    .replace(/\.{2,}/g, "...")
    .trim()
    .toLowerCase();
}

interface TextItemWithIndex {
  str: string;
  itemIndex: number;
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Given PDF.js text items (with their original indices) and a phrase from pdf-parse / Qdrant,
 * find which item indices contain the matching text. Uses token-based flexible matching
 * (optional spaces between tokens) then falls back to prefix/suffix substring matching.
 */
function findHighlightItems(
  textItems: TextItemWithIndex[],
  phrase: string
): Set<number> {
  const PHRASE_MAX = 2500;
  const normPhrase = normalizeForMatch(phrase).slice(0, PHRASE_MAX);
  const minLen = 5;
  if (normPhrase.length < minLen) return new Set();

  let normBuf = "";
  const charToItemIndex: number[] = [];

  for (const { str, itemIndex } of textItems) {
    const normItem = normalizeForMatch(str);
    if (normItem.length === 0) continue;
    if (normBuf.length > 0 && !normBuf.endsWith(" ") && !normItem.startsWith(" ")) {
      const isPunct = /^[,.:;!?)}\]\-]/.test(normItem);
      if (!isPunct) {
        normBuf += " ";
        charToItemIndex.push(-1);
      }
    }
    for (let i = 0; i < normItem.length; i++) {
      normBuf += normItem[i];
      charToItemIndex.push(itemIndex);
    }
  }

  const compactPhrase = normPhrase.replace(/\s+/g, "");
  const compactToNorm: number[] = [];
  let compactBuf = "";
  for (let i = 0; i < normBuf.length; i++) {
    if (normBuf[i] !== " ") {
      compactToNorm.push(i);
      compactBuf += normBuf[i];
    }
  }

  const set = new Set<number>();
  let searchStart = 0;
  let matchedCompactLen = 0;

  while (matchedCompactLen < compactPhrase.length) {
    const remaining = compactPhrase.slice(matchedCompactLen);
    if (remaining.length < minLen) break;
    const compactLengths =
      searchStart === 0
        ? [remaining.length, 400, 280, 150, 80, 50]
        : [remaining.length, 200, 100, 50];
    let found = false;
    for (const len of compactLengths) {
      if (len < minLen || len > remaining.length) continue;
      const sub = remaining.slice(0, len);
      const cIdx = compactBuf.indexOf(sub, searchStart);
      if (cIdx >= 0) {
        const startNorm = compactToNorm[cIdx];
        const endNormIdx = cIdx + sub.length - 1;
        const endNorm = compactToNorm[endNormIdx] ?? startNorm;
        for (let c = startNorm; c <= endNorm && c < charToItemIndex.length; c++) {
          const idx = charToItemIndex[c];
          if (idx >= 0) set.add(idx);
        }
        matchedCompactLen += sub.length;
        searchStart = cIdx + sub.length;
        found = true;
        break;
      }
    }
    if (!found) break;
  }

  const usedContinuation = set.size > 0;
  let matchIdx = -1;
  let matchLen = 0;
  let isPrefixMatch = false;

  if (!usedContinuation) {
    const compactLengthsFirst = [compactPhrase.length, 350, 220, 120, 70, 45];
    for (const len of compactLengthsFirst) {
      if (len < minLen || len > compactPhrase.length) continue;
      const sub = compactPhrase.slice(0, len);
      const cIdx = compactBuf.indexOf(sub);
      if (cIdx >= 0) {
        matchIdx = compactToNorm[cIdx];
        const endNormIdx = cIdx + sub.length - 1;
        matchLen = (compactToNorm[endNormIdx] ?? matchIdx) - matchIdx + 1;
        isPrefixMatch = true;
        break;
      }
    }
  }

  if (matchIdx < 0) {
    const tokens = normPhrase.match(/\w+|[^\w\s]+/g)?.filter((t) => t.length > 0) ?? [];
    if (tokens.length >= 2 && tokens.length <= 100) {
      const pattern = tokens.map(escapeRegex).join("\\s*");
      try {
        const re = new RegExp(pattern);
        const m = normBuf.match(re);
        if (m && typeof m.index === "number") {
          matchIdx = m.index;
          matchLen = m[0].length;
          isPrefixMatch = true;
        }
      } catch {
        /* regex too large or invalid; fall through */
      }
    }
  }

  if (matchIdx < 0) {
    const prefixLengths = [normPhrase.length, 350, 250, 180, 120, 80, 55, 40, 28, 18];
    const suffixLengths = [120, 80, 50, 32, 20];
    const seen = new Set<string>();

    for (const len of prefixLengths) {
      if (len < minLen || len > normPhrase.length) continue;
      const sub = normPhrase.slice(0, len);
      if (seen.has(sub)) continue;
      seen.add(sub);
      const idx = normBuf.indexOf(sub);
      if (idx >= 0) {
        matchIdx = idx;
        matchLen = sub.length;
        isPrefixMatch = true;
        break;
      }
    }

    if (matchIdx < 0) {
      for (const len of suffixLengths) {
        if (len < minLen || len > normPhrase.length) continue;
        const sub = normPhrase.slice(-len);
        if (seen.has(sub)) continue;
        seen.add(sub);
        const idx = normBuf.indexOf(sub);
        if (idx >= 0) {
          matchIdx = idx;
          matchLen = sub.length;
          break;
        }
      }
    }
  }

  if (matchIdx >= 0 && isPrefixMatch && matchLen < normPhrase.length) {
    const maxLen = Math.min(normPhrase.length, normBuf.length - matchIdx);
    while (matchLen < maxLen && normBuf.slice(matchIdx, matchIdx + matchLen + 1) === normPhrase.slice(0, matchLen + 1)) {
      matchLen += 1;
    }
  }

  if (usedContinuation) return set;
  if (matchIdx < 0) return new Set();

  const matchEnd = matchIdx + matchLen;
  for (let c = matchIdx; c < matchEnd && c < charToItemIndex.length; c++) {
    const idx = charToItemIndex[c];
    if (idx >= 0) set.add(idx);
  }
  return set;
}

interface DocumentViewerProps {
  docId: number;
  initialPage: number | null;
  excerpt: string | null;
  highlightRange: HighlightRange;
  /** Page number for fetching segment text (start_char/end_char are relative to this). */
  contentPage: number | null;
  onClose: () => void;
}

interface DocInfo {
  id: number;
  file_name: string;
}

export function DocumentViewer({ docId, initialPage, excerpt, highlightRange, contentPage, onClose }: DocumentViewerProps) {
  const [docInfo, setDocInfo] = useState<DocInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [numPages, setNumPages] = useState<number | null>(null);
  const [currentPage, setCurrentPage] = useState(initialPage ?? 1);
  const [pageInputValue, setPageInputValue] = useState(String(initialPage ?? 1));
  const [mdPages, setMdPages] = useState<string[]>([]);
  const [mdPageIndex, setMdPageIndex] = useState(0);
  const [mdPageInputValue, setMdPageInputValue] = useState("1");
  const [pageHighlightText, setPageHighlightText] = useState<string | null>(null);
  const [excerptExpanded, setExcerptExpanded] = useState(false);

  // Pre-computed set of PDF.js text-item indices to highlight (populated by onGetTextSuccess)
  const highlightItemsRef = useRef<Set<number>>(new Set());
  // Counter to force customTextRenderer re-creation after onGetTextSuccess updates the ref
  const [highlightGeneration, setHighlightGeneration] = useState(0);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { data } = await axios.get<DocInfo>(`/api/documents/${docId}`);
        if (!cancelled) setDocInfo(data);
      } catch {
        if (!cancelled) setDocInfo(null);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [docId]);

  useEffect(() => {
    if (initialPage != null) {
      setCurrentPage(initialPage);
      setPageInputValue(String(initialPage));
    }
  }, [initialPage]);

  // Keep page input in sync when currentPage changes (e.g. from buttons)
  useEffect(() => {
    setPageInputValue(String(currentPage));
  }, [currentPage]);

  const applyPageInput = useCallback(() => {
    const n = numPages ?? 1;
    const parsed = parseInt(pageInputValue, 10);
    const clamped = Number.isNaN(parsed) ? 1 : Math.max(1, Math.min(n, parsed));
    setCurrentPage(clamped);
    setPageInputValue(String(clamped));
  }, [numPages, pageInputValue]);

  const applyMdPageInput = useCallback(() => {
    const n = mdPages.length || 1;
    const parsed = parseInt(mdPageInputValue, 10);
    const clamped = Number.isNaN(parsed) ? 1 : Math.max(1, Math.min(n, parsed));
    const idx = clamped - 1;
    setMdPageIndex(idx);
    setMdPageInputValue(String(clamped));
  }, [mdPages.length, mdPageInputValue]);

  // Keep MD page input in sync when mdPageIndex changes (e.g. from buttons)
  useEffect(() => {
    setMdPageInputValue(String(mdPageIndex + 1));
  }, [mdPageIndex]);

  // Fetch page text for precise highlight when we have start_char/end_char (PDF only)
  useEffect(() => {
    if (!highlightRange || !docInfo) {
      setPageHighlightText(null);
      return;
    }
    const ext = (docInfo.file_name || "").toLowerCase().split(".").pop();
    if (ext !== "pdf") {
      setPageHighlightText(null);
      return;
    }
    const pageToFetch = contentPage ?? initialPage ?? currentPage;
    let cancelled = false;
    (async () => {
      try {
        const r = await fetch(`/api/documents/${docId}/page-text?page=${pageToFetch}`);
        if (!r.ok || cancelled) return;
        const pageText = await r.text();
        if (cancelled) return;
        const { start_char, end_char } = highlightRange;
        const clampedStart = Math.max(0, Math.min(start_char, pageText.length));
        const clampedEnd = Math.max(clampedStart, Math.min(end_char, pageText.length));
        setPageHighlightText(pageText.slice(clampedStart, clampedEnd));
      } catch {
        if (!cancelled) setPageHighlightText(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [docId, docInfo, highlightRange, contentPage, initialPage, currentPage]);

  useEffect(() => {
    setExcerptExpanded(false);
  }, [excerpt]);

  // Clear highlight items when navigating away from the highlight page
  useEffect(() => {
    highlightItemsRef.current = new Set();
  }, [currentPage]);

  useEffect(() => {
    if (!docInfo) return;
    const ext = (docInfo.file_name || "").toLowerCase().split(".").pop();
    if (ext !== "md" && ext !== "markdown" && ext !== "txt") return;
    let cancelled = false;
    (async () => {
      try {
        const r = await fetch(`/api/documents/${docId}/file`);
        const text = await r.text();
        if (cancelled) return;
        const paragraphs = text.split(/\n\n+/).filter((p) => p.trim().length > 0);
        const pages: string[] = [];
        for (let i = 0; i < paragraphs.length; i += PARAGRAPHS_PER_PAGE) {
          pages.push(paragraphs.slice(i, i + PARAGRAPHS_PER_PAGE).join("\n\n"));
        }
        setMdPages(pages.length ? pages : [""]);
        const idx = initialPage != null && initialPage >= 1 ? Math.min(initialPage, pages.length) - 1 : 0;
        setMdPageIndex(idx);
        setMdPageInputValue(String(idx + 1));
      } catch {
        if (!cancelled) setMdPages([""]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [docId, docInfo, initialPage]);

  const pdfFile = useMemo(() => ({ url: `/api/documents/${docId}/file` }), [docId]);
  const pdfWidth = useMemo(() => Math.min(800, typeof window !== "undefined" ? window.innerWidth - 80 : 800), []);
  const pdfHeight = useMemo(() => Math.ceil(pdfWidth * (11 / 8.5)), [pdfWidth]);

  const highlightPage = initialPage ?? currentPage;
  const onHighlightPage = currentPage === highlightPage;
  const highlightPhrase = pageHighlightText ?? excerpt;

  const handleTextSuccess = useCallback(
    (textContent: { items: Array<Record<string, unknown>> }) => {
      if (!onHighlightPage || !highlightPhrase?.trim()) {
        highlightItemsRef.current = new Set();
        return;
      }
      const textItems: TextItemWithIndex[] = [];
      textContent.items.forEach((it, idx) => {
        if ("str" in it && typeof it.str === "string") {
          textItems.push({ str: it.str, itemIndex: idx });
        }
      });
      highlightItemsRef.current = findHighlightItems(textItems, highlightPhrase.trim());
      setHighlightGeneration((g) => g + 1);
    },
    [onHighlightPage, highlightPhrase]
  );

  const customTextRenderer = useMemo(() => {
    void highlightGeneration;
    if (!onHighlightPage || !highlightPhrase?.trim()) return undefined;
    return ({ str, itemIndex }: { str: string; itemIndex: number }) => {
      const escaped = escapeHtml(str);
      const isHit = highlightItemsRef.current.has(itemIndex);
      if (isHit) {
        return `<mark class="viewer-excerpt-highlight">${escaped}</mark>`;
      }
      return escaped;
    };
  }, [onHighlightPage, highlightPhrase, highlightGeneration]);

  if (loading || !docInfo) {
    return (
      <div className="viewer-overlay" onClick={onClose} role="presentation">
        <div className="viewer-panel" onClick={(e) => e.stopPropagation()}>
          <div className="viewer-header">
            <span />
            <button type="button" onClick={onClose} className="viewer-close" aria-label="Close">
              <X size={20} />
            </button>
          </div>
          <div className="viewer-body viewer-body-loading">
            <div className="viewer-spinner" aria-hidden="true" />
          </div>
        </div>
      </div>
    );
  }

  const ext = (docInfo.file_name || "").toLowerCase().split(".").pop();
  const isPdf = ext === "pdf";

  return (
    <div className="viewer-overlay" onClick={onClose} role="presentation">
      <div className="viewer-panel" onClick={(e) => e.stopPropagation()}>
        <div className="viewer-header">
          <span className="truncate">{docInfo.file_name}</span>
          <button type="button" onClick={onClose} className="viewer-close" aria-label="Close">
            <X size={20} />
          </button>
        </div>
        <div className="viewer-body">
          {excerpt && excerpt.trim() && (
            <div
              className={`viewer-excerpt-callout${excerptExpanded ? " viewer-excerpt-callout--expanded" : ""}`}
              role="complementary"
              aria-label="Excerpt from search"
            >
              <span className="viewer-excerpt-label">From your search</span>
              <p className="viewer-excerpt-text">
                {excerptExpanded ? excerpt.trim() : excerptPreview(excerpt)}
              </p>
              {excerpt.trim().length > EXCERPT_PREVIEW_MAX && (
                <button
                  type="button"
                  className="viewer-excerpt-toggle"
                  onClick={() => setExcerptExpanded((e) => !e)}
                  aria-expanded={excerptExpanded}
                >
                  {excerptExpanded ? "Show less" : "Show more"}
                </button>
              )}
            </div>
          )}
          {isPdf ? (
            <>
              <div
                className="viewer-pdf-frame"
                style={{ width: pdfWidth, height: pdfHeight, minWidth: pdfWidth, minHeight: pdfHeight }}
              >
                <Document
                  file={pdfFile}
                  onLoadSuccess={({ numPages: n }) => setNumPages(n)}
                  onItemClick={({ pageNumber: p }) => {
                    const n = typeof p === "number" ? p : parseInt(String(p), 10);
                    if (!Number.isNaN(n) && n >= 1) setCurrentPage(n);
                  }}
                >
                  <Page
                    pageNumber={currentPage}
                    width={pdfWidth}
                    onGetTextSuccess={handleTextSuccess}
                    customTextRenderer={customTextRenderer}
                  />
                </Document>
              </div>
              {numPages != null && numPages > 1 && (
                <div className="viewer-pager">
                  <button
                    type="button"
                    disabled={currentPage <= 1}
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  >
                    Previous
                  </button>
                  <span className="viewer-pager-label">Page</span>
                  <input
                    type="number"
                    min={1}
                    max={numPages}
                    value={pageInputValue}
                    onChange={(e) => setPageInputValue(e.target.value)}
                    onBlur={applyPageInput}
                    onKeyDown={(e) => e.key === "Enter" && applyPageInput()}
                    className="viewer-pager-input"
                    aria-label="Page number"
                  />
                  <span className="viewer-pager-of">of {numPages}</span>
                  <button
                    type="button"
                    disabled={currentPage >= numPages}
                    onClick={() => setCurrentPage((p) => Math.min(numPages, p + 1))}
                  >
                    Next
                  </button>
                </div>
              )}
            </>
          ) : (
            <>
              <div className="viewer-md-content viewer-md-rendered">
                {(() => {
                  const raw = mdPages[mdPageIndex] ?? "";
                  const onHighlightPage = initialPage != null && mdPageIndex + 1 === initialPage;
                  if (onHighlightPage && highlightRange) {
                    const { start_char, end_char } = highlightRange;
                    const start = Math.max(0, Math.min(start_char, raw.length));
                    const end = Math.max(start, Math.min(end_char, raw.length));
                    const before = raw.slice(0, start);
                    const marked = raw.slice(start, end);
                    const after = raw.slice(end);
                    return (
                      <>
                        {before && <ReactMarkdown>{before}</ReactMarkdown>}
                        {marked && <mark className="viewer-excerpt-highlight">{marked}</mark>}
                        {after && <ReactMarkdown>{after}</ReactMarkdown>}
                      </>
                    );
                  }
                  if (!excerpt || !excerpt.trim()) {
                    return <ReactMarkdown>{raw}</ReactMarkdown>;
                  }
                  const trimmed = excerpt.trim();
                  const needle =
                    trimmed.length <= 120
                      ? trimmed
                      : trimmed.slice(0, 120).trimEnd();
                  const i = raw.indexOf(needle);
                  if (i === -1) {
                    return <ReactMarkdown>{raw}</ReactMarkdown>;
                  }
                  const before = raw.slice(0, i);
                  const after = raw.slice(i + needle.length);
                  return (
                    <>
                      {before && <ReactMarkdown>{before}</ReactMarkdown>}
                      <mark className="viewer-excerpt-highlight">{needle}</mark>
                      {after && <ReactMarkdown>{after}</ReactMarkdown>}
                    </>
                  );
                })()}
              </div>
              {mdPages.length > 1 && (
                <div className="viewer-pager">
                  <button
                    type="button"
                    disabled={mdPageIndex <= 0}
                    onClick={() => setMdPageIndex((i) => Math.max(0, i - 1))}
                  >
                    Previous
                  </button>
                  <span className="viewer-pager-label">Page</span>
                  <input
                    type="number"
                    min={1}
                    max={mdPages.length}
                    value={mdPageInputValue}
                    onChange={(e) => setMdPageInputValue(e.target.value)}
                    onBlur={applyMdPageInput}
                    onKeyDown={(e) => e.key === "Enter" && applyMdPageInput()}
                    className="viewer-pager-input"
                    aria-label="Page number"
                  />
                  <span className="viewer-pager-of">of {mdPages.length}</span>
                  <button
                    type="button"
                    disabled={mdPageIndex >= mdPages.length - 1}
                    onClick={() => setMdPageIndex((i) => Math.min(mdPages.length - 1, i + 1))}
                  >
                    Next
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
