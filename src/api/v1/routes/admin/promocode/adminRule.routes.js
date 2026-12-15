import { Router } from "express";
const adminRuleRouter = Router();

import * as adminRuleController from "../../../controller/admin/promocode/adminRules.controller.js";
import { rbacModules } from "../../../constants/rbac.constant.js";
import { requirePermission } from "../../../middlewares/permission.middleware.js";

adminRuleRouter.post("/add", requirePermission(rbacModules.PROMOTIONS, "create"), adminRuleController.saveRule);
adminRuleRouter.post("/update", requirePermission(rbacModules.PROMOTIONS, "update"), adminRuleController.updateRuleData);
adminRuleRouter.get("/get/:id", requirePermission(rbacModules.PROMOTIONS, "read"), adminRuleController.getRule);
adminRuleRouter.get("/all", requirePermission(rbacModules.PROMOTIONS, "read"), adminRuleController.getAllRules);
adminRuleRouter.delete("/delete/:id", requirePermission(rbacModules.PROMOTIONS, "delete"), adminRuleController.deleteRule);

export default adminRuleRouter;
