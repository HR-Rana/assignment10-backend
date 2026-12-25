import { User } from "./user.model.js";
import { Listing } from "../listings/listing.model.js";
import { ApiError, conflict, forbidden, notFound } from "../../lib/api-error.js";
import { NOTIFICATION_TYPES, ROLES, SELLER_STATUS } from "../../config/constants.js";
import { notifyAdmins } from "../../lib/notify.js";

/** Update editable profile fields; business details are restricted to approved sellers. */
export async function updateUserProfile(user, updates) {
  const wantsBusinessUpdate = updates.businessName !== undefined || updates.businessDescription !== undefined;
  if (wantsBusinessUpdate && !(user.role === ROLES.SELLER && user.sellerStatus === SELLER_STATUS.APPROVED)) {
    throw forbidden("Only approved sellers can update business details.");
  }

  for (const field of ["name", "profileImage", "phone", "address", "businessName", "businessDescription"]) {
    if (updates[field] !== undefined) user[field] = updates[field];
  }
  await user.save();
  return user;
}

/** Wishlist listings in the order the buyer saved them (only live, approved items). */
export async function getWishlistListings(user) {
  const ids = user.wishlist || [];
  const listings = await Listing.find({
    _id: { $in: ids },
    status: "approved",
    isDeleted: false,
  })
    .populate("categoryId", "name slug")
    .populate("sellerId", "name profileImage businessName ratingAverage ratingCount")
    .lean();

  const byId = new Map(listings.map((item) => [String(item._id), item]));
  return ids
    .map((id) => byId.get(String(id)))
    .filter(Boolean)
    .map((item) => ({ ...item, id: String(item._id) }));
}

export async function addListingToWishlist(user, listingId) {
  const listing = await Listing.findOne({ _id: listingId, status: "approved", isDeleted: false }).select("_id sellerId");
  if (!listing) throw notFound("Listing not found or no longer available.");
  if (String(listing.sellerId) === String(user._id)) {
    throw conflict("You cannot add your own listing to your wishlist.");
  }
  if (!user.wishlist.some((item) => String(item) === String(listing._id))) {
    user.wishlist.push(listing._id);
    await user.save();
  }
  return user;
}

export async function removeListingFromWishlist(user, listingId) {
  user.wishlist = user.wishlist.filter((item) => String(item) !== String(listingId));
  await user.save();
  return user;
}

/**
 * POST /api/users/seller-intent - called right after "Register as Sell".
 * BetterAuth never accepts privileged fields, so the role upgrade happens server-side.
 */
export async function registerSellerAccount(user) {
  if (user.role === ROLES.ADMIN) {
    throw conflict("Admin accounts already have full marketplace access.");
  }
  if (user.role === ROLES.SELLER && user.sellerStatus === SELLER_STATUS.APPROVED) {
    return { message: "Your seller account is already approved.", user };
  }
  if (user.role === ROLES.SELLER && user.sellerStatus === SELLER_STATUS.PENDING) {
    return { message: "Your seller account is pending. Complete your seller application with documents.", user };
  }

  user.role = ROLES.SELLER;
  user.sellerStatus = SELLER_STATUS.PENDING;
  await user.save();

  await notifyAdmins({
    type: NOTIFICATION_TYPES.SELLER_APPLICATION,
    title: "New seller account registered",
    message: `${user.name} (${user.email}) registered as a seller and still needs to submit the verification application.`,
    link: "/dashboard/admin/sellers",
  });

  return {
    message: "Seller account created. Next, submit your Become a Seller application for admin review.",
    user,
  };
}

/** Small helper used by other modules that need a guaranteed existing user. */
export async function findUserOrThrow(id) {
  const user = await User.findById(id);
  if (!user) throw new ApiError(404, "User not found.");
  return user;
}
