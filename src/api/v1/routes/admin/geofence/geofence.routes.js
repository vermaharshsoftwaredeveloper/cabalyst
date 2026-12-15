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
    createZone,
    getZones,
    checkPointInZone,
    getZoneById,
    updateZone,
    deleteZone,
} from "../../../controller/admin/geofence/geofence.controller.js";

const router = express.Router();

router.use(
    authMiddleware,
    requireActiveAccount(),
    requireMerchantAdmin(['MERCHANT_OWNER', 'MERCHANT_ADMIN', 'MERCHANT_STAFF']),
    resolveMerchantContext({ requireContext: true }),
    requireMerchantWebAccess(),
);

router.post("/create", requireMerchantOperation("VEHICLE_MANAGEMENT", "create"), createZone);
router.get("/list", requireMerchantOperation("VEHICLE_MANAGEMENT", "read"), getZones);
router.get("/check-point", requireMerchantOperation("VEHICLE_MANAGEMENT", "read"), checkPointInZone);
router.get("/details/:id", requireMerchantOperation("VEHICLE_MANAGEMENT", "read"), getZoneById);
router.patch("/update/:id", requireMerchantOperation("VEHICLE_MANAGEMENT", "update"), updateZone);
router.delete("/delete/:id", requireMerchantOperation("VEHICLE_MANAGEMENT", "delete"), deleteZone);

export default router;
