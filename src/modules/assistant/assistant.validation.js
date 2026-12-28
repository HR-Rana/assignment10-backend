import { z } from "zod";

export const assistantChatSchema = z
  .object({
    message: z
      .string({ error: "Message is required" })
      .trim()
      .min(2, "Please write at least 2 characters")
      .max(700, "Message must be at most 700 characters"),
    history: z
      .array(
        z
          .object({
            role: z.enum(["user", "assistant"]),
            content: z.string().trim().min(1).max(2000),
          })
          .strict(),
      )
      .max(12, "Conversation history is too long")
      .optional()
      .default([]),
  })
  .strict();
