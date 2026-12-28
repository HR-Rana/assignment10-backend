import { Router } from "express";
import { requireAuth } from "../auth.js";
import { asyncHandler, serializeUser, validate } from "../utils.js";
import { idParamSchema, updateProfileSchema } from "../schemas.js";
import * as users from "../services/users.js";

const router = Router();
router.use(requireAuth);

router.get("/me", (req, res) => {
  res.json({ success: true, user: serializeUser(req.user, { includeWishlist: true }) });
});

router.patch(
  "/me",
  validate(updateProfileSchema),
  asyncHandler(async (req, res) => {
    const user = await users.updateUserProfile(req.user, req.body);
    res.json({
      success: true,
      message: "Profile updated successfully.",
      user: serializeUser(user, { includeWishlist: true }),
    });
  }),
);

router.post(
  "/seller-intent",
  asyncHandler(async (req, res) => {
    const { message, user } = await users.registerSellerAccount(req.user);
    res.json({ success: true, message, user: serializeUser(user, { includeWishlist: true }) });
  }),
);

router.get(
  "/wishlist",
  asyncHandler(async (req, res) => {
    const items = await users.getWishlistListings(req.user);
    res.json({ success: true, count: items.length, items });
  }),
);

router.post(
  "/wishlist/:id",
  validate(idParamSchema, "params"),
  asyncHandler(async (req, res) => {
    const user = await users.addListingToWishlist(req.user, req.params.id);
    res.status(201).json({
      success: true,
      message: "Saved to your wishlist.",
      wishlisted: true,
      wishlistCount: user.wishlist.length,
    });
  }),
);

router.delete(
  "/wishlist/:id",
  validate(idParamSchema, "params"),
  asyncHandler(async (req, res) => {
    const user = await users.removeListingFromWishlist(req.user, req.params.id);
    res.json({
      success: true,
      message: "Removed from your wishlist.",
      wishlisted: false,
      wishlistCount: user.wishlist.length,
    });
  }),
);

export default router;
