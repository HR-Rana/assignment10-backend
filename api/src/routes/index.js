import { Router } from "express";

import userRoutes from "./users.js";
import sellerRoutes from "./seller.js";
import categoryRoutes, { adminCategoriesRouter } from "./categories.js";
import listingRoutes from "./listings.js";
import orderRoutes from "./orders.js";
import paymentRoutes from "./payments.js";
import reviewRoutes from "./reviews.js";
import notificationRoutes from "./notifications.js";
import dashboardRoutes, { publicStats } from "./dashboard.js";
import adminRoutes from "./admin.js";
import assistantRoutes from "./assistant.js";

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
router.get("/stats/public", publicStats);

/* ------------------------------- Seller area ------------------------------- */
router.use("/seller", sellerRoutes);

/* -------------------------------- Admin area ------------------------------- */
router.use("/admin/categories", adminCategoriesRouter);
router.use("/admin", adminRoutes);

/* ------------------------------- AI assistant ------------------------------ */
router.use("/assistant", assistantRoutes);

export default router;
