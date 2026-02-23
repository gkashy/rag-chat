#!/usr/bin/env node
/**
 * Preflight checks: dependencies, Qdrant, API key, seed. Auto-fixes where possible.
 * Run from repo root: npm run preflight
 * - If Qdrant not running and Docker available: runs docker compose up -d
 * - If not seeded: runs npm run seed
 * - If Docker/Compose missing: errors out (cannot fix)
 * - If OpenAI key missing: prompts user (key will be provided in interview)
 */

import { readFileSync, existsSync, readdirSync } from "fs";
import { execSync } from "child_process";
import { fileURLToPath } from "url";
import path from "path";

const isWindows = process.platform === "win32";

/** Run a command; returns true if exit 0. */
function runCommand(command, options = {}) {
  try {
    execSync(command, {
      encoding: "utf8",
      stdio: ["pipe", "pipe", "ignore"],
      shell: true,
      cwd: options.cwd || process.cwd(),
      ...options,
    });
    return true;
  } catch {
    return false;
  }
}

/** Run a command and stream output to the console. */
function runCommandVisible(command, options = {}) {
  try {
    execSync(command, {
      encoding: "utf8",
      stdio: "inherit",
      shell: true,
      cwd: options.cwd || process.cwd(),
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

const actions = [];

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
function did(msg) {
  console.log(`  ${c.dim}→ ${msg}${c.reset}`);
  actions.push(msg);
}

function checkDependencies() {
  const nodeModules = path.join(ROOT, "node_modules");
  if (existsSync(nodeModules)) {
    pass("Dependencies installed");
    return true;
  }
  fail("Dependencies not installed");
  console.log(`  ${c.dim}Running: npm install${c.reset}`);
  const ok = runCommandVisible("npm install", { cwd: ROOT });
  if (ok && existsSync(nodeModules)) {
    did("Ran: npm install");
    pass("Dependencies installed");
    return true;
  }
  console.log(`  ${c.red}${sym.fail}${c.reset} Run npm install from the repo root and try again.`);
  return false;
}

function checkDocker() {
  const dockerOk = runCommand("docker --version");
  const composeOk = runCommand("docker compose version") || runCommand("docker-compose --version");
  if (dockerOk && composeOk) {
    pass("Docker and Docker Compose available");
    return true;
  }
  if (!dockerOk) {
    fail("Docker not found. Cannot start Qdrant automatically.");
    console.log(`  ${c.dim}Install Docker Desktop (or Docker Engine), then run preflight again.${c.reset}`);
    return false;
  }
  fail("Docker Compose not found. Cannot start Qdrant automatically.");
  console.log(`  ${c.dim}Install Docker Desktop (includes Compose), or the docker-compose plugin, then run preflight again.${c.reset}`);
  return false;
}

async function checkQdrant(dockerOk) {
  const url = process.env.QDRANT_URL || "http://localhost:6333";
  try {
    const res = await fetch(url, { method: "GET", signal: AbortSignal.timeout(3000) });
    const ok = res.ok || res.status === 401;
    if (ok) {
      pass("Qdrant is running");
      return true;
    }
  } catch {
    // not reachable
  }
  if (!dockerOk) {
    fail("Qdrant is not reachable", "Start Qdrant after installing Docker (e.g. docker compose up -d).");
    return false;
  }
  warn("Qdrant is not reachable. Starting with docker compose...");
  const composeCmd = runCommand("docker compose version") ? "docker compose" : "docker-compose";
  const started = runCommandVisible(`${composeCmd} up -d`, { cwd: ROOT });
  if (started) {
    did(`Ran: ${composeCmd} up -d`);
    console.log(`  ${c.dim}Waiting a few seconds for Qdrant to be ready...${c.reset}`);
    await new Promise((r) => setTimeout(r, 4000));
  }
  try {
    const res = await fetch(url, { method: "GET", signal: AbortSignal.timeout(5000) });
    const ok = res.ok || res.status === 401;
    if (ok) {
      pass("Qdrant is running");
      return true;
    }
  } catch {
    // still not up
  }
  fail("Qdrant still not reachable", `Check logs: ${composeCmd} logs. Ensure port 6333 is free.`);
  return false;
}

function getApiKeyStatus() {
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
  return value && !isPlaceholderApiKey(value);
}

function checkApiKey() {
  const ok = getApiKeyStatus();
  if (ok) {
    pass("OpenAI API key is set");
    return true;
  }
  warn("OpenAI API key is not set or is a placeholder.");
  console.log("");
  console.log(`  ${c.bold}You can:${c.reset}`);
  console.log(`  ${c.dim}• Add your own key to server/.env: OPENAI_API_KEY=sk-...${c.reset}`);
  console.log(`  ${c.dim}• A key will be provided to you during the actual interview.${c.reset}`);
  console.log("");
  return false;
}

function countFixtures() {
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
  return count;
}

function checkSeedFixtures() {
  const count = countFixtures();
  if (count > 0) {
    pass(`Seed fixtures present (${count} file(s) in server/test-fixtures)`);
    return true;
  }
  warn("No seed PDFs or MDs in server/test-fixtures.");
  return false;
}

function runSeed() {
  console.log(`  ${c.dim}Running: npm run seed${c.reset}`);
  const ok = runCommandVisible("npm run seed", { cwd: ROOT });
  if (ok) did("Ran: npm run seed");
  return ok;
}

async function main() {
  console.log(`${c.bold}KnowledgeSync preflight${c.reset} ${c.dim}(auto-fixing where possible)${c.reset}`);

  header("Dependencies");
  const depsOk = checkDependencies();
  if (!depsOk) {
    console.log("");
    console.log(`${c.red}${c.bold}Cannot continue.${c.reset} Fix the issue above and run npm run preflight again.`);
    process.exit(1);
  }

  header("Docker");
  const dockerOk = checkDocker();
  if (!dockerOk) {
    console.log("");
    console.log(`${c.red}${c.bold}Cannot continue.${c.reset} Docker (and Docker Compose) are required to run Qdrant. Install them and run npm run preflight again.`);
    process.exit(1);
  }

  header("Services");
  const qdrantOk = await checkQdrant(dockerOk);
  if (!qdrantOk) {
    console.log("");
    console.log(`${c.red}${c.bold}Cannot continue.${c.reset} Qdrant must be reachable. Fix the issue above and run npm run preflight again.`);
    process.exit(1);
  }

  header("Configuration");
  const apiOk = checkApiKey();

  header("Seed");
  let fixturesOk = checkSeedFixtures();
  if (!fixturesOk) {
    console.log(`  ${c.dim}Running seed to populate server/test-fixtures...${c.reset}`);
    const seedOk = runSeed();
    const afterCount = countFixtures();
    fixturesOk = afterCount > 0;
    if (fixturesOk) {
      pass(`Seed fixtures present (${afterCount} file(s) in server/test-fixtures)`);
    } else if (seedOk) {
      warn("Seed ran but no PDF/MD files in server/test-fixtures.", "Check server/test-fixtures and seed script.");
    } else {
      warn("Seed did not run or failed.", "Run npm run seed manually. Set OPENAI_API_KEY in server/.env if the seed script needs to download PDFs.");
    }
  }

  if (actions.length > 0) {
    header("What we did");
    actions.forEach((a) => console.log(`  ${c.dim}• ${a}${c.reset}`));
  }

  const issues = [];
  if (!apiOk) issues.push("OpenAI API key not set — add to server/.env or use the key provided in the interview.");
  if (!fixturesOk) issues.push("No seed fixtures — run npm run seed if you need a populated vector store.");

  console.log("");
  if (issues.length === 0) {
    console.log(`${c.green}${c.bold}Preflight passed.${c.reset} You can run ${c.bold}npm run dev${c.reset}.`);
  } else {
    console.log(`${c.yellow}${c.bold}Remaining (optional):${c.reset}`);
    issues.forEach((i) => console.log(`  ${c.dim}• ${i}${c.reset}`));
    console.log("");
    console.log(`${c.green}${c.bold}You can run the app.${c.reset} ${c.bold}npm run dev${c.reset}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
