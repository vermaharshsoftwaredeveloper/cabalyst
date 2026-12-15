import express from "express";
import { rbacModules } from "../../../constants/rbac.constant.js";
import { requirePermission } from "../../../middlewares/permission.middleware.js";
import {
    bulkUploadCityDirectories,
    changeCityDirectoryStatus,
    createCityDirectory,
    deleteCityDirectory,
    getAllCityDirectories,
    getCityDirectoryDetails,
    getCityDirectoryDropdown,
    updateCityDirectory
} from "../../../controller/admin/cityDirectory/cityDirectory.controller.js";

const router = express.Router();

router.post("/create", requirePermission(rbacModules.SETTINGS, "create"), createCityDirectory);
router.put("/update", requirePermission(rbacModules.SETTINGS, "update"), updateCityDirectory);
router.get("/details", requirePermission(rbacModules.SETTINGS, "read"), getCityDirectoryDetails);
router.get("/get-all", requirePermission(rbacModules.SETTINGS, "read"), getAllCityDirectories);
router.patch("/change-status", requirePermission(rbacModules.SETTINGS, "update"), changeCityDirectoryStatus);
router.delete("/delete", requirePermission(rbacModules.SETTINGS, "delete"), deleteCityDirectory);
router.post("/bulk-upload", requirePermission(rbacModules.SETTINGS, "create"), bulkUploadCityDirectories);
router.get("/dropdown", requirePermission(rbacModules.SETTINGS, "read"), getCityDirectoryDropdown);

export default router;
