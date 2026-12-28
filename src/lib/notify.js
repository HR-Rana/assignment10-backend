import { Notification } from "../modules/notifications/notification.model.js";
import { User } from "../modules/users/user.model.js";
import { NOTIFICATION_TYPES, ROLES } from "../config/constants.js";

/**
 * Create an in-app notification for one user. Notification failures are logged but
 * never roll back the business action that triggered them.
 */
export async function notifyUser(userId, { type = NOTIFICATION_TYPES.SYSTEM, title, message, link = "" }) {
  try {
    return await Notification.create({ userId, type, title, message, link });
  } catch (error) {
    console.error("[notify] Failed to notify user:", error.message);
    return null;
  }
}

export async function notifyAdmins({ type = NOTIFICATION_TYPES.SYSTEM, title, message, link = "" }) {
  try {
    const admins = await User.find({ role: ROLES.ADMIN }).select("_id").lean();
    if (!admins.length) return [];
    const docs = admins.map((admin) => ({ userId: admin._id, type, title, message, link }));
    return await Notification.insertMany(docs);
  } catch (error) {
    console.error("[notify] Failed to notify admins:", error.message);
    return [];
  }
}
