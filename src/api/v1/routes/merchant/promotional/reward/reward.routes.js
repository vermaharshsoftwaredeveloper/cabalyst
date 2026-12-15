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
    getRewardHistory,
    getRewardSettings,
    updateRewardSettings,
} from "../../../../controller/merchant/promotional/reward/reward.controller.js";

const router = express.Router();

router.use(
    authMiddleware,
    requireActiveAccount(),
    requireMerchantAdmin(['MERCHANT_OWNER', 'MERCHANT_ADMIN', 'MERCHANT_STAFF']),
    resolveMerchantContext({ requireContext: true }),
    requireMerchantWebAccess(),
);

router.get("/settings", requireMerchantOperation('PROMOTIONAL', 'read'), getRewardSettings);
router.put("/update-settings", requireMerchantOperation('PROMOTIONAL', 'update'), updateRewardSettings);
router.get("/history", requireMerchantOperation('PROMOTIONAL', 'read'), getRewardHistory);
router.get("/transactions", requireMerchantOperation('PROMOTIONAL', 'read'), getRewardHistory);

export default router;
