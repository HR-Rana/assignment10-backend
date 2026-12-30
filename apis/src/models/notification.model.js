import mongoose from "mongoose";
import { NOTIFICATION_TYPES } from "../constants.js";
import { jsonOptions } from "./model.helper.js";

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

export const Notification = mongoose.models.Notification || mongoose.model("Notification", notificationSchema);
