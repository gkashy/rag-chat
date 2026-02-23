import { z } from "zod";
import { ChatOpenAI } from "@langchain/openai";
import { HumanMessage } from "@langchain/core/messages";

/** Schema for structured metadata returned by the extractor. */
export const DocumentMetadataSchema = z.object({
  documentTitle: z.string().describe("The title of the document"),
  primaryTopic: z
    .enum(["Frontend", "Backend", "DevOps", "Data"])
    .describe("The primary topic - must be one of: Frontend, Backend, DevOps, Data"),
  requiredAccessLevel: z
    .enum(["public", "internal", "restricted"])
    .describe("Required access level for the document"),
});

export type DocumentMetadata = z.infer<typeof DocumentMetadataSchema>;

function getStructuredModel() {
  const model = new ChatOpenAI({
    modelName: "gpt-4o-mini",
    temperature: 0,
  });
  return model.withStructuredOutput(DocumentMetadataSchema);
}

/**
 * Extracts document metadata from raw text using a structured LLM call.
 * Returns title, primary topic, and required access level.
 */
export async function extractMetadata(textContent: string): Promise<DocumentMetadata> {
  const structuredModel = getStructuredModel();
  const message = new HumanMessage(`
Analyze the following document content and extract metadata.

Document content:
---
${textContent.slice(0, 8000)}
---

Return the document title, primary topic (exactly one of: Frontend, Backend, DevOps, Data), and required access level (public, internal, or restricted).
`);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const result = await structuredModel.invoke([message] as any);
  return result as DocumentMetadata;
}
