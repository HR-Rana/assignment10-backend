import crypto from "node:crypto";
import { Order } from "../orders/order.model.js";
import { Payment } from "./payment.model.js";
import { Listing } from "../listings/listing.model.js";
import { User } from "../users/user.model.js";
import { env } from "../../config/env.js";
import { NOTIFICATION_TYPES, PAYMENT_RECORD_STATUS, ROLES } from "../../config/constants.js";
import { ApiError } from "../../lib/api-error.js";
import { notifyAdmins, notifyUser } from "../../lib/notify.js";

const GATEWAY_BASE = env.sslcommerz.isLive ? "https://securepay.sslcommerz.com" : "https://sandbox.sslcommerz.com";
const SSL_INIT_URL = `${GATEWAY_BASE}/gwprocess/v4/api.php`;
const SSL_VALIDATE_URL = `${GATEWAY_BASE}/validator/api/validationserverAPI.php`;

export function generateTransactionId(orderId) {
  const suffix = crypto.randomBytes(3).toString("hex").toUpperCase();
  return `BCD-${String(orderId).slice(-8).toUpperCase()}-${Date.now().toString(36).toUpperCase()}-${suffix}`;
}

export function isMockPaymentAllowed() {
  return !env.isProd && env.paymentMode === "mock";
}

function clientOrigin() {
  return env.clientUrl;
}

/** Build the frontend URL where the buyer sees the result of the payment. */
export async function buildOrderRedirectUrl(orderId, paymentOutcome) {
  const order = await Order.findById(orderId).lean();
  if (!order) return `${clientOrigin()}/payment/failed?reason=order-not-found`;
  const buyer = await User.findById(order.buyerId).select("role").lean();
  const isSellerBuyer = buyer?.role === ROLES.SELLER;
  const base = isSellerBuyer
    ? `${clientOrigin()}/dashboard/seller/purchases/${order._id}`
    : `${clientOrigin()}/dashboard/user/orders/${order._id}`;
  return `${base}?payment=${encodeURIComponent(paymentOutcome)}`;
}

export function compactGatewayResponse(raw = {}) {
  const pick = [
    "status",
    "tran_id",
    "val_id",
    "amount",
    "currency",
    "bank_tran_id",
    "card_type",
    "card_brand",
    "risk_level",
    "risk_title",
    "store_amount",
    "verified",
    "mode",
  ];
  const out = {};
  for (const key of pick) {
    if (raw[key] !== undefined && raw[key] !== null && typeof raw[key] !== "object") out[key] = raw[key];
  }
  return out;
}

/** Create an SSLCommerz hosted-checkout session. All amounts come from the order in MongoDB. */
export async function initSslcommerzSession({ order, buyer, payment, listingTitle = "Bechedaw marketplace item" }) {
  if (!env.sslcommerz.storeId || !env.sslcommerz.storePassword) {
    throw new ApiError(503, "SSLCommerz is not configured. Add SSLCOMMERZ_STORE_ID and SSLCOMMERZ_STORE_PASSWORD on the server.");
  }

  const payload = new URLSearchParams({
    store_id: env.sslcommerz.storeId,
    store_passwd: env.sslcommerz.storePassword,
    total_amount: Number(order.amount).toFixed(2),
    currency: "BDT",
    tran_id: payment.transactionId,
    success_url: `${env.serverUrl}/api/payments/sslcommerz/success`,
    fail_url: `${env.serverUrl}/api/payments/sslcommerz/fail`,
    cancel_url: `${env.serverUrl}/api/payments/sslcommerz/cancel`,
    ipn_url: `${env.serverUrl}/api/payments/sslcommerz/ipn`,
    cus_name: (buyer.name || "Bechedaw Buyer").slice(0, 50),
    cus_email: buyer.email,
    cus_add1: order.shippingAddress.address.slice(0, 100),
    cus_city: order.shippingAddress.city.slice(0, 50),
    cus_state: order.shippingAddress.city.slice(0, 50),
    cus_postcode: (order.shippingAddress.postcode || "1000").slice(0, 20),
    cus_country: "Bangladesh",
    cus_phone: order.shippingAddress.phone.slice(0, 20),
    shipping_method: "NO",
    num_of_item: "1",
    product_name: listingTitle.slice(0, 200),
    product_category: "Pre-owned goods",
    product_profile: "general",
    value_a: String(order._id),
    value_b: String(order.buyerId),
    value_c: payment.transactionId,
  });

  let response;
  try {
    response = await fetch(SSL_INIT_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: payload.toString(),
      signal: AbortSignal.timeout(20000),
    });
  } catch (error) {
    throw new ApiError(502, `Could not reach SSLCommerz: ${error.message}`);
  }

  const data = await response.json().catch(() => null);
  if (!response.ok || !data || data.status !== "SUCCESS" || !data.GatewayPageURL) {
    throw new ApiError(502, data?.failedreason || data?.reason || "SSLCommerz rejected the payment session.");
  }
  return data;
}

