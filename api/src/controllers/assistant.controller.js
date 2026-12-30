import { env } from "../config.js";
import { asyncHandler } from "../utils.js";
import { chatWithAssistant } from "../services/assistant.service.js";

/** GET /api/assistant/status - lets the UI show which mode the assistant is in. */
export function getAssistantStatus(_req, res) {
  res.json({
    success: true,
    name: "Bechedaw Assistant",
    aiConfigured: Boolean(env.gemini.apiKey),
    model: env.gemini.apiKey ? env.gemini.model : null,
  });
}

/** POST /api/assistant/chat - server-side Gemini conversation grounded in real listings. */
export const chatWithAssistantController = asyncHandler(async (req, res) => {
  const { message, history } = req.body;
  const result = await chatWithAssistant({ message, history });
  res.json({ success: true, ...result });
});
