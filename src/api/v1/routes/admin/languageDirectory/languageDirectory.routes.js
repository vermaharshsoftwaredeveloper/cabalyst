import express from "express";
import { rbacModules } from "../../../constants/rbac.constant.js";
import { requirePermission } from "../../../middlewares/permission.middleware.js";
import {
    changeLanguageDirectoryStatus,
    createLanguageDirectory,
    deleteLanguageDirectory,
    getAllLanguageDirectories,
    getLanguageDirectoryDetails,
    getLanguageDirectoryDropdown,
    updateLanguageDirectory
} from "../../../controller/admin/languageDirectory/languageDirectory.controller.js";

const router = express.Router();

router.post("/create", requirePermission(rbacModules.SETTINGS, "create"), createLanguageDirectory);
router.put("/update", requirePermission(rbacModules.SETTINGS, "update"), updateLanguageDirectory);
router.get("/details", requirePermission(rbacModules.SETTINGS, "read"), getLanguageDirectoryDetails);
router.get("/get-all", requirePermission(rbacModules.SETTINGS, "read"), getAllLanguageDirectories);
router.patch("/change-status", requirePermission(rbacModules.SETTINGS, "update"), changeLanguageDirectoryStatus);
router.delete("/delete", requirePermission(rbacModules.SETTINGS, "delete"), deleteLanguageDirectory);

router.get("/dropdown", requirePermission(rbacModules.SETTINGS, "read"), getLanguageDirectoryDropdown);

export default router;
