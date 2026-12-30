import multer from "multer";
import { NOTIFICATION_TYPES, ROLES } from "./constants.js";
import { Notification, User } from "./models/index.js";

/* ------------------------------- API errors ------------------------------- */
export class ApiError extends Error {
  constructor(statusCode, message, details = undefined) {
    super(message);
    this.name = "ApiError";
    this.statusCode = statusCode;
    this.details = details;
    this.isOperational = true;
    Error.captureStackTrace?.(this, ApiError);
  }
}

export const badRequest = (message = "Bad request", details) => new ApiError(400, message, details);
export const unauthorized = (message = "Authentication required") => new ApiError(401, message);
export const forbidden = (message = "You do not have permission to perform this action") => new ApiError(403, message);
export const notFound = (message = "Resource not found") => new ApiError(404, message);
export const conflict = (message = "Request conflicts with the current state of the resource") => new ApiError(409, message);

/* -------------------------------- Async ---------------------------------- */
/** Wrap an async route handler so thrown errors reach the central error handler. */
export const asyncHandler = (fn) => (req, res, next) => {
  Promise.resolve(fn(req, res, next)).catch(next);
};

/* ------------------------------ Validation ------------------------------- */
function formatIssues(error) {
  return error.issues.map((issue) => ({
    field: issue.path.join(".") || "body",
    message: issue.message,
  }));
}

/**
 * Validate request input with a Zod schema.
 * Query results are stored on `req.validatedQuery` because req.query is read-only in Express 5.
 */
export function validate(schema, source = "body") {
  return (req, _res, next) => {
    const input = source === "query" ? req.query : req[source];
    const result = schema.safeParse(input ?? {});
    if (!result.success) {
      return next(new ApiError(422, "Please fix the validation errors and try again.", formatIssues(result.error)));
    }
    if (source === "query") req.validatedQuery = result.data;
    else req[source] = result.data;
    next();
  };
}

export const getQuery = (req) => req.validatedQuery ?? req.query ?? {};

/* ------------------------------ Pagination ------------------------------- */
export function getPagination(query, defaults = {}) {
  const page = Math.max(1, Number.parseInt(query.page, 10) || 1);
  const limit = Math.min(defaults.maxLimit || 48, Math.max(1, Number.parseInt(query.limit, 10) || defaults.limit || 12));
  const skip = (page - 1) * limit;

  const buildMeta = (total) => {
    const totalPages = Math.max(1, Math.ceil(total / limit));
    return { page, limit, total, totalPages, hasNextPage: page < totalPages, hasPrevPage: page > 1 };
  };

  return { page, limit, skip, buildMeta };
}

