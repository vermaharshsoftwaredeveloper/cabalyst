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
    getOverviewKPIs,
    getDriversStatusList,
    getEligibleDriversDropdown,
    recordCashCollection,
    sendReminder,
    getCollectionsList
} from '../../../controller/merchant/cashCollection/merchantCashCollection.controller.js';

const router = express.Router();

const merchantAccess = [
    authMiddleware,
    requireActiveAccount(),
    requireMerchantAdmin(['MERCHANT_OWNER', 'MERCHANT_ADMIN', 'MERCHANT_STAFF']),
    resolveMerchantContext({ requireContext: true }),
    requireMerchantWebAccess()
];

router.get('/overview', ...merchantAccess, requireMerchantOperation('CASH_COLLECTION', 'read'), getOverviewKPIs);
router.get('/drivers/status', ...merchantAccess, requireMerchantOperation('CASH_COLLECTION', 'read'), getDriversStatusList);
router.get('/drivers/dropdown', ...merchantAccess, requireMerchantOperation('CASH_COLLECTION', 'read'), getEligibleDriversDropdown);
router.post('/record', ...merchantAccess, requireMerchantOperation('CASH_COLLECTION', 'write'), recordCashCollection);
router.post('/remind/:driverId', ...merchantAccess, requireMerchantOperation('CASH_COLLECTION', 'write'), sendReminder);
router.get('/get-all', ...merchantAccess, requireMerchantOperation('CASH_COLLECTION', 'read'), getCollectionsList);

export default router;
