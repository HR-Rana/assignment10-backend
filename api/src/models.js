import mongoose from "mongoose";
import {
  APPLICATION_STATUS,
  CONDITIONS,
  LISTING_STATUS,
  NOTIFICATION_TYPES,
  ORDER_STATUS,
  PAYMENT_RECORD_STATUS,
  PAYMENT_STATUS,
  ROLES,
  SELLER_STATUS,
  slugify,
} from "./constants.js";

const jsonOptions = (collection) => ({
  timestamps: true,
  collection,
  toJSON: {
    virtuals: true,
    transform(_doc, ret) {
      ret.id = ret._id;
      delete ret._id;
      delete ret.__v;
      return ret;
    },
  },
});

/* --------------------------------- Users --------------------------------- */
// Note: BetterAuth's MongoDB adapter also reads/writes the `users` collection.
const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: [true, "Name is required"], trim: true, minlength: 2, maxlength: 80 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    emailVerified: { type: Boolean, default: false },
    profileImage: { type: String, default: "" },
    phone: { type: String, default: "", trim: true },
    address: { type: String, default: "", trim: true },
    role: { type: String, enum: Object.values(ROLES), default: ROLES.USER, index: true },
    sellerStatus: { type: String, enum: [...Object.values(SELLER_STATUS), null], default: null },
    businessName: { type: String, default: "", trim: true, maxlength: 100 },
    businessDescription: { type: String, default: "", trim: true, maxlength: 1000 },
    isBanned: { type: Boolean, default: false, index: true },
    wishlist: [{ type: mongoose.Schema.Types.ObjectId, ref: "Listing" }],
    ratingAverage: { type: Number, default: 0, min: 0, max: 5 },
    ratingCount: { type: Number, default: 0, min: 0 },
  },
  jsonOptions("users"),
);
userSchema.index({ role: 1, sellerStatus: 1 });

/* ------------------------------- Categories ------------------------------- */
const categorySchema = new mongoose.Schema(
  {
    name: { type: String, required: [true, "Category name is required"], trim: true, unique: true, minlength: 2, maxlength: 60 },
    slug: { type: String, unique: true, lowercase: true, trim: true, index: true },
    description: { type: String, default: "", trim: true, maxlength: 500 },
    image: { type: String, default: "" },
    isActive: { type: Boolean, default: true, index: true },
  },
  jsonOptions("categories"),
);
categorySchema.pre("validate", function setSlug() {
  if (!this.slug && this.name) this.slug = slugify(this.name);
});

/* -------------------------------- Listings -------------------------------- */
const listingSchema = new mongoose.Schema(
  {
    title: { type: String, required: [true, "Title is required"], trim: true, minlength: 5, maxlength: 120 },
    description: { type: String, required: [true, "Description is required"], trim: true, minlength: 20, maxlength: 3000 },
    images: {
      type: [String],
      required: true,
      validate: {
        validator: (images) => Array.isArray(images) && images.length >= 1 && images.length <= 5,
        message: "A listing needs between 1 and 5 images.",
      },
    },
    price: { type: Number, required: true, min: 1, max: 100000000 },
    categoryId: { type: mongoose.Schema.Types.ObjectId, ref: "Category", required: true, index: true },
    condition: { type: String, enum: CONDITIONS, required: true, index: true },
    location: { type: String, required: true, trim: true, minlength: 2, maxlength: 80, index: true },
    sellerId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    status: { type: String, enum: Object.values(LISTING_STATUS), default: LISTING_STATUS.PENDING, index: true },
    rejectionReason: { type: String, default: "", maxlength: 500 },
    isFeatured: { type: Boolean, default: false, index: true },
    views: { type: Number, default: 0, min: 0 },
    isDeleted: { type: Boolean, default: false, index: true },
  },
  jsonOptions("listings"),
);
listingSchema.index({ status: 1, isDeleted: 1, createdAt: -1 });
listingSchema.index({ status: 1, categoryId: 1, price: 1 });
listingSchema.index({ status: 1, views: -1 });

/* --------------------------------- Orders --------------------------------- */
const statusHistorySchema = new mongoose.Schema(
  {
    status: { type: String, enum: Object.values(ORDER_STATUS), required: true },
    at: { type: Date, default: Date.now },
    by: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    note: { type: String, default: "" },
  },
  { _id: false },
);

const shippingAddressSchema = new mongoose.Schema(
  {
    fullName: { type: String, required: true, trim: true, maxlength: 100 },
    phone: { type: String, required: true, trim: true, maxlength: 30 },
    address: { type: String, required: true, trim: true, maxlength: 300 },
    city: { type: String, required: true, trim: true, maxlength: 80 },
    postcode: { type: String, default: "", trim: true, maxlength: 20 },
  },
  { _id: false },
);

const listingSnapshotSchema = new mongoose.Schema(
  {
    title: { type: String, required: true },
    image: { type: String, default: "" },
    price: { type: Number, required: true },
    condition: { type: String, default: "" },
    location: { type: String, default: "" },
  },
  { _id: false },
);

