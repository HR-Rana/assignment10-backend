import { Router } from "express";
import { requireAuth } from "../../middlewares/auth.js";
import { validate } from "../../middlewares/validate.js";
import { idParamSchema } from "../../validators/common.schema.js";
import * as notificationController from "./notification.controller.js";

const router = Router();
router.use(requireAuth);

router.get("/", notificationController.listNotifications);
router.patch("/read-all", notificationController.markAllRead);
router.patch("/:id/read", validate(idParamSchema, "params"), notificationController.markRead);
router.delete("/:id", validate(idParamSchema, "params"), notificationController.removeNotification);

export default router;
