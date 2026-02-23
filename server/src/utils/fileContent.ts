import { readFile } from "fs/promises";
import path from "path";

/** Run pdf-parse with TrueType font warnings suppressed. */
async function parsePdf(data: Buffer) {
  const pdfParse = (await import("pdf-parse")).default;
  const origWarn = console.warn;
  console.warn = (...args: unknown[]) => {
    if (typeof args[0] === "string" && args[0].includes("TT: undefined function")) return;
    origWarn.apply(console, args);
  };
  try {
    return await pdfParse(data);
  } finally {
    console.warn = origWarn;
  }
}

/**
 * Reads file content as text. Supports .pdf (via pdf-parse), .md, .txt, and other text files.
 */
export async function getTextContent(filePath: string): Promise<string> {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === ".pdf") {
    const data = await readFile(filePath);
    const { text } = await parsePdf(data);
    return text ?? "";
  }
  const buf = await readFile(filePath, "utf-8");
  return buf;
}

const PARAGRAPHS_PER_PAGE_MD = 3;

export interface TextWithPages {
  pages: string[];
  fullText: string;
}

/**
 * Reads file content with page boundaries. PDF: split by character count into numpages; MD: split by paragraphs, group every N into a page.
 */
export async function getTextContentWithPages(filePath: string): Promise<TextWithPages> {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === ".pdf") {
    const data = await readFile(filePath);
    const { text, numpages } = await parsePdf(data);
    const raw = (text ?? "").trim();
    const n = Math.max(1, typeof numpages === "number" ? numpages : 1);
    if (!raw) return { pages: Array(n).fill(""), fullText: "" };
    const len = raw.length;
    const pages: string[] = [];
    for (let i = 0; i < n; i++) {
      const start = Math.floor((len * i) / n);
      const end = i === n - 1 ? len : Math.floor((len * (i + 1)) / n);
      pages.push(raw.slice(start, end));
    }
    return { pages, fullText: raw };
  }
  const buf = await readFile(filePath, "utf-8");
  const paragraphs = buf.split(/\n\n+/).filter((p) => p.trim().length > 0);
  const pages: string[] = [];
  for (let i = 0; i < paragraphs.length; i += PARAGRAPHS_PER_PAGE_MD) {
    const group = paragraphs.slice(i, i + PARAGRAPHS_PER_PAGE_MD).join("\n\n");
    pages.push(group);
  }
  if (pages.length === 0) pages.push("");
  const fullText = paragraphs.join("\n\n");
  return { pages, fullText };
}
