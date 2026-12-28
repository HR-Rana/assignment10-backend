import { Router } from "express";
import { requireAuth } from "../../middlewares/auth.js";
import { validate } from "../../middlewares/validate.js";
import { uploadDocument } from "../../lib/upload.js";
import { sellerApplicationSchema } from "./seller.validation.js";
import * as sellerController from "./seller.controller.js";

const router = Router();

router.post(
  "/apply",
  requireAuth,
  uploadDocument,
  validate(sellerApplicationSchema),
  sellerController.applyForSeller,
);
router.get("/application", requireAuth, sellerController.getMyApplication);

export default router;