/** Server-side validation of an SSLCommerz transaction using val_id. */
export async function validateSslcommerzTransaction(valId) {
  if (!valId || !env.sslcommerz.storeId || !env.sslcommerz.storePassword) return null;
  const params = new URLSearchParams({
    val_id: String(valId),
    store_id: env.sslcommerz.storeId,
    store_passwd: env.sslcommerz.storePassword,
    format: "json",
  });

  try {
    const response = await fetch(`${SSL_VALIDATE_URL}?${params.toString()}`, {
      signal: AbortSignal.timeout(20000),
    });
    const data = await response.json().catch(() => null);
    if (!response.ok || !data) return null;
    return data;
  } catch (error) {
    console.error("[payment] SSLCommerz validation request failed:", error.message);
    return null;
  }
}

/** Check the validator response against the payment + order already stored in our DB. */
export function isValidationResponseTrusted(validation, payment, order) {
  if (!validation) return false;
  const validStatuses = ["VALID", "VALIDATED"];
  const statusOk = validStatuses.includes(String(validation.status || "").toUpperCase());
  const tranOk = String(validation.tran_id || "") === payment.transactionId;
  const amountOk = Math.abs(Number(validation.amount) - Number(payment.amount)) < 0.01;
  const currencyOk = !validation.currency || String(validation.currency).toUpperCase() === "BDT";
  const orderBindingOk = !validation.value_a || String(validation.value_a) === String(order._id);
  const riskOk = validation.risk_level === undefined || Number(validation.risk_level) <= 1;
  return statusOk && tranOk && amountOk && currencyOk && orderBindingOk && riskOk;
}

/**
 * Idempotently mark an order as paid, create its confirmation timeline entry,
 * mark the listing sold, and notify both parties. Safe to call from redirect and IPN.
 */
