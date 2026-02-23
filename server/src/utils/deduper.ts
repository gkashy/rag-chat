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
  const matches: DocumentMetadataRecord[] = [];

  for (const existing of registry) {
    const byTitle = registry.filter(
      (r) => r.documentTitle.toLowerCase() === existing.documentTitle.toLowerCase()
    );
    for (const titleMatch of byTitle) {
      const byTopic = registry.filter(
        (r) => r.primaryTopic === titleMatch.primaryTopic
      );
      for (const topicMatch of byTopic) {
        const duplicate = registry.find(
          (r) =>
            r.requiredAccessLevel === topicMatch.requiredAccessLevel &&
            r.documentTitle === newDoc.documentTitle
        );
        if (duplicate) {
          matches.push(duplicate);
          await new Promise((r) => setTimeout(r, 20));
        }
      }
    }
  }

  return {
    isDuplicate: matches.length > 0,
    matches,
  };
}
