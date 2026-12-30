import { Router } from "express";
import { requireAuth } from "../auth.js";
import { validate } from "../utils.js";
import { createOrderSchema, idParamSchema, myOrdersQuerySchema } from "../schemas.js";
import * as orderController from "../controllers/order.controller.js";

const router = Router();
router.use(requireAuth);

/** POST /api/orders - start (or resume) checkout for a listing. */
router.post("/", validate(createOrderSchema), orderController.createOrder);

/** GET /api/orders/mine - orders placed by the current user. */
router.get("/mine", validate(myOrdersQuerySchema, "query"), orderController.listMyOrders);

/** GET /api/orders/:id - only the buyer, the seller or an admin may view an order. */
router.get("/:id", validate(idParamSchema, "params"), orderController.getOrderDetail);

/** POST /api/orders/:id/cancel - buyer can cancel an unpaid order before payment. */
router.post("/:id/cancel", validate(idParamSchema, "params"), orderController.cancelOrder);

/** POST /api/orders/:id/deliver - buyer confirms receipt after the seller ships. */
router.post("/:id/deliver", validate(idParamSchema, "params"), orderController.deliverOrder);

export default router;