export async function finalizePaymentSuccess({ paymentId, gatewayResponse = {} }) {
  const payment = await Payment.findById(paymentId);
  if (!payment) throw new ApiError(404, "Payment record not found.");
  const order = await Order.findById(payment.orderId);
  if (!order) throw new ApiError(404, "Order linked to this payment was not found.");

  if (payment.status === PAYMENT_RECORD_STATUS.PAID) {
    return { order, payment, alreadyProcessed: true };
  }
  if (payment.status !== PAYMENT_RECORD_STATUS.PENDING) {
    throw new ApiError(409, "This payment is no longer awaiting confirmation.");
  }

  // Guard: the order may already have been paid by another successful attempt.
  if (order.paymentStatus === "paid") {
    payment.status = PAYMENT_RECORD_STATUS.REFUNDED;
    payment.refundedAt = new Date();
    payment.gatewayResponse = {
      ...compactGatewayResponse(gatewayResponse),
      duplicate: true,
      note: "Duplicate payment for an already-paid order. Flagged for refund.",
    };
    await payment.save();
    await notifyAdmins({
      type: NOTIFICATION_TYPES.PAYMENT,
      title: "Duplicate payment flagged",
      message: `A duplicate payment (${payment.transactionId}) was received for order #${String(order._id).slice(-6).toUpperCase()} and needs a refund.`,
      link: "/dashboard/admin/transactions",
    });
    return { order, payment, duplicate: true };
  }

  // Guard: another buyer may have already paid for the same listing (double-sale race).
  const competingPaidOrder = await Order.exists({
    listingId: order.listingId,
    _id: { $ne: order._id },
    paymentStatus: "paid",
    status: { $nin: ["cancelled", "refunded"] },
  });
  if (competingPaidOrder) {
    payment.status = PAYMENT_RECORD_STATUS.REFUNDED;
    payment.refundedAt = new Date();
    payment.gatewayResponse = {
      ...compactGatewayResponse(gatewayResponse),
      duplicateSale: true,
      note: "Item was already sold to another buyer. Payment flagged for refund.",
    };
    await payment.save();
    await Order.updateOne(
      { _id: order._id, paymentStatus: { $ne: "paid" } },
      {
        $set: { status: "refunded", paymentStatus: "refunded" },
        $push: { statusHistory: { status: "refunded", at: new Date(), note: "Item already sold — payment auto-flagged for refund" } },
      },
    );
    await notifyUser(order.buyerId, {
      type: NOTIFICATION_TYPES.PAYMENT,
      title: "Payment refunded — item already sold",
      message: `"${order.listingSnapshot.title}" was purchased by another buyer just before your payment. Your payment has been flagged for refund.`,
      link: "/dashboard/user/orders",
    });
    await notifyAdmins({
      type: NOTIFICATION_TYPES.PAYMENT,
      title: "Double-sale payment needs refund",
      message: `Payment ${payment.transactionId} for order #${String(order._id).slice(-6).toUpperCase()} was flagged for refund because the listing was already sold.`,
      link: "/dashboard/admin/transactions",
    });
    return { order, payment, doubleSale: true };
  }

  // Atomic claim: only one concurrent callback can move the payment from pending → paid.
  const claimedPayment = await Payment.findOneAndUpdate(
    { _id: payment._id, status: PAYMENT_RECORD_STATUS.PENDING },
    { $set: { status: PAYMENT_RECORD_STATUS.PAID, paidAt: new Date(), gatewayResponse: compactGatewayResponse(gatewayResponse) } },
    { new: true },
  );
  if (!claimedPayment) {
    const current = await Payment.findById(payment._id);
    return { order, payment: current, alreadyProcessed: true };
  }

  const updatedOrder = await Order.findByIdAndUpdate(
    order._id,
    {
      $set: { paymentStatus: "paid", status: "confirmed" },
      $push: {
        statusHistory: {
          status: "confirmed",
          at: new Date(),
          note: `Payment verified (${claimedPayment.transactionId})`,
        },
      },
    },
    { new: true },
  );

  await Listing.updateOne({ _id: order.listingId, status: "approved" }, { $set: { status: "sold", isFeatured: false } });

  await notifyUser(order.buyerId, {
    type: NOTIFICATION_TYPES.PAYMENT,
    title: "Payment successful",
    message: `Your payment of ৳${Number(order.amount).toLocaleString("en-BD")} for "${order.listingSnapshot.title}" was verified. Order #${String(order._id).slice(-6).toUpperCase()} is confirmed.`,
    link: `/dashboard/user/orders/${order._id}`,
  });
  await notifyUser(order.sellerId, {
    type: NOTIFICATION_TYPES.ORDER,
    title: "New paid order received",
    message: `"${order.listingSnapshot.title}" was purchased for ৳${Number(order.amount).toLocaleString("en-BD")}. Please prepare it for shipment.`,
    link: "/dashboard/seller/sales",
  });

  return { order: updatedOrder, payment: claimedPayment, alreadyProcessed: false };
}

/** Mark a pending payment attempt as failed without cancelling the order. */
export async function markPaymentFailed(paymentId, gatewayResponse = {}, note = "Payment attempt failed") {
  const payment = await Payment.findById(paymentId);
  if (!payment) return null;
  if (payment.status !== PAYMENT_RECORD_STATUS.PENDING) return payment;

  payment.status = PAYMENT_RECORD_STATUS.FAILED;
  payment.gatewayResponse = { ...compactGatewayResponse(gatewayResponse), failedReason: note };
  await payment.save();

  await Order.updateOne(
    { _id: payment.orderId, paymentStatus: "unpaid", status: "pending" },
    { $set: { paymentStatus: "failed" } },
  );
  return payment;
}
