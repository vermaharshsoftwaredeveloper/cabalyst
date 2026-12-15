import express from 'express';
import authMiddleware from '../../../middlewares/auth.middleware.js';
import { requireActiveAccount } from '../../../middlewares/permission.middleware.js';
import {
    resolveMerchantContext,
    requireMerchantAdmin,
    requireMerchantOperation,
    requireMerchantWebAccess
} from '../../../middlewares/merchant.middleware.js';
import {
    getRidesAnalytics,
    getDemandAnalytics,
    getTimeAnalytics,
    getDaysAnalytics,
    getUsersAnalytics,
    getDriversAnalytics,
    exportAnalytics
} from '../../../controller/merchant/analytics/analytics.controller.js';

const router = express.Router();
const merchantAccess = [
    authMiddleware,
    requireActiveAccount(),
    requireMerchantAdmin(['MERCHANT_OWNER', 'MERCHANT_ADMIN', 'MERCHANT_STAFF']),
    resolveMerchantContext({ requireContext: true }),
    requireMerchantWebAccess(),
];

router.get('/rides', ...merchantAccess, requireMerchantOperation('REPORTS', 'read'), getRidesAnalytics);
router.get('/demand', ...merchantAccess, requireMerchantOperation('REPORTS', 'read'), getDemandAnalytics);
router.get('/time', ...merchantAccess, requireMerchantOperation('REPORTS', 'read'), getTimeAnalytics);
router.get('/days', ...merchantAccess, requireMerchantOperation('REPORTS', 'read'), getDaysAnalytics);
router.get('/users', ...merchantAccess, requireMerchantOperation('REPORTS', 'read'), getUsersAnalytics);
router.get('/drivers', ...merchantAccess, requireMerchantOperation('REPORTS', 'read'), getDriversAnalytics);
router.get('/export', ...merchantAccess, requireMerchantOperation('REPORTS', 'read'), exportAnalytics);

export default router;
