import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { env } from "../config.js";
import { asyncHandler, validate } from "../utils.js";
import { assistantChatSchema } from "../schemas.js";
import { chatWithAssistant } from "../services/assistant.js";

const router = Router();

// Protect the Gemini budget from accidental loops while allowing normal conversations.
const chatLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 20,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { success: false, message: "Too many assistant messages. Please wait a moment and try again." },
});

/** GET /api/assistant/status - lets the UI show which mode the assistant is in. */
router.get("/status", (_req, res) => {
  res.json({
    success: true,
    name: "Bechedaw Assistant",
    aiConfigured: Boolean(env.gemini.apiKey),
    model: env.gemini.apiKey ? env.gemini.model : null,
  });
});

/** POST /api/assistant/chat - server-side Gemini conversation grounded in real listings. */
router.post(
  "/chat",
  chatLimiter,
  validate(assistantChatSchema),
  asyncHandler(async (req, res) => {
    const { message, history } = req.body;
    const result = await chatWithAssistant({ message, history });
    res.json({ success: true, ...result });
  }),
);

export default router;
