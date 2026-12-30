import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { env } from "../config.js";
import { validate } from "../utils.js";
import { assistantChatSchema } from "../schemas.js";
import * as assistantController from "../controllers/assistant.controller.js";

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
router.get("/status", assistantController.getAssistantStatus);

/** POST /api/assistant/chat - server-side Gemini conversation grounded in real listings. */
router.post("/chat", chatLimiter, validate(assistantChatSchema), assistantController.chatWithAssistantController);

export default router;
