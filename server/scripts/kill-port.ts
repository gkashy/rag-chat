/**
 * Kill any process listening on the given port. Cross-platform (Windows: netstat + taskkill; Unix: lsof).
 */

import { execSync } from "child_process";

const isWindows = process.platform === "win32";

export async function killProcessOnPort(port: string): Promise<void> {
  const pids = isWindows ? getPidsOnPortWindows(port) : getPidsOnPortUnix(port);
  if (pids.length === 0) return;
  for (const pid of pids) {
    try {
      if (isWindows) {
        execSync(`taskkill /PID ${pid} /F`, { encoding: "utf8", stdio: "ignore", shell: true });
      } else {
        process.kill(pid, "SIGTERM");
      }
    } catch {
      // process may already be gone
    }
  }
  await new Promise((r) => setTimeout(r, 1000));
}

function getPidsOnPortUnix(port: string): number[] {
  try {
    const out = execSync(`lsof -ti :${port}`, { encoding: "utf8", stdio: ["pipe", "pipe", "ignore"] }).trim();
    if (!out) return [];
    return out.split(/\s+/).filter(Boolean).map(Number).filter((n) => !Number.isNaN(n));
  } catch {
    return [];
  }
}

function getPidsOnPortWindows(port: string): number[] {
  try {
    const out = execSync("netstat -ano", { encoding: "utf8", stdio: ["pipe", "pipe", "ignore"], shell: true });
    const pids = new Set<number>();
    const portSuffix = `:${port}`;
    const portRegex = new RegExp(`${portSuffix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?:\\s|$)`);
    for (const line of out.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      if (!portRegex.test(trimmed) || !trimmed.includes("LISTENING")) continue;
      const parts = trimmed.split(/\s+/);
      const pidStr = parts[parts.length - 1];
      const pid = parseInt(pidStr, 10);
      if (!Number.isNaN(pid) && pid > 0) pids.add(pid);
    }
    return [...pids];
  } catch {
    return [];
  }
}
