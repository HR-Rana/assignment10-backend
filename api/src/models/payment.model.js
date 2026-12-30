import mongoose from "mongoose";
import { PAYMENT_RECORD_STATUS } from "../constants.js";
import { jsonOptions } from "./model.helper.js";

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

export const Payment = mongoose.models.Payment || mongoose.model("Payment", paymentSchema);
