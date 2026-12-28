import { z } from "zod";
import { isSupportedImageString } from "../../lib/upload.js";

const categoryImage = z
  .string()
  .trim()
  .refine((value) => value === "" || isSupportedImageString(value), "Category image must be a valid image URL or upload")
  .optional();

export const createCategorySchema = z
  .object({
    name: z.string({ error: "Category name is required" }).trim().min(2, "Name must be at least 2 characters").max(60),
    description: z.string().trim().max(500, "Description is too long").optional().default(""),
    image: categoryImage,
    isActive: z.boolean().optional().default(true),
  })
  .strict();

export const updateCategorySchema = z
  .object({
    name: z.string().trim().min(2, "Name must be at least 2 characters").max(60).optional(),
    description: z.string().trim().max(500, "Description is too long").optional(),
    image: categoryImage,
    isActive: z.boolean().optional(),
  })
  .strict();
