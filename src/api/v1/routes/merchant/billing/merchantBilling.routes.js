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
    getBillingOverview,
    getBillingInvoices,
    exportBillingInvoices,
    getBillingSettlements,
    getBillingInvoiceDetails,
    downloadBillingInvoicePdf
} from '../../../controller/merchant/billing/merchantBilling.controller.js';

const router = express.Router();

const merchantAccess = [
    authMiddleware,
    requireActiveAccount(),
    requireMerchantAdmin(['MERCHANT_OWNER', 'MERCHANT_ADMIN', 'MERCHANT_STAFF']),
    resolveMerchantContext({ requireContext: true }),
    requireMerchantWebAccess(),
];

// Billing & Accounts routes
router.get('/overview', ...merchantAccess, requireMerchantOperation('REPORTS', 'read'), getBillingOverview);
router.get('/invoices', ...merchantAccess, requireMerchantOperation('REPORTS', 'read'), getBillingInvoices);
router.get('/invoices/export', ...merchantAccess, requireMerchantOperation('REPORTS', 'read'), exportBillingInvoices);
router.get('/invoices/:invoiceId', ...merchantAccess, requireMerchantOperation('REPORTS', 'read'), getBillingInvoiceDetails);
router.get('/invoices/:invoiceId/pdf', ...merchantAccess, requireMerchantOperation('REPORTS', 'read'), downloadBillingInvoicePdf);
router.get('/settlements', ...merchantAccess, requireMerchantOperation('REPORTS', 'read'), getBillingSettlements);

export default router;
