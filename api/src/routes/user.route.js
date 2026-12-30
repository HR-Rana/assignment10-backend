import { Router } from "express";
import { requireAuth } from "../auth.js";
import { validate } from "../utils.js";
import { idParamSchema, updateProfileSchema } from "../schemas.js";
import * as userController from "../controllers/user.controller.js";

const router = Router();
router.use(requireAuth);

router.get("/me", userController.getMe);
router.patch("/me", validate(updateProfileSchema), userController.updateMe);
router.post("/seller-intent", userController.registerSellerIntent);
router.get("/wishlist", userController.getWishlist);
router.post("/wishlist/:id", validate(idParamSchema, "params"), userController.addToWishlist);
router.delete("/wishlist/:id", validate(idParamSchema, "params"), userController.removeFromWishlist);

export default router;
