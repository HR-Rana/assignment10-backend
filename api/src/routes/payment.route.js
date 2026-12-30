import { Router } from "express";
import { requireAuth } from "../auth.js";
import { validate } from "../utils.js";
import { checkoutSchema } from "../schemas.js";
import * as paymentController from "../controllers/payment.controller.js";

const router = Router();

/* --------------------------- Authenticated checkout -------------------------- */
router.post("/checkout", requireAuth, validate(checkoutSchema), paymentController.initiateCheckout);
router.get("/mock/:transactionId", requireAuth, paymentController.getMockSession);
router.post("/mock/:transactionId/confirm", requireAuth, paymentController.confirmMockPayment);
router.post("/mock/:transactionId/cancel", requireAuth, paymentController.cancelMockPayment);

/* ------------------------- SSLCommerz callbacks (POST) ------------------------ */
router.post("/sslcommerz/success", paymentController.handleSslSuccess);
router.post("/sslcommerz/fail", paymentController.handleSslFail);
router.post("/sslcommerz/cancel", paymentController.handleSslCancel);

/** SSLCommerz IPN (server-to-server). Re-verifies with the validator API; never trusts the body alone. */
router.post("/sslcommerz/ipn", paymentController.handleSslIpn);

export default router;
