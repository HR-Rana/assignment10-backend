import mongoose from "mongoose";
import { Listing } from "./listing.model.js";
import { Category } from "../categories/category.model.js";
import { Order } from "../orders/order.model.js";
import { NOTIFICATION_TYPES } from "../../config/constants.js";
import { ApiError, conflict, forbidden, notFound } from "../../lib/api-error.js";
import { notifyAdmins } from "../../lib/notify.js";
import { assertSupportedImage, collectListingImages } from "../../lib/upload.js";
import { escapeRegex, getPagination } from "../../lib/pagination.js";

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

/**
 * Build a MongoDB filter from validated query params. All filtering happens in the
 * database — never by loading records and filtering in the frontend.
 */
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
  if (query.category) {
    filter.categoryId = await resolveCategoryId(query.category);
  }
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

/**
 * Paginated listing query using MongoDB aggregation ($match, $sort, $lookup, $facet).
 * mode: "public" (buyers) | "seller" (owner/admin views) | "admin" (moderation)
 */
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
          {
            $lookup: {
              from: "categories",
              localField: "categoryId",
              foreignField: "_id",
              as: "category",
            },
          },
          { $unwind: { path: "$category", preserveNullAndEmptyArrays: true } },
          {
            $lookup: {
              from: "users",
              localField: "sellerId",
              foreignField: "_id",
              as: "seller",
            },
          },
          { $unwind: { path: "$seller", preserveNullAndEmptyArrays: true } },
          {
            $addFields: {
              category: {
                id: "$category._id",
                name: "$category.name",
                slug: "$category.slug",
              },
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
    {
      $project: {
        items: 1,
        total: { $ifNull: [{ $arrayElemAt: ["$total.count", 0] }, 0] },
      },
    },
  ]);

  return { items: result?.items || [], total: result?.total || 0 };
}

export async function paginatedListingResponse({ query, filter, mode = "public", defaultLimit = 12 }) {
  const { page, limit, buildMeta } = getPagination(query, { limit: defaultLimit, maxLimit: 48 });
  const { items, total } = await queryListings({
    filter,
    sort: query.sort || "newest",
    page,
    limit,
    mode,
  });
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

function validateListingImages(images) {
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
  if (String(listing.sellerId) !== String(seller._id)) {
    throw forbidden("You can only edit your own listings.");
  }
  if (listing.status === "sold") {
    throw conflict("Sold listings cannot be edited.");
  }

  const lockedOrder = await Order.exists({
    listingId: listing._id,
    status: { $in: ["confirmed", "shipped", "delivered"] },
  });
  if (lockedOrder) {
    throw conflict("This listing has confirmed orders and can no longer be edited.");
  }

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
