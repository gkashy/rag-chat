#!/usr/bin/env node
/**
 * Preflight checks: dependencies, Qdrant, API key. Run from repo root: npm run preflight
 * Windows-compatible: uses shell for Docker checks, ASCII symbols when console may not support Unicode.
 */

import { readFileSync, existsSync, readdirSync } from "fs";
import { execSync } from "child_process";
import { fileURLToPath } from "url";
import path from "path";

const isWindows = process.platform === "win32";

/** Run a command in the system shell (needed on Windows for PATH / .exe resolution). */
function runCommand(command, options = {}) {
  try {
    execSync(command, {
      encoding: "utf8",
      stdio: ["pipe", "pipe", "ignore"],
      shell: true,
      ...options,
    });
    return true;
  } catch {
    return false;
  }
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, "..");
const SERVER_ENV = path.join(ROOT, "server", ".env");
const FIXTURES_DIR = path.join(ROOT, "server", "test-fixtures");

/** Reject keys that are the example placeholder from server/.env.example */
const API_KEY_PLACEHOLDERS = [
  "your_openai_api_key_here",
  "sk-...",
  "",
];
function isPlaceholderApiKey(value) {
  if (!value || value.length < 10) return true;
  const normalized = value.trim().toLowerCase();
  return API_KEY_PLACEHOLDERS.some((p) => p.toLowerCase() === normalized || normalized === p.toLowerCase());
}

const c = {
  reset: "\x1b[0m",
  bold: "\x1b[1m",
  dim: "\x1b[2m",
  green: "\x1b[32m",
  red: "\x1b[31m",
  yellow: "\x1b[33m",
  cyan: "\x1b[36m",
};

const sym = isWindows ? { pass: "[OK]", fail: "[X]", warn: "[!]" } : { pass: "✓", fail: "✗", warn: "⚠" };

function pass(msg) {
  console.log(`  ${c.green}${sym.pass}${c.reset} ${msg}`);
}
function fail(msg, fix) {
  console.log(`  ${c.red}${sym.fail}${c.reset} ${msg}`);
  if (fix) console.log(`    ${c.dim}-> ${fix}${c.reset}`);
}
function warn(msg, fix) {
  console.log(`  ${c.yellow}${sym.warn}${c.reset} ${msg}`);
  if (fix) console.log(`    ${c.dim}-> ${fix}${c.reset}`);
}
function header(title) {
  console.log(`\n${c.bold}${c.cyan}${title}${c.reset}`);
}

function checkDependencies() {
  const nodeModules = path.join(ROOT, "node_modules");
  const ok = existsSync(nodeModules);
  if (ok) pass("Dependencies installed");
  else fail("Dependencies not installed", "Run npm install from the repo root.");
  return ok;
}

function checkDocker() {
  const dockerOk = runCommand("docker --version");
  const composeOk = runCommand("docker compose version") || runCommand("docker-compose --version");
  if (dockerOk && composeOk) pass("Docker and Docker Compose available");
  else if (!dockerOk) warn("Docker not found", "Install Docker Desktop (or Docker Engine) to run Qdrant locally. Then run: docker compose up -d");
  else warn("Docker Compose not found", "Install Docker Desktop (includes Compose), or install the docker-compose plugin. Needed to run Qdrant: docker compose up -d");
  return dockerOk && composeOk;
}

async function checkQdrant() {
  const url = process.env.QDRANT_URL || "http://localhost:6333";
  try {
    const res = await fetch(url, { method: "GET", signal: AbortSignal.timeout(3000) });
    const ok = res.ok || res.status === 401; // 401 = running but auth required
    if (ok) pass("Qdrant is running");
    else fail("Qdrant returned an error", `Ensure Qdrant is running (e.g. docker compose up -d).`);
    return ok;
  } catch (e) {
    fail("Qdrant is not reachable", "Start Qdrant with: docker compose up -d (port 6333).");
    return false;
  }
}

function checkApiKey() {
  let value = process.env.OPENAI_API_KEY;
  if (!value && existsSync(SERVER_ENV)) {
    try {
      const content = readFileSync(SERVER_ENV, "utf8");
      const lines = content.split(/\r?\n/);
      const line = lines.find((l) => /^\s*OPENAI_API_KEY\s*=/.test(l));
      if (line) value = line.replace(/^\s*OPENAI_API_KEY\s*=\s*/, "").trim().replace(/\r$/, "");
    } catch {
      // ignore
    }
  }
  const ok = value && !isPlaceholderApiKey(value);
  if (ok) pass("OpenAI API key is set");
  else {
    warn(
      "OpenAI API key not set or still the example placeholder",
      "Replace your_openai_api_key_here in server/.env with a real key (or set OPENAI_API_KEY in env). You'll receive an API key during the interview if needed."
    );
  }
  return ok;
}

function checkSeedFixtures() {
  let count = 0;
  try {
    if (existsSync(FIXTURES_DIR)) {
      const names = readdirSync(FIXTURES_DIR, { withFileTypes: true });
      count = names.filter(
        (e) =>
          e.isFile() &&
          (e.name.toLowerCase().endsWith(".pdf") || e.name.toLowerCase().endsWith(".md"))
      ).length;
    }
  } catch {
    // ignore
  }
  if (count > 0) {
    pass(`Seed fixtures present (${count} file(s) in server/test-fixtures)`);
    return true;
  }
  warn(
    "No seed PDFs or MDs in server/test-fixtures",
    "Run npm run seed to download PDFs from arXiv and populate the vector store."
  );
  return false;
}

async function main() {
  console.log(`${c.bold}KnowledgeSync preflight checks${c.reset}`);

  header("Dependencies");
  const depsOk = checkDependencies();

  header("Docker");
  const dockerOk = checkDocker();

  header("Services");
  const qdrantOk = await checkQdrant();

  header("Configuration");
  const apiOk = checkApiKey();

  header("Seed");
  const fixturesOk = checkSeedFixtures();

  const allOk = depsOk && qdrantOk;
  console.log("");
  if (allOk) {
    console.log(`${c.green}${c.bold}Preflight passed.${c.reset} You can run npm run dev or npm run seed.`);
    if (!apiOk) console.log(`${c.dim}(Add OPENAI_API_KEY to server/.env to use seed or RAG.)${c.reset}`);
    if (!fixturesOk) console.log(`${c.dim}(Run npm run seed to add PDFs to server/test-fixtures.)${c.reset}`);
  } else {
    console.log(`${c.yellow}${c.bold}Some checks failed.${c.reset} Fix the items above and run npm run preflight again.`);
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
