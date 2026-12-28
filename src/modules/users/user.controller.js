import { asyncHandler } from "../../lib/async-handler.js";
import { serializeUser } from "../../utils/serializers.js";
import * as userService from "./user.service.js";

export const getMe = asyncHandler(async (req, res) => {
  res.json({ success: true, user: serializeUser(req.user, { includeWishlist: true }) });
});

export const updateMe = asyncHandler(async (req, res) => {
  const user = await userService.updateUserProfile(req.user, req.body);
  res.json({ success: true, message: "Profile updated successfully.", user: serializeUser(user, { includeWishlist: true }) });
});

export const getWishlist = asyncHandler(async (req, res) => {
  const items = await userService.getWishlistListings(req.user);
  res.json({ success: true, count: items.length, items });
});

export const addToWishlist = asyncHandler(async (req, res) => {
  const user = await userService.addListingToWishlist(req.user, req.params.id);
  res.status(201).json({
    success: true,
    message: "Saved to your wishlist.",
    wishlisted: true,
    wishlistCount: user.wishlist.length,
  });
});

export const removeFromWishlist = asyncHandler(async (req, res) => {
  const user = await userService.removeListingFromWishlist(req.user, req.params.id);
  res.json({
    success: true,
    message: "Removed from your wishlist.",
    wishlisted: false,
    wishlistCount: user.wishlist.length,
  });
});

/** POST /api/users/seller-intent - called right after "Register as Sell". */
export const registerSellerIntent = asyncHandler(async (req, res) => {
  const { message, user } = await userService.registerSellerAccount(req.user);
  res.json({
    success: true,
    message,
    user: serializeUser(user, { includeWishlist: true }),
  });
});
