import { asyncHandler } from "../utils.js";
import * as paymentService from "../services/payment.service.js";

/* --------------------------- Authenticated checkout -------------------------- */

/** POST /api/payments/checkout - create (or resume) a payment session for an order. */
export const initiateCheckout = asyncHandler(async (req, res) => {
  const data = await paymentService.initiatePayment({ user: req.user, orderId: req.body.orderId });
  res.status(201).json({ success: true, ...data });
});

/** GET /api/payments/mock/:transactionId - mock gateway session for local/demo mode. */
export const getMockSession = asyncHandler(async (req, res) => {
  const session = await paymentService.getMockPaymentSession({
    user: req.user,
    transactionId: req.params.transactionId,
  });
  res.json({ success: true, session });
});

/** POST /api/payments/mock/:transactionId/confirm - complete a mock payment. */
export const confirmMockPayment = asyncHandler(async (req, res) => {
  const data = await paymentService.confirmMockPayment({
    user: req.user,
    transactionId: req.params.transactionId,
  });
  res.json({ success: true, ...data });
});

/** POST /api/payments/mock/:transactionId/cancel - cancel a mock payment. */
export const cancelMockPayment = asyncHandler(async (req, res) => {
  const data = await paymentService.cancelMockPayment({
    user: req.user,
    transactionId: req.params.transactionId,
  });
  res.json({ success: true, ...data });
});

/* ------------------------- SSLCommerz callbacks (POST) ------------------------ */

export async function handleSslSuccess(req, res) {
  let payment = null;
  try {
    payment = await paymentService.findPaymentByTranId(req.body.tran_id);
    if (!payment) return res.redirect(await paymentService.buildOrderRedirectUrl(null, "failed"));
    const result = await paymentService.verifyAndComplete(payment, req.body);
    const outcome = result.ok ? (result.duplicate ? "refund" : "success") : "failed";
    return res.redirect(await paymentService.buildOrderRedirectUrl(payment.orderId, outcome));
  } catch (error) {
    console.error("[payment] success callback error:", error);
    return res.redirect(await paymentService.buildOrderRedirectUrl(payment?.orderId, "failed"));
  }
}

export async function handleSslFail(req, res) {
  try {
    const payment = await paymentService.findPaymentByTranId(req.body.tran_id);
    if (payment) await paymentService.markPaymentFailed(payment._id, req.body, "Payment failed or was declined by gateway");
    return res.redirect(await paymentService.buildOrderRedirectUrl(payment?.orderId, "failed"));
  } catch (error) {
    console.error("[payment] fail callback error:", error);
    return res.redirect(await paymentService.buildOrderRedirectUrl(null, "failed"));
  }
}

export async function handleSslCancel(req, res) {
  try {
    const payment = await paymentService.findPaymentByTranId(req.body.tran_id);
    if (payment) await paymentService.markPaymentFailed(payment._id, req.body, "Payment cancelled by buyer on gateway");
    return res.redirect(await paymentService.buildOrderRedirectUrl(payment?.orderId, "cancelled"));
  } catch (error) {
    console.error("[payment] cancel callback error:", error);
    return res.redirect(await paymentService.buildOrderRedirectUrl(null, "cancelled"));
  }
}

/** SSLCommerz IPN (server-to-server). Re-verifies with the validator API; never trusts the body alone. */
export async function handleSslIpn(req, res) {
  try {
    const payment = await paymentService.findPaymentByTranId(req.body.tran_id);
    if (!payment) return res.status(404).json({ success: false, message: "Unknown transaction." });
    const result = await paymentService.verifyAndComplete(payment, req.body);
    if (!result.ok) return res.status(400).json({ success: false, message: "Payment verification failed." });
    return res.json({ success: true, message: "IPN processed." });
  } catch (error) {
    console.error("[payment] IPN error:", error);
    return res.status(500).json({ success: false, message: "IPN processing error." });
  }
}
