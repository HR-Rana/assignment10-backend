import { Router } from "express";
import { optionalAuth } from "../auth.js";
import { Listing, Category, Review, ROLES } from "../models.js";
import { asyncHandler, notFound, serializeSellerCard, validate } from "../utils.js";
import { idParamSchema, listingQuerySchema } from "../schemas.js";
import {
  buildListingFilter,
  paginatedListingResponse,
  queryListings,
} from "../services/listings.js";

const router = Router();

/** GET /api/listings - public, backend-powered search/filter/sort/pagination. */
router.get(
  "/",
  validate(listingQuerySchema, "query"),
  asyncHandler(async (req, res) => {
    const query = req.validatedQuery ?? req.query;
    const filter = await buildListingFilter(query, { publicView: true });
    const data = await paginatedListingResponse({ query, filter, mode: "public", defaultLimit: 12 });
    res.json({ success: true, ...data });
  }),
);

/** GET /api/listings/meta - filter options for the browse page. */
router.get(
  "/meta",
  asyncHandler(async (_req, res) => {
    const [categories, locations, priceStats] = await Promise.all([
      Category.find({ isActive: true }).sort({ name: 1 }).select("name slug").lean(),
      Listing.distinct("location", { status: "approved", isDeleted: false }),
      Listing.aggregate([
        { $match: { status: "approved", isDeleted: false } },
        { $group: { _id: null, min: { $min: "$price" }, max: { $max: "$price" } } },
      ]),
    ]);

    res.json({
      success: true,
      categories: categories.map((category) => ({ id: String(category._id), name: category.name, slug: category.slug })),
      locations: locations.filter(Boolean).sort((a, b) => a.localeCompare(b)),
      priceRange: { min: priceStats[0]?.min ?? 0, max: priceStats[0]?.max ?? 0 },
    });
  }),
);

function shapeListingDetail(listing, extras = {}) {
  const category = listing.categoryId && listing.categoryId._id ? listing.categoryId : null;
  const seller = listing.sellerId && listing.sellerId._id ? listing.sellerId : null;
  return {
    id: String(listing._id),
    title: listing.title,
    description: listing.description,
    images: listing.images || [],
    price: listing.price,
    condition: listing.condition,
    location: listing.location,
    status: listing.status,
    isFeatured: listing.isFeatured,
    views: listing.views,
    rejectionReason: listing.rejectionReason || "",
    createdAt: listing.createdAt,
    updatedAt: listing.updatedAt,
    category: category ? { id: String(category._id), name: category.name, slug: category.slug } : null,
    seller: serializeSellerCard(seller),
    ...extras,
  };
}

/** GET /api/listings/:id - public detail with view counter, trust signals and related items. */
router.get(
  "/:id",
  optionalAuth,
  validate(idParamSchema, "params"),
  asyncHandler(async (req, res) => {
    const listing = await Listing.findById(req.params.id)
      .populate("categoryId", "name slug")
      .populate("sellerId", "name profileImage businessName businessDescription ratingAverage ratingCount createdAt role sellerStatus");

    if (!listing || listing.isDeleted) throw notFound("Listing not found.");

    const sellerId = listing.sellerId?._id;
    const isOwner = Boolean(req.user && sellerId && String(req.user._id) === String(sellerId));
    const isAdmin = req.user?.role === ROLES.ADMIN;
    const isPubliclyVisible = listing.status === "approved" || listing.status === "sold";

    if (!isPubliclyVisible && !isOwner && !isAdmin) {
      throw notFound("Listing not found or not yet approved.");
    }

    // Count a view only for marketplace-visible listings when a non-owner opens them.
    let views = listing.views;
    if (listing.status === "approved" && !isOwner) {
      await Listing.collection.updateOne({ _id: listing._id }, { $inc: { views: 1 } });
      views += 1;
    }

    const isWishlisted = Boolean(req.user?.wishlist?.some((id) => String(id) === String(listing._id)));

    const [sellerReviewsRaw, related] = await Promise.all([
      sellerId
        ? Review.find({ sellerId })
            .sort({ createdAt: -1 })
            .limit(4)
            .populate("reviewerId", "name profileImage")
            .populate("listingId", "title")
            .lean()
        : [],
      listing.categoryId?._id
        ? queryListings({
            filter: {
              _id: { $ne: listing._id },
              categoryId: listing.categoryId._id,
              status: "approved",
              isDeleted: false,
            },
            sort: "popular",
            page: 1,
            limit: 4,
            mode: "public",
          })
        : { items: [] },
    ]);

    const sellerReviews = sellerReviewsRaw.map((review) => ({
      id: String(review._id),
      rating: review.rating,
      comment: review.comment,
      createdAt: review.createdAt,
      reviewer: review.reviewerId
        ? { id: String(review.reviewerId._id), name: review.reviewerId.name, profileImage: review.reviewerId.profileImage || "" }
        : null,
      listingTitle: review.listingId?.title || "",
    }));

    res.json({
      success: true,
      listing: shapeListingDetail(listing, { views }),
      related: related.items || [],
      sellerReviews,
      isWishlisted,
    });
  }),
);

export default router;
