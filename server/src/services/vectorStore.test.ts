import { describe, it, expect, vi, beforeEach } from "vitest";

const mockDelete = vi.fn().mockResolvedValue(undefined);
const mockGetCollections = vi.fn().mockResolvedValue({
  collections: [{ name: "knowledgesync_docs" }],
});
const mockCount = vi.fn().mockResolvedValue({ count: 0 });

vi.mock("@qdrant/js-client-rest", () => ({
  QdrantClient: vi.fn().mockImplementation(() => ({
    getCollections: mockGetCollections,
    delete: mockDelete,
    count: mockCount,
  })),
}));

vi.mock("@langchain/openai", () => ({
  OpenAIEmbeddings: vi.fn().mockImplementation(() => ({
    embedDocuments: vi.fn().mockResolvedValue([]),
  })),
}));

describe("vectorStore", () => {
  beforeEach(() => {
    mockDelete.mockClear();
    mockGetCollections.mockClear();
    mockCount.mockClear();
    mockGetCollections.mockResolvedValue({
      collections: [{ name: "knowledgesync_docs" }],
    });
    mockCount.mockResolvedValue({ count: 0 });
  });

  describe("deleteVectorsByDocId", () => {
    it("calls delete with filter matching doc_id so document can be removed from vector store", async () => {
      const { deleteVectorsByDocId } = await import("./vectorStore.js");
      await deleteVectorsByDocId("42");
      expect(mockDelete).toHaveBeenCalledWith("knowledgesync_docs", {
        filter: {
          must: [{ key: "doc_id", match: { value: "42" } }],
        },
      });
    });

    it("uses string doc_id so payload metadata is consistent with indexer", async () => {
      const { deleteVectorsByDocId } = await import("./vectorStore.js");
      await deleteVectorsByDocId("7");
      const call = mockDelete.mock.calls[0];
      const filter = call[1].filter;
      expect(filter.must[0].key).toBe("doc_id");
      expect(filter.must[0].match.value).toBe("7");
    });

    it("does not call delete when collection does not exist", async () => {
      mockGetCollections.mockResolvedValueOnce({ collections: [] });
      const { deleteVectorsByDocId } = await import("./vectorStore.js");
      await deleteVectorsByDocId("1");
      expect(mockDelete).not.toHaveBeenCalled();
    });
  });
});
