import { Router } from "express";
import { requireAuth } from "../auth.js";
import { asyncHandler, validate } from "../utils.js";
import { idParamSchema } from "../schemas.js";
import * as notifications from "../services/notifications.js";

const router = Router();
router.use(requireAuth);

router.get(
  "/",
  asyncHandler(async (req, res) => {
    const data = await notifications.listNotifications(req.user._id, req.query);
    res.json({ success: true, ...data });
  }),
);

router.patch(
  "/read-all",
  asyncHandler(async (req, res) => {
    const modified = await notifications.markAllNotificationsRead(req.user._id);
    res.json({ success: true, message: "All notifications marked as read.", modified });
  }),
);

router.patch(
  "/:id/read",
  validate(idParamSchema, "params"),
  asyncHandler(async (req, res) => {
    await notifications.markNotificationRead(req.user._id, req.params.id);
    res.json({ success: true, message: "Notification marked as read." });
  }),
);

router.delete(
  "/:id",
  validate(idParamSchema, "params"),
  asyncHandler(async (req, res) => {
    await notifications.deleteNotification(req.user._id, req.params.id);
    res.json({ success: true, message: "Notification removed." });
  }),
);

export default router;
