import express from "express";
import { rbacModules } from "../../../constants/rbac.constant.js";
import { requirePermission } from "../../../middlewares/permission.middleware.js";
import {
    bulkUploadCountryDirectories,
    changeCountryDirectoryStatus,
    createCountryDirectory,
    deleteCountryDirectory,
    getAllCountryDirectories,
    getCountryDirectoryDetails,
    getCountryDirectoryDropdown,
    updateCountryDirectory
} from "../../../controller/admin/countryDirectory/countryDirectory.controller.js";

const router = express.Router();

router.post("/create", requirePermission(rbacModules.SETTINGS, "create"), createCountryDirectory);
router.put("/update", requirePermission(rbacModules.SETTINGS, "update"), updateCountryDirectory);
router.get("/details", requirePermission(rbacModules.SETTINGS, "read"), getCountryDirectoryDetails);
router.get("/get-all", requirePermission(rbacModules.SETTINGS, "read"), getAllCountryDirectories);
router.patch("/change-status", requirePermission(rbacModules.SETTINGS, "update"), changeCountryDirectoryStatus);
router.delete("/delete", requirePermission(rbacModules.SETTINGS, "delete"), deleteCountryDirectory);
router.post("/bulk-upload", requirePermission(rbacModules.SETTINGS, "create"), bulkUploadCountryDirectories);

router.get("/dropdown", requirePermission(rbacModules.SETTINGS, "read"), getCountryDirectoryDropdown);

export default router;
