import { describe, it, expect } from "vitest";
import { DocumentMetadataSchema } from "./extractor.js";

describe("extractor schema", () => {
  it("accepts valid metadata with allowed primaryTopic values", () => {
    const valid = {
      documentTitle: "API Design",
      primaryTopic: "Backend",
      requiredAccessLevel: "internal",
    };
    const result = DocumentMetadataSchema.safeParse(valid);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.documentTitle).toBe("API Design");
      expect(result.data.primaryTopic).toBe("Backend");
    }
  });

  it("accepts all allowed primaryTopic enum values", () => {
    const topics = ["Frontend", "Backend", "DevOps", "Data"] as const;
    for (const topic of topics) {
      const result = DocumentMetadataSchema.safeParse({
        documentTitle: "Doc",
        primaryTopic: topic,
        requiredAccessLevel: "public",
      });
      expect(result.success).toBe(true);
    }
  });

  it("accepts all requiredAccessLevel values", () => {
    const levels = ["public", "internal", "restricted"] as const;
    for (const level of levels) {
      const result = DocumentMetadataSchema.safeParse({
        documentTitle: "Doc",
        primaryTopic: "Data",
        requiredAccessLevel: level,
      });
      expect(result.success).toBe(true);
    }
  });
});
