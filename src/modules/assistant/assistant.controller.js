import { env } from "../../config/env.js";
import { asyncHandler } from "../../lib/async-handler.js";
import { chatWithAssistant } from "./assistant.service.js";

/** POST /api/assistant/chat — server-side Gemini conversation grounded in real listings. */
export const chat = asyncHandler(async (req, res) => {
  const { message, history } = req.body;
  const result = await chatWithAssistant({ message, history });
  res.json({ success: true, ...result });
});

/** GET /api/assistant/status — lets the UI show which mode the assistant is in. */
export const status = asyncHandler(async (_req, res) => {
  res.json({
    success: true,
    name: "Bechedaw Assistant",
    aiConfigured: Boolean(env.gemini.apiKey),
    model: env.gemini.apiKey ? env.gemini.model : null,
  });
});
