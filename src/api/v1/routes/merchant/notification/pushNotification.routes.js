import express from "express";
import authMiddleware from "../../../middlewares/auth.middleware.js";
import { requireActiveAccount } from "../../../middlewares/permission.middleware.js";
import {
    resolveMerchantContext,
    requireMerchantAdmin,
    requireMerchantWebAccess,
    requireMerchantOperation,
} from "../../../middlewares/merchant.middleware.js";
import {
    sendNotification,
    scheduleNotification,
    getAllNotifications,
    deleteNotification,
    updateNotification,
} from "../../../controller/merchant/notification/pushNotification.controller.js";

const router = express.Router();

// Apply merchant auth middleware to all routes
router.use(
    authMiddleware,
    requireActiveAccount(),
    requireMerchantAdmin(["MERCHANT_OWNER", "MERCHANT_ADMIN", "MERCHANT_STAFF"]),
    resolveMerchantContext({ requireContext: true }),
    requireMerchantWebAccess()
);

// Send now
router.post("/send", requireMerchantOperation("NOTIFICATIONS", "create"), sendNotification);

// Schedule for later
router.post("/schedule", requireMerchantOperation("NOTIFICATIONS", "create"), scheduleNotification);

// Get all notifications list
router.get("/all", requireMerchantOperation("NOTIFICATIONS", "read"), getAllNotifications);

// Update a scheduled notification
router.patch("/update/:id", requireMerchantOperation("NOTIFICATIONS", "update"), updateNotification);

// Delete a scheduled notification
router.delete("/delete/:id", requireMerchantOperation("NOTIFICATIONS", "delete"), deleteNotification);

export default router;
