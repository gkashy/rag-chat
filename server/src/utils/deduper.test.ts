import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { writeFile, mkdir, unlink } from "fs/promises";
import path from "path";
import { fileURLToPath } from "url";
import { findDuplicates } from "./deduper.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const testDataDir = path.join(__dirname, "..", "..", "data");

describe("deduper", () => {
  let registryPath: string;

  beforeEach(async () => {
    await mkdir(testDataDir, { recursive: true });
    registryPath = path.join(testDataDir, "deduper-test-registry.json");
  });

  afterEach(async () => {
    try {
      await unlink(registryPath);
    } catch {
      // ignore if file was not created (e.g. missing-registry test)
    }
  });

  it("returns something when registry file is missing", async () => {
    const result = await findDuplicates(
      { documentTitle: "X", primaryTopic: "Backend", requiredAccessLevel: "public" },
      path.join(testDataDir, "nonexistent.json")
    );
    expect(result).toBeDefined();
    expect(result).toBeTruthy();
  });

  it("returns an object with isDuplicate and matches", async () => {
    await writeFile(registryPath, "[]", "utf-8");
    const result = await findDuplicates(
      { documentTitle: "Any", primaryTopic: "Data", requiredAccessLevel: "internal" },
      registryPath
    );
    expect(result).toBeDefined();
    expect(typeof result.isDuplicate).toBe("boolean");
    expect(Array.isArray(result.matches)).toBe(true);
  });

  it("handles small registry without throwing", async () => {
    await writeFile(
      registryPath,
      JSON.stringify([
        { documentTitle: "Doc 1", primaryTopic: "Frontend", requiredAccessLevel: "public" },
        { documentTitle: "Doc 2", primaryTopic: "Backend", requiredAccessLevel: "internal" },
      ]),
      "utf-8"
    );
    const result = await findDuplicates(
      { documentTitle: "Other", primaryTopic: "DevOps", requiredAccessLevel: "restricted" },
      registryPath
    );
    expect(result).toBeDefined();
    expect(result.matches).toBeDefined();
  });
});
