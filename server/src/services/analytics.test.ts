import { describe, it, expect } from "vitest";
import { analyzeDocumentReferences } from "./analytics.js";

describe("analytics", () => {
  describe("analyzeDocumentReferences", () => {
    it("returns an object with nodes, edges, and influence for minimal text", () => {
      const text = "Section A. This section references Section B. Section B. This section references Section C. Section C.";
      const result = analyzeDocumentReferences(text);
      expect(result).toBeDefined();
      expect(typeof result).toBe("object");
      expect(Array.isArray(result.nodes)).toBe(true);
      expect(Array.isArray(result.edges)).toBe(true);
      expect(result.influence).toBeDefined();
      expect(typeof result.influence).toBe("object");
    });

    it("does not throw on short document with no refs", () => {
      const text = "No sections here.";
      expect(() => analyzeDocumentReferences(text)).not.toThrow();
      const result = analyzeDocumentReferences(text);
      expect(result.nodes).toBeDefined();
      expect(result.edges).toBeDefined();
      expect(result.influence).toBeDefined();
    });

    it("detects section declarations and See Section refs", () => {
      const text =
        "Section A. First section with minimal content. See Section B for the next part. " +
        "Section B. Second section. See Section C for details. Section C.";
      const result = analyzeDocumentReferences(text);
      expect(result.nodes.sort()).toEqual(["A", "B", "C"]);
      expect(result.edges).toHaveLength(2);
      const edgeSet = new Set(result.edges.map((e) => `${e.from}->${e.to}`));
      expect(edgeSet).toContain("A->B");
      expect(edgeSet).toContain("B->C");
      expect(result.influence.A).toBeGreaterThan(1);
      expect(result.influence.B).toBeGreaterThan(1);
      expect(result.influence.C).toBe(1);
    });

    it("does not treat 'section with' as Section WITH", () => {
      const text = "Section A. First section with minimal content. See Section B.";
      const result = analyzeDocumentReferences(text);
      expect(result.nodes).toContain("A");
      expect(result.nodes).toContain("B");
      expect(result.nodes).not.toContain("WITH");
      expect(result.edges).toEqual([{ from: "A", to: "B" }]);
    });
  });
});
