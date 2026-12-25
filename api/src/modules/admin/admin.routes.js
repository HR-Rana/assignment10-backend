import { Router } from "express";
import { requireAdmin } from "../../middlewares/auth.js";
import { validate } from "../../middlewares/validate.js";
import { idParamSchema } from "../../validators/common.schema.js";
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
} from "./admin.validation.js";
import * as adminUserController from "./admin-user.controller.js";
import * as adminListingController from "./admin-listing.controller.js";
import * as adminOrderController from "./admin-order.controller.js";

const router = Router();

// Every route below is admin-only. Role is loaded fresh from MongoDB by requireAdmin.
router.use(...requireAdmin);

/* ------------------------------ Users ------------------------------ */
router.get("/users", validate(adminUsersQuerySchema, "query"), adminUserController.listUsers);
router.get("/users/:id", validate(idParamSchema, "params"), adminUserController.getUserDetail);
router.patch(
  "/users/:id/ban",
  validate(idParamSchema, "params"),
  validate(setBanSchema),
  adminUserController.setBanStatus,
);
router.patch("/users/:id/promote", validate(idParamSchema, "params"), adminUserController.promoteUser);

/* ------------------------ Sellers & applications ------------------------ */
router.get("/sellers", validate(adminSellersQuerySchema, "query"), adminUserController.listSellers);
router.get("/sellers/:id", validate(idParamSchema, "params"), adminUserController.getSellerDetail);
router.patch(
  "/seller-applications/:id",
  validate(idParamSchema, "params"),
  validate(reviewApplicationSchema),
  adminUserController.reviewSellerApplication,
);

/* ------------------------------ Listings ------------------------------ */
router.get("/listings", validate(adminListingsQuerySchema, "query"), adminListingController.listAdminListings);
router.patch("/listings/:id/approve", validate(idParamSchema, "params"), adminListingController.approveListing);
router.patch(
  "/listings/:id/reject",
  validate(idParamSchema, "params"),
  validate(rejectListingSchema),
  adminListingController.rejectListing,
);
router.patch(
  "/listings/:id/feature",
  validate(idParamSchema, "params"),
  validate(featureListingSchema),
  adminListingController.featureListing,
);
router.delete("/listings/:id", validate(idParamSchema, "params"), adminListingController.removeListing);

/* --------------------------- Orders & payments --------------------------- */
router.get("/orders", validate(adminOrdersQuerySchema, "query"), adminOrderController.listAdminOrders);
router.get("/orders/:id", validate(idParamSchema, "params"), adminOrderController.getAdminOrderDetail);
router.post(
  "/orders/:id/refund",
  validate(idParamSchema, "params"),
  validate(refundOrderSchema),
  adminOrderController.refundOrder,
);
router.get(
  "/transactions",
  validate(adminTransactionsQuerySchema, "query"),
  adminOrderController.listAdminTransactions,
);

/* ------------------------------- Reviews ------------------------------- */
router.get("/reviews", validate(adminReviewsQuerySchema, "query"), adminUserController.listReviews);
router.delete("/reviews/:id", validate(idParamSchema, "params"), adminOrderController.deleteReview);

export default router;
