import { z } from "zod";
import { objectIdSchema, paginationQuery } from "../../validators/common.schema.js";

export const createReviewSchema = z
  .object({
    orderId: objectIdSchema,
    rating: z.coerce
      .number({ error: "Rating is required" })
      .int("Rating must be a whole number")
      .min(1, "Rating must be between 1 and 5")
      .max(5, "Rating must be between 1 and 5"),
    comment: z
      .string({ error: "Review comment is required" })
      .trim()
      .min(3, "Please write at least 3 characters")
      .max(1000, "Review comment must be at most 1000 characters"),
  })
  .strict();

export const reviewListQuerySchema = z.object({
  ...paginationQuery,
});
