import { Router } from "express";
import { requireAdmin, requireApprovedSeller, requireAuth } from "../auth.js";
import * as dashboardController from "../controllers/dashboard.controller.js";

const router = Router();

router.get("/user", requireAuth, dashboardController.getUserDashboard);
router.get("/seller", ...requireApprovedSeller, dashboardController.getSellerDashboard);
router.get("/admin", ...requireAdmin, dashboardController.getAdminDashboard);

export default router;
