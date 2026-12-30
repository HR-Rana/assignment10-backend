import { asyncHandler } from "../utils.js";
import * as adminService from "../services/admin.service.js";

/* ---------------------------------- Users ---------------------------------- */

/** GET /api/admin/users - searchable user accounts with order aggregates. */
export const listUsers = asyncHandler(async (req, res) => {
  const data = await adminService.listUsers(req.validatedQuery ?? req.query);
  res.json({ success: true, ...data });
});

/** GET /api/admin/users/:id - full account detail with orders, listings and applications. */
export const getUserDetail = asyncHandler(async (req, res) => {
  const data = await adminService.getUserDetail(req.params.id);
  res.json({ success: true, ...data });
});

/** PATCH /api/admin/users/:id/ban - ban or unban a user/seller (admins are protected). */
export const setBanStatus = asyncHandler(async (req, res) => {
  const data = await adminService.setBanStatus({
    targetId: req.params.id,
    isBanned: req.body.isBanned,
    actorId: req.user._id,
  });
  res.json({ success: true, ...data });
});

/** PATCH /api/admin/users/:id/promote - promote an existing user straight to approved seller. */
export const promoteUser = asyncHandler(async (req, res) => {
  const data = await adminService.promoteUser({ targetId: req.params.id, actorId: req.user._id });
  res.json({ success: true, ...data });
});

/* ------------------------ Sellers & applications ------------------------ */

/** GET /api/admin/sellers - seller accounts plus rejected applications, with sales aggregates. */
export const listSellers = asyncHandler(async (req, res) => {
  const data = await adminService.listSellers(req.validatedQuery ?? req.query);
  res.json({ success: true, ...data });
});

/** GET /api/admin/sellers/:id - one seller with listings and sales for moderation. */
export const getSellerDetail = asyncHandler(async (req, res) => {
  const data = await adminService.getSellerDetail(req.params.id);
  res.json({ success: true, ...data });
});

/** PATCH /api/admin/seller-applications/:id - approve or reject a pending seller application. */
export const reviewSellerApplication = asyncHandler(async (req, res) => {
  const data = await adminService.reviewSellerApplication({
    applicationId: req.params.id,
    status: req.body.status,
    rejectionReason: req.body.rejectionReason,
    actorId: req.user._id,
  });
  res.json({ success: true, ...data });
});

/* ------------------------------ Listings ------------------------------ */

/** GET /api/admin/listings - search, filter, sort and paginate every listing. */
export const listAdminListings = asyncHandler(async (req, res) => {
  const data = await adminService.listAdminListings(req.validatedQuery ?? req.query);
  res.json({ success: true, ...data });
});

/** PATCH /api/admin/listings/:id/approve - publish a pending listing. */
export const approveListing = asyncHandler(async (req, res) => {
  const data = await adminService.approveListing(req.params.id);
  res.json({ success: true, ...data });
});

/** PATCH /api/admin/listings/:id/reject - reject a listing with a reason. */
export const rejectListing = asyncHandler(async (req, res) => {
  const data = await adminService.rejectListing({ listingId: req.params.id, reason: req.body.reason });
  res.json({ success: true, ...data });
});

/** PATCH /api/admin/listings/:id/feature - feature or unfeature an approved listing. */
export const featureListing = asyncHandler(async (req, res) => {
  const data = await adminService.featureListing({
    listingId: req.params.id,
    isFeatured: req.body.isFeatured,
  });
  res.json({ success: true, ...data });
});

/** DELETE /api/admin/listings/:id - soft-remove inappropriate content while preserving orders. */
export const removeListing = asyncHandler(async (req, res) => {
  const data = await adminService.removeListing({ listingId: req.params.id, reason: req.body?.reason });
  res.json({ success: true, ...data });
});

/* --------------------------- Orders & payments --------------------------- */

/** GET /api/admin/orders - filterable platform order list across buyers and sellers. */
export const listAdminOrders = asyncHandler(async (req, res) => {
  const data = await adminService.listAdminOrders(req.validatedQuery ?? req.query);
  res.json({ success: true, ...data });
});

/** GET /api/admin/orders/:id - full order detail with buyer, seller, listing, payments and timeline. */
export const getAdminOrderDetail = asyncHandler(async (req, res) => {
  const data = await adminService.getAdminOrderDetail(req.params.id);
  res.json({ success: true, ...data });
});

/** POST /api/admin/orders/:id/refund - refund a paid order and notify both parties. */
export const refundOrder = asyncHandler(async (req, res) => {
  const data = await adminService.refundOrder({
    orderId: req.params.id,
    reason: req.body?.reason,
    actorId: req.user._id,
  });
  res.json({ success: true, ...data });
});

/** GET /api/admin/transactions - payment records across all gateways for reconciliation. */
export const listAdminTransactions = asyncHandler(async (req, res) => {
  const data = await adminService.listAdminTransactions(req.validatedQuery ?? req.query);
  res.json({ success: true, ...data });
});

/* ------------------------------- Reviews ------------------------------- */

/** GET /api/admin/reviews - moderation list of every review on the platform. */
export const listReviews = asyncHandler(async (req, res) => {
  const data = await adminService.listReviews(req.validatedQuery ?? req.query);
  res.json({ success: true, ...data });
});

/** DELETE /api/admin/reviews/:id - remove an abusive review and recompute seller rating. */
export const deleteReview = asyncHandler(async (req, res) => {
  const data = await adminService.deleteReview(req.params.id);
  res.json({ success: true, ...data });
});
