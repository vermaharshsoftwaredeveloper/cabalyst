import { Router } from "express";
import { requirePermission } from "../../../middlewares/permission.middleware.js";
import { rbacModules } from "../../../constants/rbac.constant.js";
import {
    sendNotification,
    scheduleNotification,
    getAllNotifications,
    deleteNotification,
    updateNotification,
} from "../../../controller/admin/notification/pushNotification.controller.js";

const pushNotificationRouter = Router();

// Send immediately
pushNotificationRouter.post(
    "/send",
    requirePermission(rbacModules.NOTIFICATIONS, "create"),
    sendNotification
);

// Schedule for later
pushNotificationRouter.post(
    "/schedule",
    requirePermission(rbacModules.NOTIFICATIONS, "create"),
    scheduleNotification
);

// List all push notifications (for the Push Notifications list view)
pushNotificationRouter.get(
    "/all",
    requirePermission(rbacModules.NOTIFICATIONS, "read"),
    getAllNotifications
);

// Update a scheduled notification
pushNotificationRouter.patch(
    "/update/:id",
    requirePermission(rbacModules.NOTIFICATIONS, "update"),
    updateNotification
);

// Delete a scheduled notification
pushNotificationRouter.delete(
    "/delete/:id",
    requirePermission(rbacModules.NOTIFICATIONS, "delete"),
    deleteNotification
);

export default pushNotificationRouter;
