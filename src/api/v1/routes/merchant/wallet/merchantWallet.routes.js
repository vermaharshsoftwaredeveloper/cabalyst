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
    getMerchantWalletOverview,
    getMerchantTokenUsage,
    initiateMerchantWalletFunds,
    verifyMerchantWalletFunds,
    getMerchantWalletTransactions,
    updateMerchantWalletSettings,
    getMerchantWalletAutoPayStatus,
    initiateWalletAutoPayMandate,
    verifyWalletAutoPayMandate,
    disableWalletAutoPayMandate,
    handleWalletRazorpayWebhook,
} from '../../../controller/merchant/wallet/merchantWallet.controller.js';

const router = express.Router();
const merchantAccess = [
    authMiddleware,
    requireActiveAccount(),
    requireMerchantAdmin(['MERCHANT_OWNER', 'MERCHANT_ADMIN', 'MERCHANT_STAFF']),
    resolveMerchantContext({ requireContext: true }),
    requireMerchantWebAccess(),
];

// Public Razorpay Webhook for Wallet Auto-Topup & Mandate captures (HMAC-verified)
router.post('/webhook/razorpay', handleWalletRazorpayWebhook);

// Wallet & API Usage routes
router.get('/overview', ...merchantAccess, requireMerchantOperation('WALLET', 'read'), getMerchantWalletOverview);
router.get('/token-usage', ...merchantAccess, requireMerchantOperation('WALLET', 'read'), getMerchantTokenUsage);
router.post('/add-funds/initiate', ...merchantAccess, requireMerchantOperation('WALLET', 'update'), initiateMerchantWalletFunds);
router.post('/add-funds/verify', ...merchantAccess, requireMerchantOperation('WALLET', 'update'), verifyMerchantWalletFunds);
router.get('/transactions', ...merchantAccess, requireMerchantOperation('WALLET', 'read'), getMerchantWalletTransactions);

// Wallet Minimum Balance & Auto-Pay Mandate routes
router.patch('/settings', ...merchantAccess, requireMerchantOperation('WALLET', 'update'), updateMerchantWalletSettings);
router.get('/auto-pay', ...merchantAccess, requireMerchantOperation('WALLET', 'read'), getMerchantWalletAutoPayStatus);
router.post('/auto-pay/initiate', ...merchantAccess, requireMerchantOperation('WALLET', 'update'), initiateWalletAutoPayMandate);
router.post('/auto-pay/verify', ...merchantAccess, requireMerchantOperation('WALLET', 'update'), verifyWalletAutoPayMandate);
router.delete('/auto-pay', ...merchantAccess, requireMerchantOperation('WALLET', 'update'), disableWalletAutoPayMandate);

export default router;
