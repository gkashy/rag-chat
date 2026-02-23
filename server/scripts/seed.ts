/**
 * Seed script: ensure backend is running, load PDFs from test-fixtures (or download from a fixed
 * arXiv list into test-fixtures), then upload each via the upload API (extract metadata, SQLite, Qdrant).
 *
 * Run: npm run seed (from server) or npx tsx server/scripts/seed.ts from repo root.
 * Loads server/.env so OPENAI_API_KEY is available to the spawned backend.
 */

import { config } from "dotenv";
import { readdir, readFile, mkdir, writeFile } from "fs/promises";
import path from "path";
import { fileURLToPath } from "url";
import { spawn } from "child_process";
import type { ChildProcess } from "child_process";
import { killProcessOnPort } from "./kill-port.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SERVER_ROOT = path.join(__dirname, "..");
config({ path: path.join(SERVER_ROOT, ".env") });
const FIXTURES_DIR = path.join(SERVER_ROOT, "test-fixtures");
const PORT = process.env.PORT ?? "3030";
const BASE_URL = `http://127.0.0.1:${PORT}`;

let serverChild: ChildProcess | null = null;

function killServerWeStarted(): void {
  if (serverChild) {
    serverChild.kill("SIGTERM");
    serverChild = null;
  }
}

/** arXiv IDs to fetch when fixtures are missing. Empty = use only existing files in test-fixtures. */
const ARXIV_IDS: string[] = [];

async function isBackendUp(): Promise<boolean> {
  try {
    const res = await fetch(`${BASE_URL}/api/documents`, { method: "GET" });
    return res.ok;
  } catch {
    return false;
  }
}

async function waitForBackend(maxWaitMs: number): Promise<boolean> {
  const step = 500;
  for (let elapsed = 0; elapsed < maxWaitMs; elapsed += step) {
    if (await isBackendUp()) return true;
    await new Promise((r) => setTimeout(r, step));
  }
  return false;
}

function startBackend(): void {
  serverChild = spawn("npx", ["tsx", "src/index.ts"], {
    cwd: SERVER_ROOT,
    stdio: "ignore",
    detached: false,
    shell: true,
    env: { ...process.env, NODE_ENV: undefined },
  });
  const onExit = () => {
    killServerWeStarted();
    process.exitCode = process.exitCode ?? 130;
  };
  process.on("SIGINT", onExit);
  process.on("SIGTERM", onExit);
  process.on("exit", killServerWeStarted);
}

async function ensureBackend(): Promise<void> {
  if (await isBackendUp()) {
    console.log("Backend already running.");
    return;
  }
  console.log("Killing any process on port " + PORT + "...");
  await killProcessOnPort(PORT);
  console.log("Backend not running. Starting server...");
  startBackend();
  const up = await waitForBackend(15000);
  if (!up) {
    killServerWeStarted();
    throw new Error("Backend did not become ready in time.");
  }
  console.log("Backend is ready.");
}

const FIXTURE_EXT = [".pdf", ".md"];

async function listFilesInFixtures(): Promise<string[]> {
  try {
    const entries = await readdir(FIXTURES_DIR, { withFileTypes: true });
    return entries
      .filter(
        (e) =>
          e.isFile() &&
          FIXTURE_EXT.some((ext) => e.name.toLowerCase().endsWith(ext))
      )
      .map((e) => path.join(FIXTURES_DIR, e.name))
      .sort();
  } catch (err: unknown) {
    if (err && typeof err === "object" && "code" in err && (err as NodeJS.ErrnoException).code === "ENOENT")
      return [];
    throw err;
  }
}

async function listPdfsInFixtures(): Promise<string[]> {
  const all = await listFilesInFixtures();
  return all.filter((p) => p.toLowerCase().endsWith(".pdf"));
}

async function downloadPdf(arxivId: string): Promise<Buffer> {
  const url = `https://arxiv.org/pdf/${arxivId}.pdf`;
  const res = await fetch(url, { redirect: "follow" });
  if (!res.ok) throw new Error(`Failed to fetch ${url}: ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length < 1000) throw new Error(`Download too small for ${arxivId}`);
  return buf;
}

async function ensureFixtures(): Promise<string[]> {
  await mkdir(FIXTURES_DIR, { recursive: true });
  const existingPdfs = await listPdfsInFixtures();
  if (existingPdfs.length > 0) {
    const all = await listFilesInFixtures();
    console.log(`Using ${all.length} existing file(s) in test-fixtures (${existingPdfs.length} PDF(s)).`);
    return all;
  }
  console.log("No PDFs in test-fixtures. Downloading from arXiv...");
  const downloaded: string[] = [];
  for (const id of ARXIV_IDS) {
    try {
      const buf = await downloadPdf(id);
      const outPath = path.join(FIXTURES_DIR, `${id}.pdf`);
      await writeFile(outPath, buf);
      downloaded.push(outPath);
      console.log(`  Downloaded ${id}.pdf`);
    } catch (err) {
      console.warn(`  Skip ${id}:`, err instanceof Error ? err.message : err);
    }
    await new Promise((r) => setTimeout(r, 800));
  }
  if (downloaded.length === 0) throw new Error("No PDFs could be downloaded.");
  console.log(`Downloaded ${downloaded.length} PDF(s) to test-fixtures.`);
  const all = await listFilesInFixtures();
  return all;
}

async function uploadFile(filePath: string): Promise<void> {
  const name = path.basename(filePath);
  const buf = await readFile(filePath);
  const ext = path.extname(name).toLowerCase();
  const mime = ext === ".pdf" ? "application/pdf" : "text/markdown";
  const blob = new Blob([buf], { type: mime });
  const formData = new FormData();
  formData.append("file", blob, name);

  const startRes = await fetch(`${BASE_URL}/api/upload/start`, { method: "POST" });
  if (!startRes.ok) throw new Error(`Upload start failed: ${startRes.status}`);
  const { uploadId } = (await startRes.json()) as { uploadId: string };

  const res = await fetch(`${BASE_URL}/api/upload`, {
    method: "POST",
    headers: { "X-Upload-Id": uploadId },
    body: formData,
  });

  if (!res.ok) {
    const text = await res.text();
    if (res.status === 500 && /API key|OPENAI/.test(text) && !process.env.OPENAI_API_KEY) {
      throw new Error(
        `Upload ${name}: ${res.status}. Set OPENAI_API_KEY in the environment for extract and embedding.`
      );
    }
    throw new Error(`Upload ${name}: ${res.status} ${text}`);
  }
}

async function main(): Promise<void> {
  console.log("KnowledgeSync seed script\n");

  await ensureBackend();
  const filePaths = await ensureFixtures();

  console.log(`Uploading ${filePaths.length} document(s) via upload API...`);
  for (let i = 0; i < filePaths.length; i++) {
    const p = filePaths[i];
    process.stdout.write(`  [${i + 1}/${filePaths.length}] ${path.basename(p)} ... `);
    try {
      await uploadFile(p);
      console.log("OK");
    } catch (err) {
      console.log("FAIL:", err instanceof Error ? err.message : err);
    }
  }

  console.log("\nDone.");
  killServerWeStarted();
}

main().catch((err) => {
  console.error(err);
  killServerWeStarted();
  process.exit(1);
});
