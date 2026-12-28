import { Router } from "express";
import { requireApprovedSeller, requireAuth } from "../auth.js";
import {
  asyncHandler,
  collectListingImages,
  conflict,
  forbidden,
  notFound,
  serializeOrder,
  serializeUser,
  uploadDocument,
  uploadListingImages,
  validate,
} from "../utils.js";
import { Listing, Order } from "../models.js";
import {
  createListingSchema,
  idParamSchema,
  myListingsQuerySchema,
  myOrdersQuerySchema,
  sellerApplicationSchema,
  sellerOrderStatusSchema,
  updateListingSchema,
} from "../schemas.js";
import * as sellerService from "../services/seller.js";
import {
  buildListingFilter,
  createListingForSeller,
  getShapedListingById,
  paginatedListingResponse,
  updateListingForSeller,
} from "../services/listings.js";
import * as orderService from "../services/orders.js";

const router = Router();

/* --------------------------- Seller application --------------------------- */
router.post(
  "/apply",
  requireAuth,
  uploadDocument,
  validate(sellerApplicationSchema),
  asyncHandler(async (req, res) => {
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
  }),
);

router.get(
  "/application",
  requireAuth,
  asyncHandler(async (req, res) => {
    const application = await sellerService.getLatestApplication(req.user._id);
    res.json({
      success: true,
      application: application ? application.toJSON() : null,
      status: req.user.sellerStatus ?? null,
      role: req.user.role,
      businessName: req.user.businessName || "",
      businessDescription: req.user.businessDescription || "",
    });
  }),
);

/* ----------------------------- Seller listings ---------------------------- */
router.get(
  "/listings",
  ...requireApprovedSeller,
  validate(myListingsQuerySchema, "query"),
  asyncHandler(async (req, res) => {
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
  }),
);

router.post(
  "/listings",
  ...requireApprovedSeller,
  uploadListingImages,
  validate(createListingSchema),
  asyncHandler(async (req, res) => {
    const images = collectListingImages(req);
    const listing = await createListingForSeller(req.user, req.body, images);
    const shaped = await getShapedListingById(listing._id, { mode: "seller" });
    res.status(201).json({
      success: true,
      message: "Listing submitted! It will appear on the marketplace once an admin approves it.",
      listing: shaped,
    });
  }),
);

router.get(
  "/listings/:id",
  ...requireApprovedSeller,
  validate(idParamSchema, "params"),
  asyncHandler(async (req, res) => {
    const listing = await Listing.findOne({ _id: req.params.id, sellerId: req.user._id, isDeleted: false });
    if (!listing) throw notFound("Listing not found.");
    const shaped = await getShapedListingById(listing._id, { mode: "seller" });
    res.json({ success: true, listing: shaped });
  }),
);

router.patch(
  "/listings/:id",
  ...requireApprovedSeller,
  validate(idParamSchema, "params"),
  uploadListingImages,
  validate(updateListingSchema),
  asyncHandler(async (req, res) => {
    const listing = await updateListingForSeller({
      seller: req.user,
      listingId: req.params.id,
      body: req.body,
      files: req.files || [],
    });
    const shaped = await getShapedListingById(listing._id, { mode: "seller" });
    res.json({ success: true, message: "Listing updated and sent for admin approval.", listing: shaped });
  }),
);

router.delete(
  "/listings/:id",
  ...requireApprovedSeller,
  validate(idParamSchema, "params"),
  asyncHandler(async (req, res) => {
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
    return res.json({ success: true, message: "Listing deleted permanently.", softDeleted: false });
  }),
);

/* ------------------------------ Seller orders ----------------------------- */
router.get(
  "/orders",
  ...requireApprovedSeller,
  validate(myOrdersQuerySchema, "query"),
  asyncHandler(async (req, res) => {
    const data = await orderService.listSellerSales(req.user._id, req.validatedQuery ?? req.query);
    res.json({ success: true, ...data });
  }),
);

router.patch(
  "/orders/:id/status",
  ...requireApprovedSeller,
  validate(idParamSchema, "params"),
  validate(sellerOrderStatusSchema),
  asyncHandler(async (req, res) => {
    const order = await orderService.updateOrderStatusBySeller(req.user, req.params.id, req.body);
    res.json({
      success: true,
      message: req.body.status === "shipped" ? "Order marked as shipped." : "Order marked as delivered.",
      order: serializeOrder(order),
    });
  }),
);

export default router;
