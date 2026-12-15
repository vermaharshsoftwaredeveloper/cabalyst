import express from 'express';
import authMiddleware from '../../../middlewares/auth.middleware.js';
import { requireActiveAccount } from '../../../middlewares/permission.middleware.js';
import {
    resolveMerchantContext,
    requireMerchantAdmin,
    requireMerchantOperation,
    requireMerchantWebAccess,
} from '../../../middlewares/merchant.middleware.js';
import {
    getPaymentsOverview,
    getPaymentsTransactions,
    exportPayments,
    getActiveGateways,
    getGatewaySchema,
    testGatewayConnection,
    saveGatewayConfig,
    getGatewayConfig,
    refundTransaction,
} from '../../../controller/merchant/payments/merchantPayments.controller.js';

const router = express.Router();

const merchantAccess = [
    authMiddleware,
    requireActiveAccount(),
    requireMerchantAdmin(['MERCHANT_OWNER', 'MERCHANT_ADMIN', 'MERCHANT_STAFF']),
    resolveMerchantContext({ requireContext: true }),
    requireMerchantWebAccess(),
];

// GET /merchant/payments/overview     → Aggregated financial summaries
// GET /merchant/payments/transactions → Unified transaction list with filters and search
// GET /merchant/payments/export       → Download transactions as CSV data

router.get('/overview',     ...merchantAccess, requireMerchantOperation('BILLINGS', 'read'), getPaymentsOverview);
router.get('/transactions', ...merchantAccess, requireMerchantOperation('BILLINGS', 'read'), getPaymentsTransactions);
router.get('/export',       ...merchantAccess, requireMerchantOperation('BILLINGS', 'read'), exportPayments);

// Multi-payment gateway configuration
router.get('/gateways',            ...merchantAccess, requireMerchantOperation('BILLINGS', 'read'), getActiveGateways);
router.get('/gateways/:id/schema', ...merchantAccess, requireMerchantOperation('BILLINGS', 'read'), getGatewaySchema);
router.post('/gateways/test',      ...merchantAccess, requireMerchantOperation('BILLINGS', 'write'), testGatewayConnection);
router.post('/gateways/save',      ...merchantAccess, requireMerchantOperation('BILLINGS', 'write'), saveGatewayConfig);
router.get('/gateways/config',     ...merchantAccess, requireMerchantOperation('BILLINGS', 'read'), getGatewayConfig);
router.post('/transactions/:id/refund', ...merchantAccess, requireMerchantOperation('BILLINGS', 'write'), refundTransaction);

export default router;
