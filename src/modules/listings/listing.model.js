import mongoose from "mongoose";
import { CONDITIONS, LISTING_STATUS } from "../../config/constants.js";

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
    status: {
      type: String,
      enum: Object.values(LISTING_STATUS),
      default: LISTING_STATUS.PENDING,
      index: true,
    },
    rejectionReason: { type: String, default: "", maxlength: 500 },
    isFeatured: { type: Boolean, default: false, index: true },
    views: { type: Number, default: 0, min: 0 },
    isDeleted: { type: Boolean, default: false, index: true },
  },
  {
    timestamps: true,
    collection: "listings",
    toJSON: {
      virtuals: true,
      transform(_doc, ret) {
        ret.id = ret._id;
        delete ret._id;
        delete ret.__v;
        return ret;
      },
    },
  },
);

listingSchema.index({ status: 1, isDeleted: 1, createdAt: -1 });
listingSchema.index({ status: 1, categoryId: 1, price: 1 });
listingSchema.index({ status: 1, views: -1 });

export const Listing = mongoose.models.Listing || mongoose.model("Listing", listingSchema);
