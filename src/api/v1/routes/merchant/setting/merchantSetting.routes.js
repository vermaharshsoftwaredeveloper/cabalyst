import express from 'express';
import authMiddleware from '../../../middlewares/auth.middleware.js';
import { requireActiveAccount, requirePermission } from '../../../middlewares/permission.middleware.js';
import {
    resolveMerchantContext,
    requireMerchantWebAccess,
} from '../../../middlewares/merchant.middleware.js';
import {
    getMerchantSettings,
    updateMerchantSettings,
} from '../../../controller/merchant/setting/merchantSetting.controller.js';

const router = express.Router();

router.use(
    authMiddleware,
    requireActiveAccount(),
    resolveMerchantContext({ requireContext: true }),
    requireMerchantWebAccess(),
);

router.get('/', requirePermission('SETTINGS', 'read', { allowRoles: ['MERCHANT_OWNER', 'MERCHANT_ADMIN'] }), getMerchantSettings);
router.patch('/', requirePermission('SETTINGS', 'update', { allowRoles: ['MERCHANT_OWNER', 'MERCHANT_ADMIN'] }), updateMerchantSettings);

export default router;
