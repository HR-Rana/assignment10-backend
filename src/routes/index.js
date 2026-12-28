import { Router } from "express";

import userRoutes from "../modules/users/user.routes.js";
import sellerRoutes from "../modules/seller/seller.routes.js";
import categoryRoutes from "../modules/categories/category.routes.js";
import adminCategoryRoutes from "../modules/categories/admin-category.routes.js";
import listingRoutes from "../modules/listings/listing.routes.js";
import sellerListingRoutes from "../modules/listings/seller-listing.routes.js";
import orderRoutes from "../modules/orders/order.routes.js";
import sellerOrderRoutes from "../modules/orders/seller-order.routes.js";
import paymentRoutes from "../modules/payments/payment.routes.js";
import reviewRoutes from "../modules/reviews/review.routes.js";
import notificationRoutes from "../modules/notifications/notification.routes.js";
import dashboardRoutes from "../modules/dashboard/dashboard.routes.js";
import adminRoutes from "../modules/admin/admin.routes.js";
import assistantRoutes from "../modules/assistant/assistant.routes.js";
import * as dashboardController from "../modules/dashboard/dashboard.controller.js";

const router = Router();

/* ------------------------------ Public / users ------------------------------ */
router.use("/users", userRoutes);
router.use("/categories", categoryRoutes);
router.use("/listings", listingRoutes);
router.use("/orders", orderRoutes);
router.use("/payments", paymentRoutes);
router.use("/reviews", reviewRoutes);
router.use("/notifications", notificationRoutes);

/* --------------------------- Dashboards & stats --------------------------- */
router.use("/dashboard", dashboardRoutes);
router.get("/stats/public", dashboardController.publicStats);

/* ------------------------------- Seller area ------------------------------- */
router.use("/seller", sellerRoutes);
router.use("/seller/listings", sellerListingRoutes);
router.use("/seller/orders", sellerOrderRoutes);

/* -------------------------------- Admin area ------------------------------- */
router.use("/admin/categories", adminCategoryRoutes);
router.use("/admin", adminRoutes);

/* ------------------------------- AI assistant ------------------------------ */
router.use("/assistant", assistantRoutes);

export default router;
