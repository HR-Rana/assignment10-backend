import { asyncHandler } from "../utils.js";
import * as dashboardService from "../services/dashboard.service.js";

export const getUserDashboard = asyncHandler(async (req, res) => {
  const data = await dashboardService.getUserDashboard(req.user._id, req.user);
  res.json({ success: true, ...data });
});

export const getSellerDashboard = asyncHandler(async (req, res) => {
  const data = await dashboardService.getSellerDashboard(req.user._id, req.user);
  res.json({ success: true, ...data });
});

export const getAdminDashboard = asyncHandler(async (_req, res) => {
  const data = await dashboardService.getAdminDashboard();
  res.json({ success: true, ...data });
});

export const getPublicStats = asyncHandler(async (_req, res) => {
  const stats = await dashboardService.getPublicStats();
  res.json({ success: true, stats });
});
