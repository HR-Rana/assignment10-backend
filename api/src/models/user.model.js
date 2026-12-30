import mongoose from "mongoose";
import { ROLES, SELLER_STATUS } from "../constants.js";
import { jsonOptions } from "./model.helper.js";

// Note: BetterAuth's MongoDB adapter also reads/writes the `users` collection.
// Admins, buyers and sellers are all stored here and separated by `role`.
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

export const User = mongoose.models.User || mongoose.model("User", userSchema);
