import { Router } from "express";
const adminPlanRouter = Router();

import * as adminPlanV2Controller from "../../../../controller/admin/entitlement/plan/plan.controller.js";
import { rbacModules } from "../../../../../v1/constants/rbac.constant.js";
import { requirePermission } from "../../../../../v1/middlewares/permission.middleware.js";

adminPlanRouter.post("/create", requirePermission(rbacModules.SETTINGS, "create"), adminPlanV2Controller.createPlan);
adminPlanRouter.get("/service-options", requirePermission(rbacModules.SETTINGS, "read"), adminPlanV2Controller.getPlanServiceOptions);
adminPlanRouter.get("/get-all", requirePermission(rbacModules.SETTINGS, "read"), adminPlanV2Controller.getAllPlans);
adminPlanRouter.get("/get/:id", requirePermission(rbacModules.SETTINGS, "read"), adminPlanV2Controller.getPlanDetails);
adminPlanRouter.put("/update/:id", requirePermission(rbacModules.SETTINGS, "update"), adminPlanV2Controller.updatePlan);
adminPlanRouter.patch("/toggle-status/:id", requirePermission(rbacModules.SETTINGS, "update"), adminPlanV2Controller.togglePlanStatus);
adminPlanRouter.delete("/delete/:id", requirePermission(rbacModules.SETTINGS, "delete"), adminPlanV2Controller.deletePlan);

// Admin-triggered activation of plan for a merchant with variety (MONTHLY / YEARLY)
adminPlanRouter.post("/activate-subscription", requirePermission(rbacModules.SETTINGS, "create"), adminPlanV2Controller.activateSubscription);

export default adminPlanRouter;
