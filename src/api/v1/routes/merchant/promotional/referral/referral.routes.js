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
    getReferralSettings,
    getReferralUsageHistory,
    updateReferralSettings
} from "../../../../controller/merchant/promotional/referral/referral.controller.js";

const router = express.Router();

router.use(
    authMiddleware,
    requireActiveAccount(),
    requireMerchantAdmin(['MERCHANT_OWNER', 'MERCHANT_ADMIN', 'MERCHANT_STAFF']),
    resolveMerchantContext({ requireContext: true }),
    requireMerchantWebAccess(),
);

router.get("/settings", requireMerchantOperation('PROMOTIONAL', 'read'), getReferralSettings);
router.put("/update-settings", requireMerchantOperation('PROMOTIONAL', 'update'), updateReferralSettings);
router.get("/usage-history", requireMerchantOperation('PROMOTIONAL', 'read'), getReferralUsageHistory);
router.get("/history", requireMerchantOperation('PROMOTIONAL', 'read'), getReferralUsageHistory);
router.get("/records", requireMerchantOperation('PROMOTIONAL', 'read'), getReferralUsageHistory);

export default router;
