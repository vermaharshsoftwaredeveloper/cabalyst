import express from 'express';
import authMiddleware from '../../../middlewares/auth.middleware.js';
import { requireActiveAccount } from '../../../middlewares/permission.middleware.js';
import { resolveMerchantContext, requireMerchantAdmin, requireMerchantWebAccess } from '../../../middlewares/merchant.middleware.js';
import { features, overview } from '../../../controller/merchant/dashboard/merchantDashboard.controller.js';

const router = express.Router();
const merchantAccess = [
    authMiddleware,
    requireActiveAccount(),
    requireMerchantAdmin(['MERCHANT_OWNER', 'MERCHANT_ADMIN', 'MERCHANT_STAFF']),
    resolveMerchantContext({ requireContext: true }),
    requireMerchantWebAccess(),
];

router.get('/overview', ...merchantAccess, overview);
router.get('/features', ...merchantAccess, features);

export default router;
