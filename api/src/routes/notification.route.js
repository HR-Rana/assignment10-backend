import { Router } from "express";
import { requireAuth } from "../auth.js";
import { validate } from "../utils.js";
import { idParamSchema } from "../schemas.js";
import * as notificationController from "../controllers/notification.controller.js";

const router = Router();
router.use(requireAuth);

router.get("/", notificationController.listNotifications);
router.patch("/read-all", notificationController.markAllNotificationsRead);
router.patch("/:id/read", validate(idParamSchema, "params"), notificationController.markNotificationRead);
router.delete("/:id", validate(idParamSchema, "params"), notificationController.deleteNotification);

export default router;
