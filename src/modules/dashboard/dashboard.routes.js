import { Router } from "express";
import { requireAdmin, requireApprovedSeller, requireAuth } from "../../middlewares/auth.js";
import * as dashboardController from "./dashboard.controller.js";

const router = Router();

router.get("/user", requireAuth, dashboardController.userDashboard);
router.get("/seller", ...requireApprovedSeller, dashboardController.sellerDashboard);
router.get("/admin", ...requireAdmin, dashboardController.adminDashboard);

export default router;
