/**
 * Query enhancer + classifier: single structured LLM call that refines the user query
 * and classifies the optimal search strategy (keyword, semantic, or hybrid).
 */
import { z } from "zod";
import { ChatOpenAI } from "@langchain/openai";
import { HumanMessage } from "@langchain/core/messages";

export const QueryAnalysisSchema = z.object({
  enhancedQuery: z
    .string()
    .describe("A refined, clearer version of the user query optimised for retrieval"),
  alternateQueries: z
    .array(z.string())
    .max(3)
    .describe("2-3 rephrased versions of the query to broaden recall"),
  searchStrategy: z
    .enum(["none", "keyword", "semantic", "hybrid"])
    .describe(
      "none: query is a greeting, small talk, or does not need document retrieval (e.g. 'hi', 'thanks', 'what can you do?'). " +
      "keyword: query contains exact names, IDs, or specific terms best matched literally. " +
      "semantic: query is conceptual or asks about meaning/relationships. " +
      "hybrid: query mixes specific terms with conceptual questions."
    ),
});

export type QueryAnalysis = z.infer<typeof QueryAnalysisSchema>;

function getQueryModel() {
  const model = new ChatOpenAI({
    modelName: "gpt-4o-mini",
    temperature: 0,
  });
  return model.withStructuredOutput(QueryAnalysisSchema);
}

export async function analyzeQuery(userMessage: string): Promise<QueryAnalysis> {
  const model = getQueryModel();
  const message = new HumanMessage(`
Analyze the following user query for a document search system. Return:
1. An enhanced version of the query (clearer, expanded with synonyms if helpful)
2. Up to 3 alternate phrasings to improve search recall
3. The best search strategy: "none" if the query is a greeting or small talk that does not need document search, "keyword" if the query has exact names/terms/IDs, "semantic" if it is conceptual, or "hybrid" if it mixes both.

User query:
---
${userMessage}
---
`);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const result = await model.invoke([message] as any);
  return result as QueryAnalysis;
}
