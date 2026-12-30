import { asyncHandler } from "../utils.js";
import * as reviewService from "../services/review.service.js";

/** POST /api/reviews - only the buyer of a delivered, paid order; one review per order. */
export const createReview = asyncHandler(async (req, res) => {
  const populated = await reviewService.createReviewForOrder(req.user, req.body);
  res.status(201).json({
    success: true,
    message: "Thank you! Your review has been published.",
    review: reviewService.shapeReview(populated),
  });
});

/** GET /api/reviews/mine - reviews written by the logged-in buyer. */
export const listMyReviews = asyncHandler(async (req, res) => {
  const data = await reviewService.listReviewsForReviewer(req.user._id, req.validatedQuery ?? req.query);
  res.json({ success: true, ...data });
});

/** GET /api/reviews/seller/:sellerId - public seller reviews. */
export const listSellerReviews = asyncHandler(async (req, res) => {
  const data = await reviewService.listReviewsForSeller(req.params.sellerId, req.validatedQuery ?? req.query);
  res.json({ success: true, ...data });
});

/** GET /api/reviews/testimonials - high-rated reviews for the homepage. */
export const listTestimonials = asyncHandler(async (req, res) => {
  const items = await reviewService.listTestimonials(req.query.limit);
  res.json({ success: true, items });
});
