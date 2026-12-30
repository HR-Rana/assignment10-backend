import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../auth.js";
import { validate } from "../utils.js";
import { createReviewSchema, objectIdSchema, reviewListQuerySchema } from "../schemas.js";
import * as reviewController from "../controllers/review.controller.js";

const router = Router();
const sellerIdParamSchema = z.object({ sellerId: objectIdSchema });

/** POST /api/reviews - only the buyer of a delivered, paid order; one review per order. */
router.post("/", requireAuth, validate(createReviewSchema), reviewController.createReview);

/** GET /api/reviews/mine - reviews written by the logged-in buyer. */
router.get("/mine", requireAuth, validate(reviewListQuerySchema, "query"), reviewController.listMyReviews);

/** GET /api/reviews/seller/:sellerId - public seller reviews. */
router.get(
  "/seller/:sellerId",
  validate(sellerIdParamSchema, "params"),
  validate(reviewListQuerySchema, "query"),
  reviewController.listSellerReviews,
);

/** GET /api/reviews/testimonials - high-rated reviews for the homepage. */
router.get("/testimonials", reviewController.listTestimonials);

export default router;
