import { asyncHandler } from "../../lib/async-handler.js";
import {
  getAdminDashboard,
  getPublicStats,
  getSellerDashboard,
  getUserDashboard,
} from "./dashboard.service.js";

export const userDashboard = asyncHandler(async (req, res) => {
  const data = await getUserDashboard(req.user._id, req.user);
  res.json({ success: true, ...data });
});

export const sellerDashboard = asyncHandler(async (req, res) => {
  const data = await getSellerDashboard(req.user._id, req.user);
  res.json({ success: true, ...data });
});

export const adminDashboard = asyncHandler(async (_req, res) => {
  const data = await getAdminDashboard();
  res.json({ success: true, ...data });
});

export const publicStats = asyncHandler(async (_req, res) => {
  const stats = await getPublicStats();
  res.json({ success: true, stats });
});
