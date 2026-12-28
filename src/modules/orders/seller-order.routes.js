import { Router } from "express";
import { requireApprovedSeller } from "../../middlewares/auth.js";
import { validate } from "../../middlewares/validate.js";
import { idParamSchema } from "../../validators/common.schema.js";
import { myOrdersQuerySchema, sellerOrderStatusSchema } from "./order.validation.js";
import * as orderController from "./order.controller.js";

const router = Router();

router.use(...requireApprovedSeller);

router.get("/", validate(myOrdersQuerySchema, "query"), orderController.getMySales);
router.patch(
  "/:id/status",
  validate(idParamSchema, "params"),
  validate(sellerOrderStatusSchema),
  orderController.updateOrderStatusBySeller,
);

export default router;
