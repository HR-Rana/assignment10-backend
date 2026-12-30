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
import * as adminController from "../controllers/admin.controller.js";

const router = Router();

// Every route below is admin-only. Role is loaded fresh from MongoDB by requireAdmin.
router.use(...requireAdmin);

/* ------------------------------ Users ------------------------------ */
router.get("/users", validate(adminUsersQuerySchema, "query"), adminController.listUsers);
router.get("/users/:id", validate(idParamSchema, "params"), adminController.getUserDetail);
router.patch(
  "/users/:id/ban",
  validate(idParamSchema, "params"),
  validate(setBanSchema),
  adminController.setBanStatus,
);
router.patch("/users/:id/promote", validate(idParamSchema, "params"), adminController.promoteUser);

/* ------------------------ Sellers & applications ------------------------ */
router.get("/sellers", validate(adminSellersQuerySchema, "query"), adminController.listSellers);
router.get("/sellers/:id", validate(idParamSchema, "params"), adminController.getSellerDetail);
router.patch(
  "/seller-applications/:id",
  validate(idParamSchema, "params"),
  validate(reviewApplicationSchema),
  adminController.reviewSellerApplication,
);

/* ------------------------------ Listings ------------------------------ */
router.get("/listings", validate(adminListingsQuerySchema, "query"), adminController.listAdminListings);
router.patch("/listings/:id/approve", validate(idParamSchema, "params"), adminController.approveListing);
router.patch(
  "/listings/:id/reject",
  validate(idParamSchema, "params"),
  validate(rejectListingSchema),
  adminController.rejectListing,
);
router.patch(
  "/listings/:id/feature",
  validate(idParamSchema, "params"),
  validate(featureListingSchema),
  adminController.featureListing,
);
router.delete("/listings/:id", validate(idParamSchema, "params"), adminController.removeListing);

/* --------------------------- Orders & payments --------------------------- */
router.get("/orders", validate(adminOrdersQuerySchema, "query"), adminController.listAdminOrders);
router.get("/orders/:id", validate(idParamSchema, "params"), adminController.getAdminOrderDetail);
router.post(
  "/orders/:id/refund",
  validate(idParamSchema, "params"),
  validate(refundOrderSchema),
  adminController.refundOrder,
);
router.get(
  "/transactions",
  validate(adminTransactionsQuerySchema, "query"),
  adminController.listAdminTransactions,
);

/* ------------------------------- Reviews ------------------------------- */
router.get("/reviews", validate(adminReviewsQuerySchema, "query"), adminController.listReviews);
router.delete("/reviews/:id", validate(idParamSchema, "params"), adminController.deleteReview);

export default router;
