import { Router } from "express";

import userRoutes from "./user.route.js";
import sellerRoutes from "./seller.route.js";
import categoryRoutes, { adminCategoriesRouter } from "./category.route.js";
import listingRoutes from "./listing.route.js";
import orderRoutes from "./order.route.js";
import paymentRoutes from "./payment.route.js";
import reviewRoutes from "./review.route.js";
import notificationRoutes from "./notification.route.js";
import dashboardRoutes from "./dashboard.route.js";
import adminRoutes from "./admin.route.js";
import assistantRoutes from "./assistant.route.js";
import { getPublicStats } from "../controllers/dashboard.controller.js";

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
router.get("/stats/public", getPublicStats);

/* ------------------------------- Seller area ------------------------------- */
router.use("/seller", sellerRoutes);

/* -------------------------------- Admin area ------------------------------- */
router.use("/admin/categories", adminCategoriesRouter);
router.use("/admin", adminRoutes);

/* ------------------------------- AI assistant ------------------------------ */
router.use("/assistant", assistantRoutes);

export default router;