const orderSchema = new mongoose.Schema(
  {
    buyerId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    sellerId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    listingId: { type: mongoose.Schema.Types.ObjectId, ref: "Listing", required: true, index: true },
    amount: { type: Number, required: true, min: 1 },
    status: { type: String, enum: Object.values(ORDER_STATUS), default: ORDER_STATUS.PENDING, index: true },
    paymentStatus: { type: String, enum: Object.values(PAYMENT_STATUS), default: PAYMENT_STATUS.UNPAID, index: true },
    shippingAddress: { type: shippingAddressSchema, required: true },
    listingSnapshot: { type: listingSnapshotSchema, required: true },
    statusHistory: { type: [statusHistorySchema], default: [] },
    notes: { type: String, default: "", maxlength: 500 },
  },
  jsonOptions("orders"),
);
orderSchema.index({ buyerId: 1, createdAt: -1 });
orderSchema.index({ sellerId: 1, status: 1, createdAt: -1 });
orderSchema.index({ listingId: 1, paymentStatus: 1 });

/* -------------------------------- Payments -------------------------------- */
const paymentSchema = new mongoose.Schema(
  {
    orderId: { type: mongoose.Schema.Types.ObjectId, ref: "Order", required: true, index: true },
    transactionId: { type: String, required: true, unique: true, index: true },
    amount: { type: Number, required: true, min: 1 },
    method: { type: String, default: "sslcommerz", trim: true },
    status: {
      type: String,
      enum: Object.values(PAYMENT_RECORD_STATUS),
      default: PAYMENT_RECORD_STATUS.PENDING,
      index: true,
    },
    gatewayResponse: { type: mongoose.Schema.Types.Mixed, default: {} },
    paidAt: { type: Date, default: null },
    refundedAt: { type: Date, default: null },
  },
  jsonOptions("payments"),
);
paymentSchema.index({ status: 1, createdAt: -1 });

/* --------------------------------- Reviews -------------------------------- */
const reviewSchema = new mongoose.Schema(
  {
    orderId: { type: mongoose.Schema.Types.ObjectId, ref: "Order", required: true, unique: true, index: true },
    reviewerId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    sellerId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    listingId: { type: mongoose.Schema.Types.ObjectId, ref: "Listing", required: true, index: true },
    rating: { type: Number, required: true, min: 1, max: 5 },
    comment: { type: String, required: true, trim: true, minlength: 3, maxlength: 1000 },
  },
  jsonOptions("reviews"),
);
reviewSchema.index({ sellerId: 1, createdAt: -1 });

/* ---------------------------- Seller applications --------------------------- */
const sellerApplicationSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    businessName: { type: String, required: true, trim: true, minlength: 2, maxlength: 100 },
    businessDescription: { type: String, required: true, trim: true, minlength: 20, maxlength: 1000 },
    nidOrDocument: { type: String, required: true },
    status: {
      type: String,
      enum: Object.values(APPLICATION_STATUS),
      default: APPLICATION_STATUS.PENDING,
      index: true,
    },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    reviewedAt: { type: Date, default: null },
    rejectionReason: { type: String, default: "", maxlength: 500 },
  },
  jsonOptions("sellerApplications"),
);
sellerApplicationSchema.index({ userId: 1, createdAt: -1 });

/* ------------------------------ Notifications ------------------------------ */
const notificationSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    type: { type: String, enum: Object.values(NOTIFICATION_TYPES), default: NOTIFICATION_TYPES.SYSTEM },
    title: { type: String, required: true, maxlength: 150 },
    message: { type: String, required: true, maxlength: 600 },
    link: { type: String, default: "" },
    isRead: { type: Boolean, default: false, index: true },
  },
  jsonOptions("notifications"),
);
notificationSchema.index({ userId: 1, createdAt: -1 });

export const User = mongoose.models.User || mongoose.model("User", userSchema);
export const Category = mongoose.models.Category || mongoose.model("Category", categorySchema);
export const Listing = mongoose.models.Listing || mongoose.model("Listing", listingSchema);
export const Order = mongoose.models.Order || mongoose.model("Order", orderSchema);
export const Payment = mongoose.models.Payment || mongoose.model("Payment", paymentSchema);
export const Review = mongoose.models.Review || mongoose.model("Review", reviewSchema);
export const SellerApplication =
  mongoose.models.SellerApplication || mongoose.model("SellerApplication", sellerApplicationSchema);
export const Notification = mongoose.models.Notification || mongoose.model("Notification", notificationSchema);

export {
  APPLICATION_STATUS,
  CONDITIONS,
  LISTING_STATUS,
  NOTIFICATION_TYPES,
  ORDER_STATUS,
  PAYMENT_RECORD_STATUS,
  PAYMENT_STATUS,
  ROLES,
  SELLER_STATUS,
};
