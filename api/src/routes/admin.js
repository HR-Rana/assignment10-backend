import { Router } from "express";
import { requireAdmin } from "../auth.js";
import { validate } from "../utils.js";
import { idParamSchema } from "../schemas.js";
import {
  adminListingsQuerySchema,
  adminOrdersQuerySchema,
  adminReviewsQuerySchema,
  adminSellersQuerySchema,
  adminTransactionsQuerySchema,
  adminUsersQuerySchema,
  featureListingSchema,
  refundOrderSchema,
  rejectListingSchema,
  reviewApplicationSchema,
  setBanSchema,
} from "../schemas.js";
import * as adminUsers from "../services/adminUsers.js";
import * as adminListings from "../services/adminListings.js";
import * as adminOrders from "../services/adminOrders.js";

const router = Router();

// Every route below is admin-only. Role is loaded fresh from MongoDB by requireAdmin.
router.use(...requireAdmin);

/* ------------------------------ Users ------------------------------ */
router.get("/users", validate(adminUsersQuerySchema, "query"), adminUsers.listUsers);
router.get("/users/:id", validate(idParamSchema, "params"), adminUsers.getUserDetail);
router.patch("/users/:id/ban", validate(idParamSchema, "params"), validate(setBanSchema), adminUsers.setBanStatus);
router.patch("/users/:id/promote", validate(idParamSchema, "params"), adminUsers.promoteUser);

/* ------------------------ Sellers & applications ------------------------ */
router.get("/sellers", validate(adminSellersQuerySchema, "query"), adminUsers.listSellers);
router.get("/sellers/:id", validate(idParamSchema, "params"), adminUsers.getSellerDetail);
router.patch(
  "/seller-applications/:id",
  validate(idParamSchema, "params"),
  validate(reviewApplicationSchema),
  adminUsers.reviewSellerApplication,
);

/* ------------------------------ Listings ------------------------------ */
router.get("/listings", validate(adminListingsQuerySchema, "query"), adminListings.listAdminListings);
router.patch("/listings/:id/approve", validate(idParamSchema, "params"), adminListings.approveListing);
router.patch(
  "/listings/:id/reject",
  validate(idParamSchema, "params"),
  validate(rejectListingSchema),
  adminListings.rejectListing,
);
router.patch(
  "/listings/:id/feature",
  validate(idParamSchema, "params"),
  validate(featureListingSchema),
  adminListings.featureListing,
);
router.delete("/listings/:id", validate(idParamSchema, "params"), adminListings.removeListing);

/* --------------------------- Orders & payments --------------------------- */
router.get("/orders", validate(adminOrdersQuerySchema, "query"), adminOrders.listAdminOrders);
router.get("/orders/:id", validate(idParamSchema, "params"), adminOrders.getAdminOrderDetail);
router.post(
  "/orders/:id/refund",
  validate(idParamSchema, "params"),
  validate(refundOrderSchema),
  adminOrders.refundOrder,
);
router.get("/transactions", validate(adminTransactionsQuerySchema, "query"), adminOrders.listAdminTransactions);

/* ------------------------------- Reviews ------------------------------- */
router.get("/reviews", validate(adminReviewsQuerySchema, "query"), adminUsers.listReviews);
router.delete("/reviews/:id", validate(idParamSchema, "params"), adminOrders.deleteReview);

export default router;
