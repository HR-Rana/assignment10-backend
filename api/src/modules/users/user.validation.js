import { z } from "zod";
import { isSupportedImageString } from "../../lib/upload.js";
import { phoneRegex } from "../../validators/common.schema.js";

export const updateProfileSchema = z
  .object({
    name: z.string().trim().min(2, "Name must be at least 2 characters").max(80).optional(),
    profileImage: z
      .string()
      .trim()
      .max(4_000_000, "Profile image is too large")
      .refine((value) => value === "" || isSupportedImageString(value), "Profile image must be a valid image")
      .optional(),
    phone: z
      .string()
      .trim()
      .refine((value) => value === "" || phoneRegex.test(value), "Enter a valid phone number")
      .optional(),
    address: z.string().trim().max(300, "Address is too long").optional(),
    businessName: z.string().trim().max(100).optional(),
    businessDescription: z.string().trim().max(1000).optional(),
  })
  .strict();
