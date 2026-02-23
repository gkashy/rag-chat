/**
 * Chat endpoint. Stub implementation; full RAG-backed chat is a candidate task.
 */
import { Router } from "express";

export const chatRouter = Router();

chatRouter.post("/", (_req, res) => {
  res.json({
    message:
      "THIS IS NOT DONE YET! IT IS TO BE COMPLETED BY THE CANDIDATE.",
  });
});
