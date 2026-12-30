import mongoose from "mongoose";
import { NOTIFICATION_TYPES, ROLES } from "../constants.js";
import { Listing, Category, Order, Review } from "../models/index.js";
import {
  ApiError,
  assertSupportedImage,
  collectListingImages,
  conflict,
  escapeRegex,
  forbidden,
  getPagination,
  notFound,
  notifyAdmins,
  serializeSellerCard,
} from "../utils.js";

const SORT_MAP = {
  newest: { createdAt: -1, _id: -1 },
  price_asc: { price: 1, createdAt: -1 },
  price_desc: { price: -1, createdAt: -1 },
  popular: { views: -1, createdAt: -1 },
};

const IMPOSSIBLE_ID = new mongoose.Types.ObjectId("000000000000000000000000");

export async function resolveCategoryId(value) {
  if (!value) return undefined;
  if (mongoose.isValidObjectId(value)) return new mongoose.Types.ObjectId(value);
  const category = await Category.findOne({ slug: String(value).toLowerCase().trim() }).select("_id").lean();
  return category?._id || IMPOSSIBLE_ID;
}

/** Build a MongoDB filter from validated query params — all filtering happens in the database. */
export async function buildListingFilter(query, { publicView = false } = {}) {
  const filter = {};
  if (publicView) {
    filter.status = "approved";
    filter.isDeleted = false;
  }

  if (query.search) {
    const regex = new RegExp(escapeRegex(query.search.trim()), "i");
    filter.$or = [{ title: regex }, { description: regex }, { location: regex }];
  }
  if (query.category) filter.categoryId = await resolveCategoryId(query.category);
  if (query.condition) filter.condition = query.condition;
  if (query.location) filter.location = new RegExp(`^${escapeRegex(query.location.trim())}$`, "i");
  if (query.minPrice !== undefined || query.maxPrice !== undefined) {
    filter.price = {};
    if (query.minPrice !== undefined) filter.price.$gte = query.minPrice;
    if (query.maxPrice !== undefined) filter.price.$lte = query.maxPrice;
  }
  if (query.featured !== undefined) filter.isFeatured = query.featured;
  if (query.status) filter.status = query.status;
  if (query.sellerId) filter.sellerId = new mongoose.Types.ObjectId(query.sellerId);
  if (query.isDeleted !== undefined) filter.isDeleted = query.isDeleted;
  if (query.excludeId) filter._id = { $ne: new mongoose.Types.ObjectId(query.excludeId) };

  return filter;
}

function sellerProjection(mode) {
  const base = {
    id: "$seller._id",
    name: "$seller.name",
    profileImage: "$seller.profileImage",
    businessName: "$seller.businessName",
    ratingAverage: "$seller.ratingAverage",
    ratingCount: "$seller.ratingCount",
    createdAt: "$seller.createdAt",
  };
  if (mode === "public") return base;
  return {
    ...base,
    email: "$seller.email",
    role: "$seller.role",
    sellerStatus: "$seller.sellerStatus",
    isBanned: "$seller.isBanned",
    phone: "$seller.phone",
    address: "$seller.address",
  };
}

