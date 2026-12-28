import { Router } from "express";
import { requireAuth } from "../../middlewares/auth.js";
import { validate } from "../../middlewares/validate.js";
import { idParamSchema } from "../../validators/common.schema.js";
import { updateProfileSchema } from "./user.validation.js";
import * as userController from "./user.controller.js";

const router = Router();

router.use(requireAuth);

router.get("/me", userController.getMe);
router.patch("/me", validate(updateProfileSchema), userController.updateMe);
router.post("/seller-intent", userController.registerSellerIntent);

router.get("/wishlist", userController.getWishlist);
router.post("/wishlist/:id", validate(idParamSchema, "params"), userController.addToWishlist);
router.delete("/wishlist/:id", validate(idParamSchema, "params"), userController.removeFromWishlist);

export default router;
