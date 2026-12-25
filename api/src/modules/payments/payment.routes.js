import { Router } from "express";
import { requireAuth } from "../../middlewares/auth.js";
import { validate } from "../../middlewares/validate.js";
import { checkoutSchema } from "./payment.validation.js";
import * as paymentController from "./payment.controller.js";

const router = Router();

// Authenticated checkout APIs
router.post("/checkout", requireAuth, validate(checkoutSchema), paymentController.initiatePayment);
router.get("/mock/:transactionId", requireAuth, paymentController.getMockPaymentSession);
router.post("/mock/:transactionId/confirm", requireAuth, paymentController.confirmMockPayment);
router.post("/mock/:transactionId/cancel", requireAuth, paymentController.cancelMockPayment);

// SSLCommerz callbacks (browser POST + server-to-server IPN)
router.post("/sslcommerz/success", paymentController.sslSuccessCallback);
router.post("/sslcommerz/fail", paymentController.sslFailCallback);
router.post("/sslcommerz/cancel", paymentController.sslCancelCallback);
router.post("/sslcommerz/ipn", paymentController.sslIpnCallback);

export default router;
