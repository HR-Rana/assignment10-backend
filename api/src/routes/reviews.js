import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../auth.js";
import { Review } from "../models.js";
import { asyncHandler, getPagination, validate } from "../utils.js";
import { createReviewSchema, objectIdSchema, reviewListQuerySchema } from "../schemas.js";
import { createReviewForOrder, shapeReview } from "../services/reviews.js";

const router = Router();
const sellerIdParamSchema = z.object({ sellerId: objectIdSchema });

/** POST /api/reviews - only the buyer of a delivered, paid order; one review per order. */
router.post(
  "/",
  requireAuth,
  validate(createReviewSchema),
  asyncHandler(async (req, res) => {
    const populated = await createReviewForOrder(req.user, req.body);
    res.status(201).json({ success: true, message: "Thank you! Your review has been published.", review: shapeReview(populated) });
  }),
);

/** GET /api/reviews/mine - reviews written by the logged-in buyer. */
router.get(
  "/mine",
  requireAuth,
  validate(reviewListQuerySchema, "query"),
  asyncHandler(async (req, res) => {
    const query = req.validatedQuery ?? req.query;
    const { page, limit, skip, buildMeta } = getPagination(query, { limit: 8, maxLimit: 50 });
    const filter = { reviewerId: req.user._id };

    const [reviews, total] = await Promise.all([
      Review.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .populate("reviewerId", "name profileImage")
        .populate("sellerId", "name businessName")
        .populate("listingId", "title images price")
        .lean(),
      Review.countDocuments(filter),
    ]);

    res.json({ success: true, items: reviews.map(shapeReview), pagination: buildMeta(total) });
  }),
);

/** GET /api/reviews/seller/:sellerId - public seller reviews. */
router.get(
  "/seller/:sellerId",
  validate(sellerIdParamSchema, "params"),
  validate(reviewListQuerySchema, "query"),
  asyncHandler(async (req, res) => {
    const query = req.validatedQuery ?? req.query;
    const { page, limit, skip, buildMeta } = getPagination(query, { limit: 6, maxLimit: 30 });
    const filter = { sellerId: req.params.sellerId };

    const [reviews, total] = await Promise.all([
      Review.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .populate("reviewerId", "name profileImage")
        .populate("sellerId", "name businessName")
        .populate("listingId", "title images price")
        .lean(),
      Review.countDocuments(filter),
    ]);

    res.json({ success: true, items: reviews.map(shapeReview), pagination: buildMeta(total) });
  }),
);

/** GET /api/reviews/testimonials - high-rated reviews for the homepage. */
router.get(
  "/testimonials",
  asyncHandler(async (req, res) => {
    const limit = Math.min(12, Math.max(1, Number.parseInt(req.query.limit, 10) || 6));
    const reviews = await Review.find({ rating: { $gte: 4 } })
      .sort({ rating: -1, createdAt: -1 })
      .limit(limit)
      .populate("reviewerId", "name profileImage address")
      .populate("sellerId", "name businessName")
      .populate("listingId", "title images price")
      .lean();

    res.json({
      success: true,
      items: reviews.map((review) => ({
        ...shapeReview(review),
        reviewerLocation: review.reviewerId?.address || "",
      })),
    });
  }),
);

export default router;
