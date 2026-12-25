import { Router } from "express";
import { requireApprovedSeller } from "../../middlewares/auth.js";
import { validate } from "../../middlewares/validate.js";
import { idParamSchema, paginationQuery, optionalTrimmedString, emptyToUndefined } from "../../validators/common.schema.js";
import { createListingSchema, updateListingSchema } from "./listing.validation.js";
import { uploadListingImages } from "../../lib/upload.js";
import { z } from "zod";
import * as sellerListingController from "./seller-listing.controller.js";

const router = Router();

const myListingsQuerySchema = z.object({
  search: optionalTrimmedString(100),
  status: z.preprocess(emptyToUndefined, z.enum(["pending", "approved", "rejected", "sold"]).optional()),
  sort: z.preprocess(emptyToUndefined, z.enum(["newest", "price_asc", "price_desc", "popular"]).default("newest")),
  ...paginationQuery,
});

router.use(...requireApprovedSeller);

router.get("/", validate(myListingsQuerySchema, "query"), sellerListingController.listMyListings);
router.post("/", uploadListingImages, validate(createListingSchema), sellerListingController.createListing);
router.get("/:id", validate(idParamSchema, "params"), sellerListingController.getMyListing);
router.patch(
  "/:id",
  validate(idParamSchema, "params"),
  uploadListingImages,
  validate(updateListingSchema),
  sellerListingController.updateMyListing,
);
router.delete("/:id", validate(idParamSchema, "params"), sellerListingController.deleteMyListing);

export default router;
