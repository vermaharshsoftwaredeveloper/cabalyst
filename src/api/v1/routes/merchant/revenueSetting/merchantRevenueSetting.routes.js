import express from 'express';
import authMiddleware from '../../../middlewares/auth.middleware.js';
import { requireActiveAccount, requirePermission } from '../../../middlewares/permission.middleware.js';
import {
    resolveMerchantContext,
    requireMerchantWebAccess,
} from '../../../middlewares/merchant.middleware.js';
import * as merchantRevenueSettingController from '../../../controller/merchant/revenueSetting/merchantRevenueSetting.controller.js';

const router = express.Router();

router.use(
    authMiddleware,
    requireActiveAccount(),
    resolveMerchantContext({ requireContext: true }),
    requireMerchantWebAccess(),
);

router.get(
    '/',
    requirePermission('SETTINGS', 'read', { allowRoles: ['MERCHANT_OWNER', 'MERCHANT_ADMIN'] }),
    merchantRevenueSettingController.getMerchantRevenueSetting,
);
router.patch(
    '/',
    requirePermission('SETTINGS', 'update', { allowRoles: ['MERCHANT_OWNER', 'MERCHANT_ADMIN'] }),
    merchantRevenueSettingController.updateMerchantRevenueSetting,
);

export default router;
