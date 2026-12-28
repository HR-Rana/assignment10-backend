import { asyncHandler } from "../../lib/async-handler.js";
import { serializeOrder } from "../../utils/serializers.js";
import * as orderService from "./order.service.js";

/** POST /api/orders - start (or resume) checkout for a listing. */
export const createOrder = asyncHandler(async (req, res) => {
  const { order, resumed } = await orderService.createOrderForBuyer(req.user, req.body);
  res.status(resumed ? 200 : 201).json({
    success: true,
    message: resumed ? "Resumed your pending checkout." : "Order created. Continue to secure payment.",
    resumed,
    order: serializeOrder(order),
  });
});

/** GET /api/orders/mine - orders placed by the current user. */
export const getMyOrders = asyncHandler(async (req, res) => {
  const data = await orderService.listBuyerOrders(req.user._id, req.validatedQuery ?? req.query);
  res.json({ success: true, ...data });
});

/** GET /api/seller/orders - paid/pending sales received by the authenticated seller. */
export const getMySales = asyncHandler(async (req, res) => {
  const data = await orderService.listSellerSales(req.user._id, req.validatedQuery ?? req.query);
  res.json({ success: true, ...data });
});

/** GET /api/orders/:id - only the buyer, the seller or an admin may view an order. */
export const getOrderDetail = asyncHandler(async (req, res) => {
  const data = await orderService.getOrderForViewer(req.user, req.params.id);
  res.json({ success: true, ...data });
});

/** POST /api/orders/:id/cancel - buyer can cancel an unpaid order before payment. */
export const cancelOrder = asyncHandler(async (req, res) => {
  const order = await orderService.cancelOrderForBuyer(req.user, req.params.id);
  res.json({ success: true, message: "Order cancelled.", order: serializeOrder(order) });
});

/** POST /api/orders/:id/deliver - buyer confirms receipt after the seller ships. */
export const markDeliveredByBuyer = asyncHandler(async (req, res) => {
  const order = await orderService.confirmDeliveryByBuyer(req.user, req.params.id);
  res.json({ success: true, message: "Order marked as delivered. You can now leave a review.", order: serializeOrder(order) });
});

/** PATCH /api/seller/orders/:id/status - seller moves a paid order to shipped/delivered. */
export const updateOrderStatusBySeller = asyncHandler(async (req, res) => {
  const order = await orderService.updateOrderStatusBySeller(req.user, req.params.id, req.body);
  res.json({
    success: true,
    message: req.body.status === "shipped" ? "Order marked as shipped." : "Order marked as delivered.",
    order: serializeOrder(order),
  });
});
