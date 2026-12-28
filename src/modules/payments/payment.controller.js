import { Order } from "../orders/order.model.js";
import { Payment } from "./payment.model.js";
import { Listing } from "../listings/listing.model.js";
import { env } from "../../config/env.js";
import { ApiError, conflict, forbidden, notFound } from "../../lib/api-error.js";
import { asyncHandler } from "../../lib/async-handler.js";
import {
  buildOrderRedirectUrl,
  finalizePaymentSuccess,
  generateTransactionId,
  initSslcommerzSession,
  isMockPaymentAllowed,
  isValidationResponseTrusted,
  markPaymentFailed,
  validateSslcommerzTransaction,
} from "./payment.service.js";

/**
 * POST /api/payments/checkout
 * Body: { orderId }. Amount, seller and listing are loaded from the database.
 */
export const initiatePayment = asyncHandler(async (req, res) => {
  const order = await Order.findById(req.body.orderId);
  if (!order) throw notFound("Order not found.");
  if (String(order.buyerId) !== String(req.user._id)) {
    throw forbidden("You can only pay for your own orders.");
  }
  if (["cancelled", "refunded"].includes(order.status)) {
    throw conflict("Cancelled or refunded orders cannot be paid.");
  }
  if (order.paymentStatus === "paid") {
    throw conflict("This order has already been paid.");
  }

  const listing = await Listing.findById(order.listingId).select("title status isDeleted").lean();
  if (!listing || listing.isDeleted || listing.status !== "approved") {
    throw conflict("This listing is no longer available for purchase.");
  }

  const wantsGateway = env.paymentMode === "sslcommerz";
  if (!wantsGateway && !isMockPaymentAllowed()) {
    throw new ApiError(503, "Online payment is not configured on this server yet.");
  }

  // Supersede older pending attempts so only one checkout can complete per order.
  const oldPending = await Payment.find({ orderId: order._id, status: "pending" }).select("_id");
  if (oldPending.length) {
    await Payment.updateMany(
      { _id: { $in: oldPending.map((item) => item._id) }, status: "pending" },
      { $set: { status: "failed", gatewayResponse: { note: "Superseded by a newer payment attempt" } } },
    );
  }

  const transactionId = generateTransactionId(order._id);
  const payment = await Payment.create({
    orderId: order._id,
    transactionId,
    amount: order.amount,
    method: wantsGateway ? "sslcommerz" : "mock",
    status: "pending",
    gatewayResponse: {},
  });

  if (!wantsGateway) {
    return res.status(201).json({
      success: true,
      mode: "mock",
      message: "Mock payment session created. Complete it on the local mock gateway page.",
      transactionId,
      gatewayUrl: `${env.clientUrl}/checkout/mock/${transactionId}`,
    });
  }

  try {
    const session = await initSslcommerzSession({
      order,
      buyer: req.user,
      payment,
      listingTitle: listing.title,
    });
    payment.gatewayResponse = { sessionkey: session.sessionkey || "", GatewayPageURL: session.GatewayPageURL };
    await payment.save();

    return res.status(201).json({
      success: true,
      mode: "sslcommerz",
      message: "Redirecting to SSLCommerz secure checkout.",
      transactionId,
      gatewayUrl: session.GatewayPageURL,
    });
  } catch (error) {
    await markPaymentFailed(payment._id, {}, error.message || "Could not start SSLCommerz session");
    throw error;
  }
});

/** GET /api/payments/mock/:transactionId — owner-only summary for the local mock gateway page. */
export const getMockPaymentSession = asyncHandler(async (req, res) => {
  if (!isMockPaymentAllowed()) throw notFound("Mock payments are disabled.");
  const payment = await Payment.findOne({ transactionId: req.params.transactionId });
  if (!payment) throw notFound("Payment session not found.");
  const order = await Order.findById(payment.orderId);
  if (!order) throw notFound("Order not found.");
  if (String(order.buyerId) !== String(req.user._id)) throw forbidden("This payment session belongs to another user.");

  res.json({
    success: true,
    session: {
      transactionId: payment.transactionId,
      amount: payment.amount,
      status: payment.status,
      method: payment.method,
      paidAt: payment.paidAt,
      createdAt: payment.createdAt,
      order: {
        id: String(order._id),
        amount: order.amount,
        status: order.status,
        paymentStatus: order.paymentStatus,
        listingSnapshot: order.listingSnapshot,
        shippingAddress: order.shippingAddress,
      },
    },
  });
});

