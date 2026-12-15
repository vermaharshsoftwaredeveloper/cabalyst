import express from "express";

import {
    getDriverWallet,
    getDriverWalletHistory,
    getDriverRewardHistory,
    getDriverEarningsSummary,
    getDriverRecentEarnings,
    redeemDriverRewardCoins,
    getDriverCashSummary,
    getDriverCashHistory,
    getDriverMerchantGateways,
    initiateDriverWalletTopup,
    verifyDriverWalletTopup,
    requestDriverWalletWithdrawal,
    getDriverWithdrawalHistory,
} from "../../../controller/driver/finance/driverFinance.controller.js";

const router = express.Router();

router.get("/wallet", getDriverWallet);
router.get("/wallet/history", getDriverWalletHistory);
router.get("/reward/history", getDriverRewardHistory);
router.post("/wallet/redeem-reward-coins", redeemDriverRewardCoins);
router.get("/earnings/summary", getDriverEarningsSummary);
router.get("/earnings/recent", getDriverRecentEarnings);

// Multi-Gateway Wallet Top-Up routes
router.get(["/wallet/gateways", "/wallet/methods"], getDriverMerchantGateways);
router.post(["/wallet/topup/initiate", "/wallet/add-funds/initiate"], initiateDriverWalletTopup);
router.post(["/wallet/topup/verify", "/wallet/add-funds/verify"], verifyDriverWalletTopup);

// Wallet Withdrawal routes
router.post(["/wallet/withdraw", "/wallet/withdrawal"], requestDriverWalletWithdrawal);
router.get(["/wallet/withdraw/history", "/wallet/withdrawal/history", "/wallet/withdrawals"], getDriverWithdrawalHistory);

// Cash Collection routes for isMerchantOwned fleet drivers
router.get("/cash-collection/summary", getDriverCashSummary);
router.get("/cash-collection/history", getDriverCashHistory);

export default router;
