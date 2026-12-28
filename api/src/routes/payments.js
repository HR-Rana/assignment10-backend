import { Router } from "express";
import { requireAuth } from "../auth.js";
import { asyncHandler, validate } from "../utils.js";
import { checkoutSchema } from "../schemas.js";
import * as payments from "../services/payments.js";

const router = Router();

/* --------------------------- Authenticated checkout -------------------------- */
router.post(
  "/checkout",
  requireAuth,
  validate(checkoutSchema),
  asyncHandler(async (req, res) => {
    const data = await payments.initiatePayment({ user: req.user, orderId: req.body.orderId });
    res.status(201).json({ success: true, ...data });
  }),
);

router.get(
  "/mock/:transactionId",
  requireAuth,
  asyncHandler(async (req, res) => {
    const session = await payments.getMockPaymentSession({ user: req.user, transactionId: req.params.transactionId });
    res.json({ success: true, session });
  }),
);

router.post(
  "/mock/:transactionId/confirm",
  requireAuth,
  asyncHandler(async (req, res) => {
    const data = await payments.confirmMockPayment({ user: req.user, transactionId: req.params.transactionId });
    res.json({ success: true, ...data });
  }),
);

router.post(
  "/mock/:transactionId/cancel",
  requireAuth,
  asyncHandler(async (req, res) => {
    const data = await payments.cancelMockPayment({ user: req.user, transactionId: req.params.transactionId });
    res.json({ success: true, ...data });
  }),
);

/* ------------------------- SSLCommerz callbacks (POST) ------------------------ */
router.post("/sslcommerz/success", async (req, res) => {
  let payment = null;
  try {
    payment = await payments.findPaymentByTranId(req.body.tran_id);
    if (!payment) return res.redirect(await payments.buildOrderRedirectUrl(null, "failed"));
    const result = await payments.verifyAndComplete(payment, req.body);
    const outcome = result.ok ? (result.duplicate ? "refund" : "success") : "failed";
    return res.redirect(await payments.buildOrderRedirectUrl(payment.orderId, outcome));
  } catch (error) {
    console.error("[payment] success callback error:", error);
    return res.redirect(await payments.buildOrderRedirectUrl(payment?.orderId, "failed"));
  }
});

router.post("/sslcommerz/fail", async (req, res) => {
  try {
    const payment = await payments.findPaymentByTranId(req.body.tran_id);
    if (payment) await payments.markPaymentFailed(payment._id, req.body, "Payment failed or was declined by gateway");
    return res.redirect(await payments.buildOrderRedirectUrl(payment?.orderId, "failed"));
  } catch (error) {
    console.error("[payment] fail callback error:", error);
    return res.redirect(await payments.buildOrderRedirectUrl(null, "failed"));
  }
});

router.post("/sslcommerz/cancel", async (req, res) => {
  try {
    const payment = await payments.findPaymentByTranId(req.body.tran_id);
    if (payment) await payments.markPaymentFailed(payment._id, req.body, "Payment cancelled by buyer on gateway");
    return res.redirect(await payments.buildOrderRedirectUrl(payment?.orderId, "cancelled"));
  } catch (error) {
    console.error("[payment] cancel callback error:", error);
    return res.redirect(await payments.buildOrderRedirectUrl(null, "cancelled"));
  }
});

/** SSLCommerz IPN (server-to-server). Re-verifies with the validator API; never trusts the body alone. */
router.post("/sslcommerz/ipn", async (req, res) => {
  try {
    const payment = await payments.findPaymentByTranId(req.body.tran_id);
    if (!payment) return res.status(404).json({ success: false, message: "Unknown transaction." });
    const result = await payments.verifyAndComplete(payment, req.body);
    if (!result.ok) return res.status(400).json({ success: false, message: "Payment verification failed." });
    return res.json({ success: true, message: "IPN processed." });
  } catch (error) {
    console.error("[payment] IPN error:", error);
    return res.status(500).json({ success: false, message: "IPN processing error." });
  }
});

export default router;
