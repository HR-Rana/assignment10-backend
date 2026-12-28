import { Router } from "express";
import { requireAdmin, requireApprovedSeller, requireAuth } from "../auth.js";
import { asyncHandler } from "../utils.js";
import {
  getAdminDashboard,
  getPublicStats,
  getSellerDashboard,
  getUserDashboard,
} from "../services/dashboard.js";

const router = Router();

router.get(
  "/user",
  requireAuth,
  asyncHandler(async (req, res) => {
    const data = await getUserDashboard(req.user._id, req.user);
    res.json({ success: true, ...data });
  }),
);

router.get(
  "/seller",
  ...requireApprovedSeller,
  asyncHandler(async (req, res) => {
    const data = await getSellerDashboard(req.user._id, req.user);
    res.json({ success: true, ...data });
  }),
);

router.get(
  "/admin",
  ...requireAdmin,
  asyncHandler(async (_req, res) => {
    const data = await getAdminDashboard();
    res.json({ success: true, ...data });
  }),
);

export const publicStats = asyncHandler(async (_req, res) => {
  const stats = await getPublicStats();
  res.json({ success: true, stats });
});

export default router;
