import { describe, it, expect, vi, beforeEach } from "vitest";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const mockUpsert = vi.fn().mockResolvedValue(undefined);
const mockGetCollections = vi.fn().mockResolvedValue({
  collections: [{ name: "knowledgesync_docs" }],
});
const mockCreateCollection = vi.fn().mockResolvedValue(true);

vi.mock("../utils/fileContent.js", () => ({
  getTextContentWithPages: vi.fn().mockResolvedValue({
    pages: ["Some document text content for chunking."],
    fullText: "Some document text content for chunking.",
  }),
}));

vi.mock("./vectorStore.js", () => ({
  getQdrantClient: vi.fn().mockReturnValue({
    getCollections: mockGetCollections,
    createCollection: mockCreateCollection,
    upsert: mockUpsert,
  }),
  getEmbeddings: vi.fn().mockReturnValue({
    embedDocuments: vi.fn().mockImplementation((texts: string[]) =>
      Promise.resolve(texts.map(() => new Array(1536).fill(0)))
    ),
  }),
}));

describe("indexer", () => {
  beforeEach(() => {
    mockUpsert.mockClear();
    mockCreateCollection.mockClear();
    mockGetCollections.mockClear();
    mockGetCollections.mockResolvedValue({ collections: [] });
  });

  describe("indexDocumentToQdrant", () => {
    it("upserts points with doc_id and document_title in payload for removal by doc", async () => {
      const { indexDocumentToQdrant } = await import("./indexer.js");
      const result = await indexDocumentToQdrant(
        "5",
        path.join(__dirname, "..", "..", "README.md"),
        "My Doc"
      );

      expect(result.chunksIndexed).toBeGreaterThan(0);
      expect(mockUpsert).toHaveBeenCalled();
      const upsertCall = mockUpsert.mock.calls[0];
      const points = upsertCall[1].points as Array<{ payload: { doc_id: string; document_title: string } }>;
      expect(points.length).toBeGreaterThan(0);
      points.forEach((p) => {
        expect(p.payload.doc_id).toBe("5");
        expect(p.payload.document_title).toBe("My Doc");
        expect(typeof p.payload.text).toBe("string");
        expect(typeof (p.payload as { page?: number }).page).toBe("number");
        expect((p.payload as { pages?: number[] }).pages).toBeUndefined();
      });
    });

    it("returns chunksIndexed 0 when file content is empty", async () => {
      const { getTextContentWithPages } = await import("../utils/fileContent.js");
      (getTextContentWithPages as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
        pages: [""],
        fullText: "",
      });
      const { indexDocumentToQdrant } = await import("./indexer.js");
      const result = await indexDocumentToQdrant("1", "/tmp/empty.pdf", "Title");
      expect(result.chunksIndexed).toBe(0);
      expect(mockUpsert).not.toHaveBeenCalled();
    });
  });
});
