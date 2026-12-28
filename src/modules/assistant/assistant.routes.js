import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { validate } from "../../middlewares/validate.js";
import { assistantChatSchema } from "./assistant.validation.js";
import * as assistantController from "./assistant.controller.js";

const router = Router();

// Protect the Gemini budget from accidental loops while allowing normal conversations.
const chatLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 20,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { success: false, message: "Too many assistant messages. Please wait a moment and try again." },
});

router.get("/status", assistantController.status);
router.post("/chat", chatLimiter, validate(assistantChatSchema), assistantController.chat);

export default router;
