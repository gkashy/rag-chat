/**
 * Chat endpoint. RAG-backed with hybrid retrieval: uses a query enhancer/classifier
 * to decide between keyword (FTS5), semantic (Qdrant vector), or hybrid search,
 * then generates a grounded answer via OpenAI.
 */
import { Router, Request, Response } from "express";
import { ChatOpenAI } from "@langchain/openai";
import { HumanMessage, SystemMessage } from "@langchain/core/messages";
import { analyzeQuery } from "../services/queryEnhancer.js";
import { searchHybrid, type HybridHit } from "../services/hybridSearch.js";

export const chatRouter = Router();

const SYSTEM_PROMPT = `You are KnowledgeSync, a helpful assistant that answers questions based on uploaded documents. Use ONLY the provided document excerpts to answer. If the excerpts don't contain enough information to answer, say so honestly. Cite the document title when referencing information.`;

const DIRECT_SYSTEM_PROMPT = `You are KnowledgeSync, a helpful document intelligence assistant. The user is making conversation or asking about your capabilities. Respond naturally and briefly. You can search uploaded documents using lexical, semantic, or hybrid search strategies.`;

function buildContextBlock(hits: HybridHit[]): string {
  if (hits.length === 0) {
    return "No relevant documents were found.";
  }
  return hits
    .map((hit, i) => {
      const title = hit.document_title || "Untitled";
      const page = hit.page != null ? ` (page ${hit.page})` : "";
      const source = hit.source !== "vector" ? ` [${hit.source}]` : "";
      return `[${i + 1}] "${title}"${page}${source}:\n${hit.text}`;
    })
    .join("\n\n");
}

chatRouter.post("/", async (req: Request, res: Response) => {
  const { message } = req.body;
  if (typeof message !== "string" || !message.trim()) {
    return res.status(400).json({ error: "Missing or invalid message" });
  }

  try {
    const analysis = await analyzeQuery(message.trim());
    console.log(
      `[chat] strategy=${analysis.searchStrategy}, enhanced="${analysis.enhancedQuery}", alts=${analysis.alternateQueries.length}`
    );

    const model = new ChatOpenAI({
      modelName: "gpt-4o-mini",
      temperature: 0.3,
    });

    let content: string;

    if (analysis.searchStrategy === "none") {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const response = await model.invoke([
        new SystemMessage(DIRECT_SYSTEM_PROMPT),
        new HumanMessage(message.trim()),
      ] as any);
      content =
        typeof response.content === "string"
          ? response.content
          : JSON.stringify(response.content);
    } else {
      const hits = await searchHybrid(analysis, 5);
      const context = buildContextBlock(hits);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const response = await model.invoke([
        new SystemMessage(SYSTEM_PROMPT),
        new HumanMessage(
          `Document excerpts:\n---\n${context}\n---\n\nUser question: ${message.trim()}`
        ),
      ] as any);
      content =
        typeof response.content === "string"
          ? response.content
          : JSON.stringify(response.content);
    }

    res.json({ message: content, strategy: analysis.searchStrategy });
  } catch (err) {
    console.error("Chat error:", err);
    res.status(500).json({
      error: err instanceof Error ? err.message : "Chat request failed",
    });
  }
});
