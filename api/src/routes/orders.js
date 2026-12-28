import { Router } from "express";
import { requireAuth } from "../auth.js";
import { asyncHandler, serializeOrder, validate } from "../utils.js";
import { createOrderSchema, idParamSchema, myOrdersQuerySchema } from "../schemas.js";
import * as orders from "../services/orders.js";

const router = Router();
router.use(requireAuth);

/** POST /api/orders - start (or resume) checkout for a listing. */
router.post(
  "/",
  validate(createOrderSchema),
  asyncHandler(async (req, res) => {
    const { order, resumed } = await orders.createOrderForBuyer(req.user, req.body);
    res.status(resumed ? 200 : 201).json({
      success: true,
      message: resumed ? "Resumed your pending checkout." : "Order created. Continue to secure payment.",
      resumed,
      order: serializeOrder(order),
    });
  }),
);

/** GET /api/orders/mine - orders placed by the current user. */
router.get(
  "/mine",
  validate(myOrdersQuerySchema, "query"),
  asyncHandler(async (req, res) => {
    const data = await orders.listBuyerOrders(req.user._id, req.validatedQuery ?? req.query);
    res.json({ success: true, ...data });
  }),
);

/** GET /api/orders/:id - only the buyer, the seller or an admin may view an order. */
router.get(
  "/:id",
  validate(idParamSchema, "params"),
  asyncHandler(async (req, res) => {
    const data = await orders.getOrderForViewer(req.user, req.params.id);
    res.json({ success: true, ...data });
  }),
);

/** POST /api/orders/:id/cancel - buyer can cancel an unpaid order before payment. */
router.post(
  "/:id/cancel",
  validate(idParamSchema, "params"),
  asyncHandler(async (req, res) => {
    const order = await orders.cancelOrderForBuyer(req.user, req.params.id);
    res.json({ success: true, message: "Order cancelled.", order: serializeOrder(order) });
  }),
);

/** POST /api/orders/:id/deliver - buyer confirms receipt after the seller ships. */
router.post(
  "/:id/deliver",
  validate(idParamSchema, "params"),
  asyncHandler(async (req, res) => {
    const order = await orders.confirmDeliveryByBuyer(req.user, req.params.id);
    res.json({ success: true, message: "Order marked as delivered. You can now leave a review.", order: serializeOrder(order) });
  }),
);

export default router;
