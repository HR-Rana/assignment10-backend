import { asyncHandler, collectListingImages, serializeOrder, serializeUser } from "../utils.js";
import * as sellerService from "../services/seller.service.js";
import * as listingService from "../services/listing.service.js";
import * as orderService from "../services/order.service.js";

/* --------------------------- Seller application --------------------------- */

/** POST /api/seller/apply - submit or re-submit a seller verification application. */
export const submitApplication = asyncHandler(async (req, res) => {
  const { application, user } = await sellerService.submitSellerApplication({
    user: req.user,
    body: req.body,
    file: req.file,
  });
  res.status(201).json({
    success: true,
    message: "Seller application submitted. You can keep shopping while our team reviews it.",
    application: application.toJSON(),
    user: serializeUser(user, { includeWishlist: true }),
  });
});

/** GET /api/seller/application - latest application and current seller status. */
export const getApplication = asyncHandler(async (req, res) => {
  const application = await sellerService.getLatestApplication(req.user._id);
  res.json({
    success: true,
    application: application ? application.toJSON() : null,
    status: req.user.sellerStatus ?? null,
    role: req.user.role,
    businessName: req.user.businessName || "",
    businessDescription: req.user.businessDescription || "",
  });
});

/* ----------------------------- Seller listings ---------------------------- */

/** GET /api/seller/listings - listings owned by the approved seller. */
export const listListings = asyncHandler(async (req, res) => {
  const data = await listingService.listSellerListings(req.user._id, req.validatedQuery ?? req.query);
  res.json({ success: true, ...data });
});

/** POST /api/seller/listings - create a listing that starts in pending moderation. */
export const createListing = asyncHandler(async (req, res) => {
  const images = collectListingImages(req);
  const listing = await listingService.createListingForSeller(req.user, req.body, images);
  const shaped = await listingService.getShapedListingById(listing._id, { mode: "seller" });
  res.status(201).json({
    success: true,
    message: "Listing submitted! It will appear on the marketplace once an admin approves it.",
    listing: shaped,
  });
});

/** GET /api/seller/listings/:id - one listing owned by the seller. */
export const getListing = asyncHandler(async (req, res) => {
  const listing = await listingService.getSellerListingById(req.user._id, req.params.id);
  res.json({ success: true, listing });
});

/** PATCH /api/seller/listings/:id - edit a listing; it returns to pending moderation. */
export const updateListing = asyncHandler(async (req, res) => {
  const listing = await listingService.updateListingForSeller({
    seller: req.user,
    listingId: req.params.id,
    body: req.body,
    files: req.files || [],
  });
  const shaped = await listingService.getShapedListingById(listing._id, { mode: "seller" });
  res.json({ success: true, message: "Listing updated and sent for admin approval.", listing: shaped });
});

/** DELETE /api/seller/listings/:id - soft-delete when orders exist, otherwise remove. */
export const deleteListing = asyncHandler(async (req, res) => {
  const data = await listingService.deleteListingForSeller(req.user, req.params.id);
  res.json({ success: true, ...data });
});

/* ------------------------------ Seller orders ----------------------------- */

/** GET /api/seller/orders - orders received for the seller's listings. */
export const listOrders = asyncHandler(async (req, res) => {
  const data = await orderService.listSellerSales(req.user._id, req.validatedQuery ?? req.query);
  res.json({ success: true, ...data });
});

/** PATCH /api/seller/orders/:id/status - mark an order as shipped or delivered. */
export const updateOrderStatus = asyncHandler(async (req, res) => {
  const order = await orderService.updateOrderStatusBySeller(req.user, req.params.id, req.body);
  res.json({
    success: true,
    message: req.body.status === "shipped" ? "Order marked as shipped." : "Order marked as delivered.",
    order: serializeOrder(order),
  });
});
