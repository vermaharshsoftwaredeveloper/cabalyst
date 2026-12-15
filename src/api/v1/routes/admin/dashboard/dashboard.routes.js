import express from "express";
import { rbacModules } from "../../../constants/rbac.constant.js";
import { requirePermission } from "../../../middlewares/permission.middleware.js";
import { getAdminDashboardOverview } from "../../../controller/admin/dashboard/dashboard.controller.js";

const router = express.Router();

router.get("/overview", requirePermission(rbacModules.REPORTS, "read"), getAdminDashboardOverview);

export default router;
