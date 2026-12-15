import { Router } from "express";
const adminPlanRouter = Router();

import * as adminPlanController from "../../../controller/admin/plan/plan.controller.js";
import { rbacModules } from "../../../constants/rbac.constant.js";
import { requirePermission } from "../../../middlewares/permission.middleware.js";

adminPlanRouter.post("/create", requirePermission(rbacModules.SETTINGS, "create"), adminPlanController.createPlan);
adminPlanRouter.get("/service-options", requirePermission(rbacModules.SETTINGS, "read"), adminPlanController.getPlanServiceOptions);
adminPlanRouter.get("/get-all", requirePermission(rbacModules.SETTINGS, "read"), adminPlanController.getAllPlans);
adminPlanRouter.get("/get/:id", requirePermission(rbacModules.SETTINGS, "read"), adminPlanController.getPlanDetails);
adminPlanRouter.put("/update/:id", requirePermission(rbacModules.SETTINGS, "update"), adminPlanController.updatePlan);
adminPlanRouter.patch("/toggle-status/:id", requirePermission(rbacModules.SETTINGS, "update"), adminPlanController.togglePlanStatus);
adminPlanRouter.delete("/delete/:id", requirePermission(rbacModules.SETTINGS, "delete"), adminPlanController.deletePlan);

export default adminPlanRouter;
