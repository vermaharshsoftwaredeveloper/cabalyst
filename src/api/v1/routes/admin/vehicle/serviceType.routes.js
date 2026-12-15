

import express from "express";
import { rbacModules } from "../../../constants/rbac.constant.js";
import { requirePermission } from "../../../middlewares/permission.middleware.js";

import {
    createServiceType,
    getAllServiceTypes,
    getServiceTypeDetails,
    updateServiceType,
    deleteServiceType,
    changeServiceTypeStatus,
    getServiceTypeDropdown
} from "../../../controller/admin/vehicle/serviceType.controller.js";

const router = express.Router();

router.post("/create", requirePermission(rbacModules.VEHICLES, "create"), createServiceType);
router.put("/update", requirePermission(rbacModules.VEHICLES, "update"), updateServiceType);
router.get("/details", requirePermission(rbacModules.VEHICLES, "read"), getServiceTypeDetails);
router.get("/get-all", requirePermission(rbacModules.VEHICLES, "read"), getAllServiceTypes);
router.patch("/change-status", requirePermission(rbacModules.VEHICLES, "update"), changeServiceTypeStatus);
router.delete("/delete", requirePermission(rbacModules.VEHICLES, "delete"), deleteServiceType);

router.get("/dropdown", requirePermission(rbacModules.VEHICLES, "read"), getServiceTypeDropdown);

export default router;
