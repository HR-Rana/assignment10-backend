import { asyncHandler } from "../utils.js";
import * as notificationService from "../services/notification.service.js";

export const listNotifications = asyncHandler(async (req, res) => {
  const data = await notificationService.listNotifications(req.user._id, req.query);
  res.json({ success: true, ...data });
});

export const markAllNotificationsRead = asyncHandler(async (req, res) => {
  const modified = await notificationService.markAllNotificationsRead(req.user._id);
  res.json({ success: true, message: "All notifications marked as read.", modified });
});

export const markNotificationRead = asyncHandler(async (req, res) => {
  await notificationService.markNotificationRead(req.user._id, req.params.id);
  res.json({ success: true, message: "Notification marked as read." });
});

export const deleteNotification = asyncHandler(async (req, res) => {
  await notificationService.deleteNotification(req.user._id, req.params.id);
  res.json({ success: true, message: "Notification removed." });
});
