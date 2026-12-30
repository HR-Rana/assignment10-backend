import { Router } from "express";
import { requireApprovedSeller, requireAuth } from "../auth.js";
import { uploadDocument, uploadListingImages, validate } from "../utils.js";
import {
  createListingSchema,
  idParamSchema,
  myListingsQuerySchema,
  myOrdersQuerySchema,
  sellerApplicationSchema,
  sellerOrderStatusSchema,
  updateListingSchema,
} from "../schemas.js";
import * as sellerController from "../controllers/seller.controller.js";

const router = Router();

/* --------------------------- Seller application --------------------------- */
router.post(
  "/apply",
  requireAuth,
  uploadDocument,
  validate(sellerApplicationSchema),
  sellerController.submitApplication,
);

router.get("/application", requireAuth, sellerController.getApplication);

/* ----------------------------- Seller listings ---------------------------- */
router.get(
  "/listings",
  ...requireApprovedSeller,
  validate(myListingsQuerySchema, "query"),
  sellerController.listListings,
);

router.post(
  "/listings",
  ...requireApprovedSeller,
  uploadListingImages,
  validate(createListingSchema),
  sellerController.createListing,
);

router.get(
  "/listings/:id",
  ...requireApprovedSeller,
  validate(idParamSchema, "params"),
  sellerController.getListing,
);

router.patch(
  "/listings/:id",
  ...requireApprovedSeller,
  validate(idParamSchema, "params"),
  uploadListingImages,
  validate(updateListingSchema),
  sellerController.updateListing,
);

router.delete(
  "/listings/:id",
  ...requireApprovedSeller,
  validate(idParamSchema, "params"),
  sellerController.deleteListing,
);

/* ------------------------------ Seller orders ----------------------------- */
router.get(
  "/orders",
  ...requireApprovedSeller,
  validate(myOrdersQuerySchema, "query"),
  sellerController.listOrders,
);

router.patch(
  "/orders/:id/status",
  ...requireApprovedSeller,
  validate(idParamSchema, "params"),
  validate(sellerOrderStatusSchema),
  sellerController.updateOrderStatus,
);

export default router;
