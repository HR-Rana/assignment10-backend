import { asyncHandler } from "../../lib/async-handler.js";
import * as notificationService from "./notification.service.js";

/** GET /api/notifications - current user's notifications, newest first. */
export const listNotifications = asyncHandler(async (req, res) => {
  const data = await notificationService.listNotifications(req.user._id, req.query);
  res.json({ success: true, ...data });
});

/** PATCH /api/notifications/read-all */
export const markAllRead = asyncHandler(async (req, res) => {
  const modified = await notificationService.markAllNotificationsRead(req.user._id);
  res.json({ success: true, message: "All notifications marked as read.", modified });
});

/** PATCH /api/notifications/:id/read */
export const markRead = asyncHandler(async (req, res) => {
  await notificationService.markNotificationRead(req.user._id, req.params.id);
  res.json({ success: true, message: "Notification marked as read." });
});

/** DELETE /api/notifications/:id */
export const removeNotification = asyncHandler(async (req, res) => {
  await notificationService.deleteNotification(req.user._id, req.params.id);
  res.json({ success: true, message: "Notification removed." });
});
