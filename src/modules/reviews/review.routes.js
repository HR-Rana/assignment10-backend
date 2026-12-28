import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../../middlewares/auth.js";
import { validate } from "../../middlewares/validate.js";
import { objectIdSchema } from "../../validators/common.schema.js";
import { createReviewSchema, reviewListQuerySchema } from "./review.validation.js";
import * as reviewController from "./review.controller.js";

const router = Router();
const sellerIdParamSchema = z.object({ sellerId: objectIdSchema });

router.get("/testimonials", reviewController.getTestimonials);
router.get("/seller/:sellerId", validate(sellerIdParamSchema, "params"), validate(reviewListQuerySchema, "query"), reviewController.getSellerReviews);
router.get("/mine", requireAuth, validate(reviewListQuerySchema, "query"), reviewController.getMyReviews);
router.post("/", requireAuth, validate(createReviewSchema), reviewController.createReview);

export default router;