/** Paginated listing query using aggregation. mode: "public" | "seller" | "admin". */
export async function queryListings({ filter, sort = "newest", page = 1, limit = 12, mode = "public" }) {
  const sortSpec = SORT_MAP[sort] || SORT_MAP.newest;

  const [result] = await Listing.aggregate([
    { $match: filter },
    {
      $facet: {
        items: [
          { $sort: sortSpec },
          { $skip: (page - 1) * limit },
          { $limit: limit },
          { $lookup: { from: "categories", localField: "categoryId", foreignField: "_id", as: "category" } },
          { $unwind: { path: "$category", preserveNullAndEmptyArrays: true } },
          { $lookup: { from: "users", localField: "sellerId", foreignField: "_id", as: "seller" } },
          { $unwind: { path: "$seller", preserveNullAndEmptyArrays: true } },
          {
            $addFields: {
              category: { id: "$category._id", name: "$category.name", slug: "$category.slug" },
              seller: sellerProjection(mode),
            },
          },
          {
            $project: {
              _id: 0,
              id: "$_id",
              title: 1,
              description: 1,
              images: 1,
              price: 1,
              condition: 1,
              location: 1,
              status: 1,
              isFeatured: 1,
              views: 1,
              isDeleted: 1,
              rejectionReason: 1,
              createdAt: 1,
              updatedAt: 1,
              category: 1,
              seller: 1,
            },
          },
        ],
        total: [{ $count: "count" }],
      },
    },
    { $project: { items: 1, total: { $ifNull: [{ $arrayElemAt: ["$total.count", 0] }, 0] } } },
  ]);

  return { items: result?.items || [], total: result?.total || 0 };
}

export async function paginatedListingResponse({ query, filter, mode = "public", defaultLimit = 12 }) {
  const { page, limit, buildMeta } = getPagination(query, { limit: defaultLimit, maxLimit: 48 });
  const { items, total } = await queryListings({ filter, sort: query.sort || "newest", page, limit, mode });
  return { items, pagination: buildMeta(total) };
}

export async function getShapedListingById(id, { mode = "seller" } = {}) {
  const { items } = await queryListings({
    filter: { _id: new mongoose.Types.ObjectId(id) },
    sort: "newest",
    page: 1,
    limit: 1,
    mode,
  });
  return items[0] || null;
}

async function validateListingInput(body) {
  if (body.categoryId) {
    const category = await Category.findOne({ _id: body.categoryId, isActive: true }).select("_id").lean();
    if (!category) {
      throw new ApiError(422, "Selected category does not exist or is inactive.", [
        { field: "categoryId", message: "Choose an active category." },
      ]);
    }
  }
}

export function validateListingImages(images) {
  if (!images.length || images.length > 5) {
    throw new ApiError(422, "A listing must have between 1 and 5 images.", [
      { field: "images", message: "Upload between 1 and 5 images." },
    ]);
  }
  images.forEach((image, index) => assertSupportedImage(image, `Image ${index + 1}`));
}

/** Seller create: a new listing always starts pending admin approval. */
export async function createListingForSeller(seller, body, images) {
  await validateListingInput(body);
  validateListingImages(images);

  const listing = await Listing.create({
    title: body.title,
    description: body.description,
    images,
    price: body.price,
    categoryId: body.categoryId,
    condition: body.condition,
    location: body.location,
    sellerId: seller._id,
    status: "pending",
    isFeatured: false,
    views: 0,
  });

  await notifyAdmins({
    type: NOTIFICATION_TYPES.LISTING,
    title: "New listing awaiting approval",
    message: `${seller.name} submitted "${listing.title}" for review.`,
    link: "/dashboard/admin/listings",
  });

  return listing;
}

/** Seller edit: any meaningful edit sends the listing back to moderation. */
export async function updateListingForSeller({ seller, listingId, body, files = [] }) {
  const listing = await Listing.findOne({ _id: listingId, isDeleted: false });
  if (!listing) throw notFound("Listing not found.");
  if (String(listing.sellerId) !== String(seller._id)) throw forbidden("You can only edit your own listings.");
  if (listing.status === "sold") throw conflict("Sold listings cannot be edited.");

  const lockedOrder = await Order.exists({
    listingId: listing._id,
    status: { $in: ["confirmed", "shipped", "delivered"] },
  });
  if (lockedOrder) throw conflict("This listing has confirmed orders and can no longer be edited.");

  const hasImageInput = body.images !== undefined || files.length > 0;
  let images;
  if (hasImageInput) {
    images = collectListingImages({ body, files });
    validateListingImages(images);
  }

  if (body.categoryId) await validateListingInput(body);

  const editable = ["title", "description", "price", "categoryId", "condition", "location"];
  for (const field of editable) {
    if (body[field] !== undefined) listing[field] = body[field];
  }
  if (images !== undefined) listing.images = images;

  listing.status = "pending";
  listing.rejectionReason = "";
  listing.isFeatured = false;
  await listing.save();

  await notifyAdmins({
    type: NOTIFICATION_TYPES.LISTING,
    title: "Listing updated - review needed",
    message: `${seller.name} updated "${listing.title}". It is pending approval again.`,
    link: "/dashboard/admin/listings",
  });

  return listing;
}