/** POST /api/payments/mock/:transactionId/confirm — localhost-only simulated success. */
export const confirmMockPayment = asyncHandler(async (req, res) => {
  if (!isMockPaymentAllowed()) throw notFound("Mock payments are disabled.");
  const payment = await Payment.findOne({ transactionId: req.params.transactionId });
  if (!payment) throw notFound("Payment session not found.");
  const order = await Order.findById(payment.orderId);
  if (!order) throw notFound("Order not found.");
  if (String(order.buyerId) !== String(req.user._id)) throw forbidden("This payment session belongs to another user.");
  if (order.status === "cancelled" || order.paymentStatus === "paid") {
    if (order.paymentStatus === "paid") {
      return res.json({ success: true, alreadyProcessed: true, orderId: String(order._id) });
    }
    throw conflict("This order can no longer be paid.");
  }
  if (payment.status !== "pending") {
    throw conflict("This mock payment session is no longer active. Start checkout again.");
  }

  const result = await finalizePaymentSuccess({
    paymentId: payment._id,
    gatewayResponse: {
      status: "VALID",
      verified: true,
      mode: "mock",
      tran_id: payment.transactionId,
      amount: payment.amount,
      currency: "BDT",
    },
  });

  res.json({
    success: true,
    message: "Mock payment verified on the server. Your order is confirmed.",
    orderId: String(result.order._id),
    duplicate: Boolean(result.duplicate || result.doubleSale),
  });
});

/** POST /api/payments/mock/:transactionId/cancel — localhost-only simulated failure. */
export const cancelMockPayment = asyncHandler(async (req, res) => {
  if (!isMockPaymentAllowed()) throw notFound("Mock payments are disabled.");
  const payment = await Payment.findOne({ transactionId: req.params.transactionId });
  if (!payment) throw notFound("Payment session not found.");
  const order = await Order.findById(payment.orderId);
  if (!order) throw notFound("Order not found.");
  if (String(order.buyerId) !== String(req.user._id)) throw forbidden("This payment session belongs to another user.");

  if (payment.status === "pending") {
    await markPaymentFailed(payment._id, { mode: "mock" }, "Mock payment cancelled by buyer");
  }
  res.json({ success: true, message: "Mock payment cancelled.", orderId: String(order._id) });
});

async function findPaymentByTranId(tranId) {
  if (!tranId) return null;
  return Payment.findOne({ transactionId: String(tranId) });
}

async function verifyAndComplete(payment, callbackBody) {
  const order = await Order.findById(payment.orderId);
  if (!order) return { ok: false, order: null };

  if (payment.status === "paid") {
    return { ok: true, order, alreadyProcessed: true };
  }

  const validation = await validateSslcommerzTransaction(callbackBody.val_id);
  if (!isValidationResponseTrusted(validation, payment, order)) {
    await markPaymentFailed(
      payment._id,
      { ...callbackBody, validation_status: validation?.status || "invalid" },
      "SSLCommerz server-side verification failed",
    );
    return { ok: false, order };
  }

  const result = await finalizePaymentSuccess({
    paymentId: payment._id,
    gatewayResponse: { ...validation, verified: true, mode: "sslcommerz" },
  });
  return { ok: true, order: result.order || order, duplicate: Boolean(result.duplicate || result.doubleSale) };
}

/** SSLCommerz browser success callback (POST from gateway → verify → redirect to frontend). */
export const sslSuccessCallback = async (req, res) => {
  let payment = null;
  try {
    payment = await findPaymentByTranId(req.body.tran_id);
    if (!payment) return res.redirect(await buildOrderRedirectUrl(null, "failed"));
    const order = await Order.findById(payment.orderId).select("_id buyerId").lean();
    const result = await verifyAndComplete(payment, req.body);
    const outcome = result.ok ? (result.duplicate ? "refund" : "success") : "failed";
    return res.redirect(await buildOrderRedirectUrl(order?._id, outcome));
  } catch (error) {
    console.error("[payment] success callback error:", error);
    const orderId = payment?.orderId;
    return res.redirect(await buildOrderRedirectUrl(orderId, "failed"));
  }
};

/** SSLCommerz browser failure callback. */
export const sslFailCallback = async (req, res) => {
  try {
    const payment = await findPaymentByTranId(req.body.tran_id);
    if (payment) await markPaymentFailed(payment._id, req.body, "Payment failed or was declined by gateway");
    return res.redirect(await buildOrderRedirectUrl(payment?.orderId, "failed"));
  } catch (error) {
    console.error("[payment] fail callback error:", error);
    return res.redirect(await buildOrderRedirectUrl(null, "failed"));
  }
};

/** SSLCommerz browser cancel callback. */
export const sslCancelCallback = async (req, res) => {
  try {
    const payment = await findPaymentByTranId(req.body.tran_id);
    if (payment) await markPaymentFailed(payment._id, req.body, "Payment cancelled by buyer on gateway");
    return res.redirect(await buildOrderRedirectUrl(payment?.orderId, "cancelled"));
  } catch (error) {
    console.error("[payment] cancel callback error:", error);
    return res.redirect(await buildOrderRedirectUrl(null, "cancelled"));
  }
};

/** SSLCommerz IPN (server-to-server). Re-verifies with the validator API; never trusts the body alone. */
export const sslIpnCallback = async (req, res) => {
  try {
    const payment = await findPaymentByTranId(req.body.tran_id);
    if (!payment) return res.status(404).json({ success: false, message: "Unknown transaction." });
    const result = await verifyAndComplete(payment, req.body);
    if (!result.ok) return res.status(400).json({ success: false, message: "Payment verification failed." });
    return res.json({ success: true, message: "IPN processed." });
  } catch (error) {
    console.error("[payment] IPN error:", error);
    return res.status(500).json({ success: false, message: "IPN processing error." });
  }
};
