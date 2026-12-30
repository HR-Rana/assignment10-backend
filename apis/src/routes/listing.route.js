import { Router } from "express";
import { optionalAuth } from "../auth.js";
import { validate } from "../utils.js";
import { idParamSchema, listingQuerySchema } from "../schemas.js";
import * as listingController from "../controllers/listing.controller.js";

const router = Router();

/** GET /api/listings - public, backend-powered search/filter/sort/pagination. */
router.get("/", validate(listingQuerySchema, "query"), listingController.listListings);

/** GET /api/listings/meta - filter options for the browse page. */
router.get("/meta", listingController.getListingMeta);

/** GET /api/listings/:id - public detail with view counter, trust signals and related items. */
router.get("/:id", optionalAuth, validate(idParamSchema, "params"), listingController.getListingDetail);

export default router;
