import mongoose from "mongoose";
import { APPLICATION_STATUS } from "../constants.js";
import { jsonOptions } from "./model.helper.js";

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

export const SellerApplication =
  mongoose.models.SellerApplication || mongoose.model("SellerApplication", sellerApplicationSchema);
