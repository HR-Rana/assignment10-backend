import { z } from "zod";

export const sellerApplicationSchema = z.object({
  businessName: z
    .string({ error: "Business name is required" })
    .trim()
    .min(2, "Business name must be at least 2 characters")
    .max(100, "Business name is too long"),
  businessDescription: z
    .string({ error: "Business description is required" })
    .trim()
    .min(20, "Please describe your business in at least 20 characters")
    .max(1000, "Business description is too long"),
  nidOrDocument: z.string().trim().optional(),
});