/* --------------------------- Public browse helpers --------------------------- */

/** Filter options (categories, locations, price range) for the browse page. */
export async function getListingMeta() {
  const [categories, locations, priceStats] = await Promise.all([
    Category.find({ isActive: true }).sort({ name: 1 }).select("name slug").lean(),
    Listing.distinct("location", { status: "approved", isDeleted: false }),
    Listing.aggregate([
      { $match: { status: "approved", isDeleted: false } },
      { $group: { _id: null, min: { $min: "$price" }, max: { $max: "$price" } } },
    ]),
  ]);

  return {
    categories: categories.map((category) => ({ id: String(category._id), name: category.name, slug: category.slug })),
    locations: locations.filter(Boolean).sort((a, b) => a.localeCompare(b)),
    priceRange: { min: priceStats[0]?.min ?? 0, max: priceStats[0]?.max ?? 0 },
  };
}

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

/** Public listing detail with view counter, seller trust signals and related items. */
export async function getPublicListingDetail(listingId, user) {
  const listing = await Listing.findById(listingId)
    .populate("categoryId", "name slug")
    .populate("sellerId", "name profileImage businessName businessDescription ratingAverage ratingCount createdAt role sellerStatus");

  if (!listing || listing.isDeleted) throw notFound("Listing not found.");

  const sellerId = listing.sellerId?._id;
  const isOwner = Boolean(user && sellerId && String(user._id) === String(sellerId));
  const isAdmin = user?.role === ROLES.ADMIN;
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

  const isWishlisted = Boolean(user?.wishlist?.some((id) => String(id) === String(listing._id)));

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

  return {
    listing: shapeListingDetail(listing, { views }),
    related: related.items || [],
    sellerReviews,
    isWishlisted,
  };
}

/* --------------------------- Seller listing helpers -------------------------- */

/** Paginated listings owned by the logged-in approved seller. */
export async function listSellerListings(sellerId, query) {
  const filter = await buildListingFilter(
    {
      search: query.search,
      status: query.status,
      sellerId: String(sellerId),
      isDeleted: false,
      sort: query.sort || "newest",
    },
    { publicView: false },
  );
  return paginatedListingResponse({ query, filter, mode: "seller", defaultLimit: 10 });
}

/** One listing owned by the seller, shaped for the seller dashboard. */
export async function getSellerListingById(sellerId, listingId) {
  const listing = await Listing.findOne({ _id: listingId, sellerId, isDeleted: false });
  if (!listing) throw notFound("Listing not found.");
  return getShapedListingById(listing._id, { mode: "seller" });
}

/** Delete a seller's own listing; listings with orders are soft-deleted to preserve history. */
export async function deleteListingForSeller(seller, listingId) {
  const listing = await Listing.findOne({ _id: listingId, isDeleted: false });
  if (!listing) throw notFound("Listing not found.");
  if (String(listing.sellerId) !== String(seller._id)) {
    throw forbidden("You can only delete your own listings.");
  }

  const orderCount = await Order.countDocuments({ listingId: listing._id });
  if (orderCount > 0) {
    // Soft delete keeps historical orders and receipts intact.
    listing.isDeleted = true;
    listing.isFeatured = false;
    await listing.save();
    return {
      message: "Listing removed from the marketplace. Existing orders and receipts were preserved.",
      softDeleted: true,
    };
  }

  await listing.deleteOne();
  return { message: "Listing deleted permanently.", softDeleted: false };
}
