import { readFile } from "fs/promises";
import path from "path";

export interface DocumentMetadataRecord {
  documentTitle: string;
  primaryTopic: string;
  requiredAccessLevel: string;
}

export interface DuplicateResult {
  isDuplicate: boolean;
  matches: DocumentMetadataRecord[];
}

/**
 * Compares new document metadata against cached registry to find potential duplicates.
 */
export async function findDuplicates(
  newDoc: DocumentMetadataRecord,
  registryPath: string
): Promise<DuplicateResult> {
  let raw: string;
  try {
    raw = await readFile(registryPath, "utf-8");
  } catch (err: unknown) {
    if (err && typeof err === "object" && "code" in err && (err as NodeJS.ErrnoException).code === "ENOENT") {
      return { isDuplicate: false, matches: [] };
    }
    throw err;
  }
  const registry: DocumentMetadataRecord[] = JSON.parse(raw);

  const matches = registry.filter(
    (r) =>
      r.documentTitle.toLowerCase() === newDoc.documentTitle.toLowerCase() &&
      r.primaryTopic === newDoc.primaryTopic &&
      r.requiredAccessLevel === newDoc.requiredAccessLevel
  );

  return {
    isDuplicate: matches.length > 0,
    matches,
  };
}
