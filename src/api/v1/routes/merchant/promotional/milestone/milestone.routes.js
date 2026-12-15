import express from "express";
import authMiddleware from "../../../../middlewares/auth.middleware.js";
import { requireActiveAccount } from "../../../../middlewares/permission.middleware.js";
import {
    resolveMerchantContext,
    requireMerchantAdmin,
    requireMerchantOperation,
    requireMerchantWebAccess,
} from "../../../../middlewares/merchant.middleware.js";
import {
    createMilestoneRule,
    deleteMilestoneRule,
    getMilestoneHistory,
    listMilestoneRules,
    updateMilestoneRule,
    getMilestoneRuleDetails,
    updateMilestoneRuleStatus,
    getMilestoneUsageHistory,
} from "../../../../controller/merchant/promotional/milestone/milestone.controller.js";

const router = express.Router();

router.use(
    authMiddleware,
    requireActiveAccount(),
    requireMerchantAdmin(['MERCHANT_OWNER', 'MERCHANT_ADMIN', 'MERCHANT_STAFF']),
    resolveMerchantContext({ requireContext: true }),
    requireMerchantWebAccess(),
);

router.get("/list", requireMerchantOperation('PROMOTIONAL', 'read'), listMilestoneRules);
router.get("/history", requireMerchantOperation('PROMOTIONAL', 'read'), getMilestoneHistory);
router.get("/achievements", requireMerchantOperation('PROMOTIONAL', 'read'), getMilestoneHistory);
router.get("/details/:id", requireMerchantOperation('PROMOTIONAL', 'read'), getMilestoneRuleDetails);
router.post("/create", requireMerchantOperation('PROMOTIONAL', 'create'), createMilestoneRule);
router.put("/update", requireMerchantOperation('PROMOTIONAL', 'update'), updateMilestoneRule);
router.patch("/status/:id", requireMerchantOperation('PROMOTIONAL', 'update'), updateMilestoneRuleStatus);
router.delete("/delete", requireMerchantOperation('PROMOTIONAL', 'delete'), deleteMilestoneRule);
router.get("/usage-history/:milestoneId", requireMerchantOperation('PROMOTIONAL', 'read'), getMilestoneUsageHistory);

export default router;
