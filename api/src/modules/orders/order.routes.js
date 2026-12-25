import { Router } from "express";
import { requireAuth } from "../../middlewares/auth.js";
import { validate } from "../../middlewares/validate.js";
import { idParamSchema } from "../../validators/common.schema.js";
import { createOrderSchema, myOrdersQuerySchema } from "./order.validation.js";
import * as orderController from "./order.controller.js";

const router = Router();

router.use(requireAuth);

router.post("/", validate(createOrderSchema), orderController.createOrder);
router.get("/mine", validate(myOrdersQuerySchema, "query"), orderController.getMyOrders);
router.get("/:id", validate(idParamSchema, "params"), orderController.getOrderDetail);
router.post("/:id/cancel", validate(idParamSchema, "params"), orderController.cancelOrder);
router.post("/:id/deliver", validate(idParamSchema, "params"), orderController.markDeliveredByBuyer);

export default router;
