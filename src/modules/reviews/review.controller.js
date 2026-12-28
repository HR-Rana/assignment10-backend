import { Review } from "./review.model.js";
import { asyncHandler } from "../../lib/async-handler.js";
import { getPagination } from "../../lib/pagination.js";
import { createReviewForOrder } from "./review.service.js";

function shapeReview(review) {
  const obj = typeof review.toObject === "function" ? review.toObject({ virtuals: false }) : review;
  const reviewer = obj.reviewerId && obj.reviewerId._id ? obj.reviewerId : null;
  const seller = obj.sellerId && obj.sellerId._id ? obj.sellerId : null;
  const listing = obj.listingId && obj.listingId._id ? obj.listingId : null;
  return {
    id: String(obj._id),
    orderId: String(obj.orderId),
    rating: obj.rating,
    comment: obj.comment,
    createdAt: obj.createdAt,
    updatedAt: obj.updatedAt,
    reviewer: reviewer
      ? { id: String(reviewer._id), name: reviewer.name, profileImage: reviewer.profileImage || "" }
      : null,
    seller: seller
      ? { id: String(seller._id), name: seller.name, businessName: seller.businessName || "" }
      : null,
    listing: listing
      ? {
          id: String(listing._id),
          title: listing.title,
          images: listing.images || [],
          price: listing.price,
        }
      : null,
  };
}

/** POST /api/reviews - only the buyer of a delivered, paid order; one review per order. */
export const createReview = asyncHandler(async (req, res) => {
  const populated = await createReviewForOrder(req.user, req.body);
  res.status(201).json({ success: true, message: "Thank you! Your review has been published.", review: shapeReview(populated) });
});

/** GET /api/reviews/mine - reviews written by the logged-in buyer. */
export const getMyReviews = asyncHandler(async (req, res) => {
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
});

/** GET /api/reviews/seller/:sellerId - public seller reviews. */
export const getSellerReviews = asyncHandler(async (req, res) => {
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
});

/** GET /api/reviews/testimonials - high-rated reviews for the homepage. */
export const getTestimonials = asyncHandler(async (req, res) => {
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
});

export { shapeReview };
