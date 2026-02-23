#!/usr/bin/env node
/**
 * Clean script: ensure backend is running (start and stop it if needed, like seed), delete all documents
 * via the API (DB, Qdrant, uploads). Option --fixtures: also delete all PDF and MD files in
 * server/test-fixtures so the next seed re-downloads PDFs.
 *
 * Run from repo root: node scripts/clean.mjs [--fixtures]
 */

import { readdir, unlink, readFile } from "fs/promises";
import path from "path";
import { fileURLToPath } from "url";
import { spawn } from "child_process";
import { killProcessOnPort } from "./kill-port.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, "..");
const SERVER_ROOT = path.join(ROOT, "server");
const FIXTURES_DIR = path.join(ROOT, "server", "test-fixtures");
const SERVER_ENV = path.join(ROOT, "server", ".env");

let serverChild = null;

function killServerWeStarted() {
  if (serverChild) {
    serverChild.kill("SIGTERM");
    serverChild = null;
  }
}

async function waitForBackend(maxWaitMs) {
  const step = 500;
  for (let elapsed = 0; elapsed < maxWaitMs; elapsed += step) {
    if (await isBackendUp()) return true;
    await new Promise((r) => setTimeout(r, step));
  }
  return false;
}

function startBackend() {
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

async function ensureBackend() {
  if (await isBackendUp()) {
    console.log("Backend already running.");
    return;
  }
  const port = process.env.PORT || "3030";
  console.log("Killing any process on port " + port + "...");
  await killProcessOnPort(port);
  console.log("Starting server...");
  startBackend();
  const up = await waitForBackend(15000);
  if (!up) {
    killServerWeStarted();
    throw new Error("Backend did not become ready in time.");
  }
  console.log("Backend is ready.");
}

async function loadServerEnv() {
  try {
    const content = await readFile(SERVER_ENV, "utf8");
    for (const line of content.split(/\n/)) {
      const m = line.match(/^\s*PORT\s*=\s*(.+)\s*$/);
      if (m) {
        const val = m[1].replace(/^["']|["']$/g, "").trim();
        if (val) process.env.PORT = val;
        break;
      }
    }
  } catch {
    // no .env or no PORT
  }
}

function getBaseUrl() {
  const port = process.env.PORT || "3030";
  return `http://127.0.0.1:${port}`;
}

async function isBackendUp() {
  try {
    const res = await fetch(`${getBaseUrl()}/api/documents`, { method: "GET" });
    return res.ok;
  } catch {
    return false;
  }
}

async function main() {
  await loadServerEnv();
  const withFixtures = process.argv.includes("--fixtures");

  await ensureBackend();

  const baseUrl = getBaseUrl();
  const listRes = await fetch(`${baseUrl}/api/documents`);
  if (!listRes.ok) {
    console.error("Failed to list documents:", listRes.status);
    process.exit(1);
  }
  const { documents } = await listRes.json();
  const ids = (documents || []).map((d) => d.id).filter((id) => id != null);

  if (ids.length === 0) {
    console.log("No documents to delete.");
  } else {
    console.log(`Deleting ${ids.length} document(s)...`);
    for (const id of ids) {
      const delRes = await fetch(`${baseUrl}/api/documents/${id}`, { method: "DELETE" });
      if (!delRes.ok) {
        console.warn(`  DELETE ${id}: ${delRes.status}`);
      } else {
        console.log(`  Deleted document ${id}`);
      }
    }
  }

  if (withFixtures) {
    let count = 0;
    try {
      const entries = await readdir(FIXTURES_DIR, { withFileTypes: true });
      for (const e of entries) {
        if (!e.isFile()) continue;
        const lower = e.name.toLowerCase();
        if (lower.endsWith(".pdf") || lower.endsWith(".md")) {
          await unlink(path.join(FIXTURES_DIR, e.name));
          count++;
          console.log(`  Removed fixture: ${e.name}`);
        }
      }
      if (count > 0) {
        console.log(`Removed ${count} file(s) from server/test-fixtures. Run npm run seed to re-download PDFs.`);
      } else {
        console.log("No PDF or MD files in server/test-fixtures to remove.");
      }
    } catch (err) {
      if (err && typeof err === "object" && "code" in err && err.code === "ENOENT") {
        console.log("server/test-fixtures directory does not exist.");
      } else {
        throw err;
      }
    }
  } else {
    console.log("Tip: pass --fixtures to also remove PDF/MD files from server/test-fixtures.");
  }

  console.log("Done.");
  killServerWeStarted();
}

main().catch((err) => {
  console.error(err);
  killServerWeStarted();
  process.exit(1);
});
