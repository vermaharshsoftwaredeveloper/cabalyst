import { Router } from "express";
const adminCommissionRouter = Router();

import * as adminCommissionController from "../../../controller/admin/commission/commission.controller.js";
import { rbacModules } from "../../../constants/rbac.constant.js";
import { requirePermission } from "../../../middlewares/permission.middleware.js";

adminCommissionRouter.post("/add", requirePermission(rbacModules.PRICING, "create"), adminCommissionController.saveCommissionRule);

adminCommissionRouter.post("/update", requirePermission(rbacModules.PRICING, "update"), adminCommissionController.updateCommission);

adminCommissionRouter.get("/get/:id", requirePermission(rbacModules.PRICING, "read"), adminCommissionController.getCommission);

adminCommissionRouter.get("/all", requirePermission(rbacModules.PRICING, "read"), adminCommissionController.getAllCommissions);

adminCommissionRouter.delete("/delete/:id", requirePermission(rbacModules.PRICING, "delete"), adminCommissionController.deleteCommission);

export default adminCommissionRouter;
