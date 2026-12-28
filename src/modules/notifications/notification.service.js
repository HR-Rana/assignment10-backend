import { Notification } from "./notification.model.js";
import { notFound } from "../../lib/api-error.js";
import { getPagination } from "../../lib/pagination.js";

function shapeNotification(item) {
  return {
    id: String(item._id),
    type: item.type,
    title: item.title,
    message: item.message,
    link: item.link || "",
    isRead: Boolean(item.isRead),
    createdAt: item.createdAt,
  };
}

/** Paginated in-app notifications for one user with an unread counter. */
export async function listNotifications(userId, query) {
  const { page, limit, skip, buildMeta } = getPagination(query, { limit: 10, maxLimit: 50 });
  const filter = { userId };
  const [items, total, unreadCount] = await Promise.all([
    Notification.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    Notification.countDocuments(filter),
    Notification.countDocuments({ ...filter, isRead: false }),
  ]);

  return { items: items.map(shapeNotification), unreadCount, pagination: buildMeta(total) };
}

export async function markAllNotificationsRead(userId) {
  const result = await Notification.updateMany({ userId, isRead: false }, { $set: { isRead: true } });
  return result.modifiedCount;
}

export async function markNotificationRead(userId, id) {
  const notification = await Notification.findOneAndUpdate(
    { _id: id, userId },
    { $set: { isRead: true } },
    { returnDocument: "after" },
  );
  if (!notification) throw notFound("Notification not found.");
  return notification;
}

export async function deleteNotification(userId, id) {
  const deleted = await Notification.findOneAndDelete({ _id: id, userId });
  if (!deleted) throw notFound("Notification not found.");
  return deleted;
}
