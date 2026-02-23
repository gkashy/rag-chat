/**
 * Dev script: kill any process on PORT, then run tsx watch. Loads .env so the server has OPENAI_API_KEY etc.
 * Run: npm run dev (from server). Windows-compatible (uses netstat/taskkill when needed).
 */

import { config } from "dotenv";
import path from "path";
import { fileURLToPath } from "url";
import { spawn } from "child_process";
import { killProcessOnPort } from "./kill-port.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SERVER_ROOT = path.join(__dirname, "..");
config({ path: path.join(SERVER_ROOT, ".env") });

const PORT = process.env.PORT ?? "3030";

await killProcessOnPort(PORT);

const child = spawn("npx", ["tsx", "watch", "src/index.ts"], {
  cwd: SERVER_ROOT,
  stdio: "inherit",
  shell: true,
  env: { ...process.env, NODE_ENV: undefined },
});

function shutdown(signal: NodeJS.Signals) {
  child.kill(signal);
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));

child.on("exit", (code, signal) => {
  if (signal === "SIGINT" || signal === "SIGTERM") process.exit(0);
  process.exit(code ?? 1);
});
