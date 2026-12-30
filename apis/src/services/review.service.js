import mongoose from "mongoose";
import { NOTIFICATION_TYPES } from "../constants.js";
import { Review, Order, User } from "../models/index.js";
import { conflict, getPagination, notFound, notifyUser } from "../utils.js";

/** Shape a populated review document for API responses. */
export function shapeReview(review) {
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
    seller: seller ? { id: String(seller._id), name: seller.name, businessName: seller.businessName || "" } : null,
    listing: listing
      ? { id: String(listing._id), title: listing.title, images: listing.images || [], price: listing.price }
      : null,
  };
}

/** Recompute a seller's trust score from reviews using a MongoDB aggregation pipeline. */
export async function recalculateSellerRating(sellerId) {
  const id = new mongoose.Types.ObjectId(String(sellerId));
  const [stats] = await Review.aggregate([
    { $match: { sellerId: id } },
    { $group: { _id: "$sellerId", average: { $avg: "$rating" }, count: { $sum: 1 } } },
    { $project: { _id: 0, average: { $round: ["$average", 1] }, count: 1 } },
  ]);

  await User.updateOne({ _id: id }, { $set: { ratingAverage: stats?.average ?? 0, ratingCount: stats?.count ?? 0 } });
}

/** Create the single review allowed for a delivered, paid order. */
export async function createReviewForOrder(user, { orderId, rating, comment }) {
  const order = await Order.findOne({ _id: orderId, buyerId: user._id });
  if (!order) throw notFound("Order not found.");

  if (order.status !== "delivered") {
    throw conflict("You can only leave a review after the order has been marked as delivered.");
  }
  if (order.paymentStatus !== "paid") throw conflict("Only paid orders can be reviewed.");

  const existing = await Review.findOne({ orderId: order._id }).select("_id");
  if (existing) throw conflict("You have already reviewed this order.");

  let review;
  try {
    review = await Review.create({
      orderId: order._id,
      reviewerId: user._id,
      sellerId: order.sellerId,
      listingId: order.listingId,
      rating,
      comment,
    });
  } catch (error) {
    if (error.code === 11000) throw conflict("You have already reviewed this order.");
    throw error;
  }

  await recalculateSellerRating(order.sellerId);
  await notifyUser(order.sellerId, {
    type: NOTIFICATION_TYPES.REVIEW,
    title: `New ${rating}-star review`,
    message: `${user.name} left a ${rating}-star review for "${order.listingSnapshot.title}".`,
    link: "/dashboard/seller/profile",
  });

  return Review.findById(review._id)
    .populate("reviewerId", "name profileImage")
    .populate("sellerId", "name businessName")
    .populate("listingId", "title images price");
}

/* ------------------------------ Review listings ----------------------------- */

async function paginatedReviews(filter, query, { limit: defaultLimit, maxLimit }) {
  const { page, limit, skip, buildMeta } = getPagination(query, { limit: defaultLimit, maxLimit });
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
  return { items: reviews.map(shapeReview), pagination: buildMeta(total) };
}

/** Paginated reviews written by the logged-in buyer. */
export async function listReviewsForReviewer(reviewerId, query) {
  return paginatedReviews({ reviewerId }, query, { limit: 8, maxLimit: 50 });
}

/** Public paginated reviews for one seller. */
export async function listReviewsForSeller(sellerId, query) {
  return paginatedReviews({ sellerId }, query, { limit: 6, maxLimit: 30 });
}

/** High-rated reviews for the homepage testimonials section. */
export async function listTestimonials(limitParam) {
  const limit = Math.min(12, Math.max(1, Number.parseInt(limitParam, 10) || 6));
  const reviews = await Review.find({ rating: { $gte: 4 } })
    .sort({ rating: -1, createdAt: -1 })
    .limit(limit)
    .populate("reviewerId", "name profileImage address")
    .populate("sellerId", "name businessName")
    .populate("listingId", "title images price")
    .lean();

  return reviews.map((review) => ({
    ...shapeReview(review),
    reviewerLocation: review.reviewerId?.address || "",
  }));
}
