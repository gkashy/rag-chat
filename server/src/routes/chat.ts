/**
 * Chat endpoint. RAG-backed: retrieves relevant document chunks from Qdrant,
 * then uses OpenAI to generate a grounded answer.
 */
import { Router, Request, Response } from "express";
import { ChatOpenAI } from "@langchain/openai";
import { HumanMessage, SystemMessage } from "@langchain/core/messages";
import { searchSimilar } from "../services/vectorStore.js";

export const chatRouter = Router();

const SYSTEM_PROMPT = `You are KnowledgeSync, a helpful assistant that answers questions based on uploaded documents. Use ONLY the provided document excerpts to answer. If the excerpts don't contain enough information to answer, say so honestly. Cite the document title when referencing information.`;

function buildContextBlock(hits: Awaited<ReturnType<typeof searchSimilar>>): string {
  if (hits.length === 0) {
    return "No relevant documents were found.";
  }
  return hits
    .map((hit, i) => {
      const title = hit.payload.document_title ?? "Untitled";
      const page = hit.payload.page != null ? ` (page ${hit.payload.page})` : "";
      const text = hit.payload.text ?? "";
      return `[${i + 1}] "${title}"${page}:\n${text}`;
    })
    .join("\n\n");
}

chatRouter.post("/", async (req: Request, res: Response) => {
  const { message } = req.body;
  if (typeof message !== "string" || !message.trim()) {
    return res.status(400).json({ error: "Missing or invalid message" });
  }

  try {
    const hits = await searchSimilar(message.trim(), 5);
    const context = buildContextBlock(hits);

    const model = new ChatOpenAI({
      modelName: "gpt-4o-mini",
      temperature: 0.3,
    });

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const response = await model.invoke([
      new SystemMessage(SYSTEM_PROMPT),
      new HumanMessage(
        `Document excerpts:\n---\n${context}\n---\n\nUser question: ${message.trim()}`
      ),
    ] as any);

    const content =
      typeof response.content === "string"
        ? response.content
        : JSON.stringify(response.content);

    res.json({ message: content });
  } catch (err) {
    console.error("Chat error:", err);
    res.status(500).json({
      error: err instanceof Error ? err.message : "Chat request failed",
    });
  }
});
