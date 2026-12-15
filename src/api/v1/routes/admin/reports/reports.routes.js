import express from "express";
import { rbacModules } from "../../../constants/rbac.constant.js";
import { requirePermission } from "../../../middlewares/permission.middleware.js";
import {
    getPromocodeReport,
    getTripsReport
} from "../../../controller/admin/reports/reports.controller.js";

const router = express.Router();

router.get("/trips", requirePermission(rbacModules.REPORTS, "read"), getTripsReport);
router.get("/promocode", requirePermission(rbacModules.REPORTS, "read"), getPromocodeReport);

export default router;
