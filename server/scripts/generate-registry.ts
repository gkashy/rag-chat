/**
 * Generates registry.json for testing the deduper against a larger dataset.
 * Run: npx tsx server/scripts/generate-registry.ts
 */
import { writeFile } from "fs/promises";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TOPICS = ["Frontend", "Backend", "DevOps", "Data"] as const;
const ACCESS = ["public", "internal", "restricted"] as const;
const COUNT = 450;

async function main() {
  const registry = Array.from({ length: COUNT }, (_, i) => ({
    documentTitle: `Document ${i + 1} Title`,
    primaryTopic: TOPICS[i % TOPICS.length],
    requiredAccessLevel: ACCESS[i % ACCESS.length],
  }));
  const outPath = path.join(__dirname, "..", "data", "registry.json");
  await writeFile(outPath, JSON.stringify(registry, null, 2));
  console.log(`Wrote ${registry.length} entries to ${outPath}`);
}

main().catch(console.error);
