import express from "express";
import { rbacModules } from "../../../constants/rbac.constant.js";
import { requirePermission } from "../../../middlewares/permission.middleware.js";
import {
    bulkUploadStateDirectories,
    createStateDirectory,
    deleteStateDirectory,
    getAllStateDirectories,
    getStateDirectoryDetails,
    updateStateDirectory
} from "../../../controller/admin/stateDirectory/stateDirectory.controller.js";

const router = express.Router();

router.post("/create", requirePermission(rbacModules.SETTINGS, "create"), createStateDirectory);
router.put("/update", requirePermission(rbacModules.SETTINGS, "update"), updateStateDirectory);
router.get("/details", requirePermission(rbacModules.SETTINGS, "read"), getStateDirectoryDetails);
router.get("/get-all", requirePermission(rbacModules.SETTINGS, "read"), getAllStateDirectories);
router.delete("/delete", requirePermission(rbacModules.SETTINGS, "delete"), deleteStateDirectory);
router.post("/bulk-upload", requirePermission(rbacModules.SETTINGS, "create"), bulkUploadStateDirectories);

export default router;