export function escapeRegex(value = "") {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/* ----------------------------- Serializers ------------------------------- */
export function serializeUser(user, { includeWishlist = false } = {}) {
  if (!user) return null;
  const obj = typeof user.toObject === "function" ? user.toObject({ virtuals: false }) : user;
  const data = {
    id: String(obj._id),
    name: obj.name || "",
    email: obj.email || "",
    profileImage: obj.profileImage || "",
    phone: obj.phone || "",
    address: obj.address || "",
    role: obj.role || "user",
    sellerStatus: obj.sellerStatus ?? null,
    businessName: obj.businessName || "",
    businessDescription: obj.businessDescription || "",
    isBanned: Boolean(obj.isBanned),
    ratingAverage: Number(obj.ratingAverage || 0),
    ratingCount: Number(obj.ratingCount || 0),
    wishlistCount: Array.isArray(obj.wishlist) ? obj.wishlist.length : 0,
    createdAt: obj.createdAt,
    updatedAt: obj.updatedAt,
  };
  if (includeWishlist) data.wishlist = (obj.wishlist || []).map((id) => String(id));
  return data;
}

export function serializeSellerCard(user) {
  if (!user) return null;
  const obj = typeof user.toObject === "function" ? user.toObject({ virtuals: false }) : user;
  return {
    id: String(obj._id),
    name: obj.name || "",
    profileImage: obj.profileImage || "",
    businessName: obj.businessName || "",
    businessDescription: obj.businessDescription || "",
    role: obj.role,
    sellerStatus: obj.sellerStatus ?? null,
    ratingAverage: Number(obj.ratingAverage || 0),
    ratingCount: Number(obj.ratingCount || 0),
    createdAt: obj.createdAt,
  };
}

export function serializeContact(user) {
  if (!user) return null;
  const obj = typeof user.toObject === "function" ? user.toObject({ virtuals: false }) : user;
  return {
    id: String(obj._id),
    name: obj.name || "",
    email: obj.email || "",
    profileImage: obj.profileImage || "",
    phone: obj.phone || "",
    address: obj.address || "",
    role: obj.role,
    businessName: obj.businessName || "",
    sellerStatus: obj.sellerStatus ?? null,
    ratingAverage: Number(obj.ratingAverage || 0),
    ratingCount: Number(obj.ratingCount || 0),
  };
}

export function serializeOrder(order) {
  if (!order) return null;
  const obj = typeof order.toObject === "function" ? order.toObject({ virtuals: false }) : order;

  const buyer = obj.buyerId && obj.buyerId._id ? serializeContact(obj.buyerId) : null;
  const seller = obj.sellerId && obj.sellerId._id ? serializeContact(obj.sellerId) : null;
  const listingDoc = obj.listingId && obj.listingId._id ? obj.listingId : null;
  const listing = listingDoc
    ? {
        id: String(listingDoc._id),
        title: listingDoc.title,
        images: listingDoc.images || [],
        price: listingDoc.price,
        condition: listingDoc.condition || "",
        location: listingDoc.location || "",
        status: listingDoc.status || "",
        isDeleted: Boolean(listingDoc.isDeleted),
        sellerId: String(listingDoc.sellerId?._id || listingDoc.sellerId || ""),
        categoryId: listingDoc.categoryId?._id ? String(listingDoc.categoryId._id) : String(listingDoc.categoryId || ""),
      }
    : null;

  return {
    id: String(obj._id),
    amount: obj.amount,
    status: obj.status,
    paymentStatus: obj.paymentStatus,
    shippingAddress: obj.shippingAddress,
    listingSnapshot: obj.listingSnapshot,
    statusHistory: (obj.statusHistory || []).map((entry) => ({
      status: entry.status,
      at: entry.at,
      by: entry.by ? String(entry.by._id || entry.by) : null,
      note: entry.note || "",
    })),
    notes: obj.notes || "",
    createdAt: obj.createdAt,
    updatedAt: obj.updatedAt,
    buyerId: buyer?.id || String(obj.buyerId || ""),
    sellerId: seller?.id || String(obj.sellerId || ""),
    listingId: listing?.id || String(obj.listingId || ""),
    buyer,
    seller,
    listing,
  };
}

/* ---------------------------- Notifications ------------------------------ */
export async function notifyUser(userId, { type = NOTIFICATION_TYPES.SYSTEM, title, message, link = "" }) {
  try {
    return await Notification.create({ userId, type, title, message, link });
  } catch (error) {
    console.error("[notify] Failed to notify user:", error.message);
    return null;
  }
}

export async function notifyAdmins({ type = NOTIFICATION_TYPES.SYSTEM, title, message, link = "" }) {
  try {
    const admins = await User.find({ role: ROLES.ADMIN }).select("_id").lean();
    if (!admins.length) return [];
    return await Notification.insertMany(admins.map((admin) => ({ userId: admin._id, type, title, message, link })));
  } catch (error) {
    console.error("[notify] Failed to notify admins:", error.message);
    return [];
  }
}

/* -------------------------------- Uploads -------------------------------- */
const MB = 1024 * 1024;

// Files are stored in memory and saved as base64 data URLs in MongoDB — no S3 needed.
export const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 3 * MB, files: 6, fieldSize: 30 * MB },
});

export const uploadListingImages = upload.array("images", 5);
export const uploadSingleImage = upload.single("image");
export const uploadDocument = upload.single("document");

export function fileToDataUrl(file) {
  if (!file?.buffer) return "";
  return `data:${file.mimetype};base64,${file.buffer.toString("base64")}`;
}

const IMAGE_DATA_URL = /^data:image\/(png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=\s]+$/;
const DOCUMENT_DATA_URL = /^data:(image\/(png|jpe?g|webp)|application\/pdf);base64,[A-Za-z0-9+/=\s]+$/;
const HTTP_URL = /^https?:\/\/[^\s]+$/i;
const PUBLIC_PATH = /^\/images\/[A-Za-z0-9/_\-.]+$/;

export function isSupportedImageString(value) {
  if (typeof value !== "string" || !value.trim()) return false;
  const v = value.trim();
  return HTTP_URL.test(v) || PUBLIC_PATH.test(v) || IMAGE_DATA_URL.test(v);
}

export function isSupportedDocumentString(value) {
  if (typeof value !== "string" || !value.trim()) return false;
  const v = value.trim();
  return HTTP_URL.test(v) || PUBLIC_PATH.test(v) || DOCUMENT_DATA_URL.test(v);
}

/** Accept images from multipart `images` files and/or JSON `images` strings. */
export function collectListingImages(req) {
  const fromFiles = (req.files || []).map(fileToDataUrl).filter(Boolean);
  let fromBody = [];
  if (Array.isArray(req.body?.images)) fromBody = req.body.images;
  else if (typeof req.body?.images === "string") {
    try {
      const parsed = JSON.parse(req.body.images);
      if (Array.isArray(parsed)) fromBody = parsed;
    } catch {
      fromBody = [req.body.images];
    }
  }
  return [...fromBody, ...fromFiles].map((item) => String(item).trim()).filter(Boolean);
}

export function assertSupportedImage(value, label = "Image") {
  if (!isSupportedImageString(value)) {
    throw new ApiError(422, `${label} must be an uploaded image, an http(s) URL, or a local /images path.`);
  }
}
