import { Router } from "express";
import { optionalAuth } from "../../middlewares/auth.js";
import { validate } from "../../middlewares/validate.js";
import { idParamSchema } from "../../validators/common.schema.js";
import { listingQuerySchema } from "./listing.validation.js";
import * as listingController from "./listing.controller.js";

const router = Router();

router.get("/", validate(listingQuerySchema, "query"), listingController.listPublicListings);
router.get("/meta", listingController.getListingMeta);
router.get("/:id", optionalAuth, validate(idParamSchema, "params"), listingController.getPublicListing);

export default router;
