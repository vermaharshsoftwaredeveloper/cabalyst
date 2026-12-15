import express from 'express';
import {
    blockMerchant,
    createMerchant,
    deleteMerchant,
    getAllMerchants,
    getMerchantDetails,
    unblockMerchant,
    updateMerchant,
    updateMerchantFeatures,
    getMerchantWalletOverview,
    addFundsToMerchantWallet,
    getMerchantTransactions,
    startMerchantBilling,
} from '../../../controller/admin/manageMerchants/manageMerchants.controller.js';

const router = express.Router();

router.post('/create', createMerchant);
router.put('/update', updateMerchant);
router.get('/details', getMerchantDetails);
router.get('/get-all', getAllMerchants);
router.patch('/block', blockMerchant);
router.patch('/unblock', unblockMerchant);
router.patch('/features', updateMerchantFeatures);
router.delete('/delete', deleteMerchant);

// Wallet & Payments
router.get('/wallet/overview/:merchantId', getMerchantWalletOverview);
router.post('/wallet/add-funds/:merchantId', addFundsToMerchantWallet);
router.get('/wallet/transactions/:merchantId', getMerchantTransactions);

// Manual Billing Start (sets subscription startDate/endDate/refill cycle to go-live date)
router.post('/start-billing', startMerchantBilling);
router.post('/start-billing/:merchantId', startMerchantBilling);

export default router;
