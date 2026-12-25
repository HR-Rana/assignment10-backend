import { Listing } from "./listing.model.js";
import { Order } from "../orders/order.model.js";
import { asyncHandler } from "../../lib/async-handler.js";
import { conflict, forbidden, notFound } from "../../lib/api-error.js";
import { collectListingImages } from "../../lib/upload.js";
import {
  buildListingFilter,
  createListingForSeller,
  getShapedListingById,
  paginatedListingResponse,
  updateListingForSeller,
} from "./listing.service.js";

/** GET /api/seller/listings - only the authenticated seller's own listings. */
export const listMyListings = asyncHandler(async (req, res) => {
  const query = req.validatedQuery ?? req.query;
  const filter = await buildListingFilter(
    {
      search: query.search,
      status: query.status,
      sellerId: String(req.user._id),
      isDeleted: false,
      sort: query.sort || "newest",
    },
    { publicView: false },
  );
  const data = await paginatedListingResponse({ query, filter, mode: "seller", defaultLimit: 10 });
  res.json({ success: true, ...data });
});

export const getMyListing = asyncHandler(async (req, res) => {
  const listing = await Listing.findOne({ _id: req.params.id, sellerId: req.user._id, isDeleted: false });
  if (!listing) throw notFound("Listing not found.");
  const shaped = await getShapedListingById(listing._id, { mode: "seller" });
  res.json({ success: true, listing: shaped });
});

export const createListing = asyncHandler(async (req, res) => {
  const images = collectListingImages(req);
  const listing = await createListingForSeller(req.user, req.body, images);
  const shaped = await getShapedListingById(listing._id, { mode: "seller" });
  res.status(201).json({
    success: true,
    message: "Listing submitted! It will appear on the marketplace once an admin approves it.",
    listing: shaped,
  });
});

export const updateMyListing = asyncHandler(async (req, res) => {
  const listing = await updateListingForSeller({
    seller: req.user,
    listingId: req.params.id,
    body: req.body,
    files: req.files || [],
  });
  const shaped = await getShapedListingById(listing._id, { mode: "seller" });
  res.json({ success: true, message: "Listing updated and sent for admin approval.", listing: shaped });
});

export const deleteMyListing = asyncHandler(async (req, res) => {
  const listing = await Listing.findOne({ _id: req.params.id, isDeleted: false });
  if (!listing) throw notFound("Listing not found.");
  if (String(listing.sellerId) !== String(req.user._id)) {
    throw forbidden("You can only delete your own listings.");
  }

  const orderCount = await Order.countDocuments({ listingId: listing._id });
  if (orderCount > 0) {
    // Soft delete keeps historical orders and receipts intact.
    listing.isDeleted = true;
    listing.isFeatured = false;
    await listing.save();
    return res.json({
      success: true,
      message: "Listing removed from the marketplace. Existing orders and receipts were preserved.",
      softDeleted: true,
    });
  }

  await listing.deleteOne();
  res.json({ success: true, message: "Listing deleted permanently.", softDeleted: false });
});
