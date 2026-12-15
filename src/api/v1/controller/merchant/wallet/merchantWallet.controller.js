import responseHelper from "../../../helper/response.helper.js";
import {
    getMerchantWalletOverviewHelper,
    getMerchantTokenUsageHelper,
    addMerchantWalletFundsHelper,
    getMerchantWalletTransactionsHelper,
    MIN_WALLET_TOPUP,
    MIN_WALLET_BALANCE,
} from "../../../helper/merchant/wallet/merchantWallet.helper.js";
import {
    updateMerchantWalletSettingsHelper,
    getMerchantWalletAutoPayStatusHelper,
    initiateWalletAutoPayMandateHelper,
    verifyWalletAutoPayMandateHelper,
    disableWalletAutoPayMandateHelper,
    processWalletRazorpayWebhookHelper,
} from "../../../helper/merchant/wallet/merchantWalletAutoPay.helper.js";
import { toRound2 } from "../../../utils/currency.js";

export const getMerchantWalletOverview = async (req, res) => {
    try {
        const result = await getMerchantWalletOverviewHelper(req.merchantId);
        if (!result.status) {
            return responseHelper.badRequest(res, result.message, result.data);
        }
        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        console.error("getMerchantWalletOverview controller error:", error);
        return responseHelper.unknownError(res, error.message);
    }
};

export const getMerchantTokenUsage = async (req, res) => {
    try {
        const result = await getMerchantTokenUsageHelper(req.merchantId);
        if (!result.status) {
            return responseHelper.badRequest(res, result.message, result.data);
        }
        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        console.error("getMerchantTokenUsage controller error:", error);
        return responseHelper.unknownError(res, error.message);
    }
};

import { initiatePayment, verifyPayment } from '../../../services/payment/payment.service.js';
import prisma from '../../../config/db.js';

// GST rate applicable on merchant wallet top-ups (standard Indian GST)
const WALLET_GST_PERCENT = 18;
export { MIN_WALLET_TOPUP, MIN_WALLET_BALANCE };

export const initiateMerchantWalletFunds = async (req, res) => {
    try {
        const amount = Number(req.body?.amount || 0);
        if (isNaN(amount) || amount <= 0) {
            return responseHelper.badRequest(res, 'Invalid recharge amount. Must be greater than 0.');
        }

        if (amount < MIN_WALLET_TOPUP) {
            return responseHelper.badRequest(res, `Minimum wallet top-up amount is ₹${MIN_WALLET_TOPUP}.`);
        }

        const pseudoBookingId = `MWALLET_${req.merchantId}_${Date.now()}`;
        const paymentInitiation = await initiatePayment(
            req.merchantId,
            pseudoBookingId,
            amount,
            'INR',
            { gstPercent: WALLET_GST_PERCENT }  // ← apply 18% GST
        );

        if (!paymentInitiation.status) {
            return responseHelper.badRequest(res, paymentInitiation.message);
        }

        return responseHelper.success(res, 'Wallet top-up initiated successfully', {
            payment_session_id: paymentInitiation.data.gatewayResponse?.payment_session_id || paymentInitiation.data.gatewayOrderId,
            gatewayOrderId: paymentInitiation.data.gatewayOrderId,
            transactionId: pseudoBookingId,
            gatewayCode: paymentInitiation.data.gatewayCode,
            gatewayKeyId: paymentInitiation.data.gatewayKeyId,
            environment: paymentInitiation.data.environment || 'sandbox',
            // Fare breakdown
            baseAmount: paymentInitiation.data.baseAmount,
            gstPercent: paymentInitiation.data.gstPercent,
            gstAmount: paymentInitiation.data.gstAmount,
            totalCharged: paymentInitiation.data.totalCharged,
            amount: paymentInitiation.data.amount,   // = totalCharged (what gateway will charge)
            currency: paymentInitiation.data.currency,
        });
    } catch (error) {
        console.error("initiateMerchantWalletFunds controller error:", error);
        return responseHelper.unknownError(res, error.message);
    }
};

export const verifyMerchantWalletFunds = async (req, res) => {
    try {
        const { transactionId } = req.body;

        if (!transactionId) {
            return responseHelper.badRequest(res, 'transactionId is required.');
        }

        const verification = await verifyPayment(req.merchantId, transactionId, req.body);

        if (!verification.status) {
            return responseHelper.badRequest(res, verification.message, verification.data);
        }

        // Fetch transaction to get amount + gst breakdown
        const gatewayOrderId = req.body.razorpay_order_id || req.body.orderId;
        const pTx = await prisma.paymentTransaction.findFirst({
            where: { gatewayOrderId, merchantId: req.merchantId }
        });

        if (!pTx) {
            return responseHelper.badRequest(res, 'Transaction record not found.');
        }

        // Only the BASE amount is credited to the wallet; GST is tax revenue
        const totalCharged = Number(pTx.amount);                         // what was charged to gateway
        const gstPercent = Number(pTx.gstPercent ?? 0);
        const gstAmount = Number(pTx.gstAmount ?? 0);
        const creditAmount = toRound2(totalCharged - gstAmount);         // base amount to credit

        // Add funds via transaction
        const result = await prisma.$transaction(async (tx) => {
            // 1. ATOMIC CLAIM: Only the single transaction that flips status from non-SUCCESS to SUCCESS wins!
            const claim = await tx.paymentTransaction.updateMany({
                where: {
                    id: pTx.id,
                    status: { not: 'SUCCESS' },
                },
                data: {
                    status: 'SUCCESS',
                    gatewayTransactionId: verification.data?.transactionId ? String(verification.data.transactionId) : (pTx.gatewayTransactionId || null),
                    responsePayload: verification.data?.gatewayResponse || undefined,
                }
            });

            const candidateRefs = [
                pTx.id,
                ...(pTx.gatewayOrderId ? [pTx.gatewayOrderId] : []),
                ...(pTx.gatewayTransactionId ? [pTx.gatewayTransactionId] : []),
                ...(verification.data?.transactionId ? [String(verification.data.transactionId)] : [])
            ];

            const existingWT = await tx.merchantWalletTransaction.findFirst({
                where: { referenceId: { in: candidateRefs } }
            });

            let wallet = await tx.merchantWallet.findUnique({
                where: { merchantId: req.merchantId },
            });

            if ((claim.count === 0 || existingWT) && wallet) {
                // Already credited by webhook or earlier verify! Return current wallet state
                return {
                    walletId: wallet.id,
                    newBalance: Number(wallet.balance),
                    totalSpent: Number(wallet.totalSpent),
                    baseAmount: creditAmount,
                    gstPercent,
                    gstAmount,
                    totalCharged,
                    rechargeDate: wallet.lastRechargeAt,
                    transactionId: existingWT?.id || pTx.id,
                };
            }

            if (!wallet) {
                wallet = await tx.merchantWallet.create({
                    data: {
                        merchantId: req.merchantId,
                        balance: creditAmount,
                        lastRechargeAt: new Date(),
                    },
                });
            } else {
                wallet = await tx.merchantWallet.update({
                    where: { merchantId: req.merchantId },
                    data: {
                        balance: { increment: creditAmount },
                        lastRechargeAt: new Date(),
                    },
                });
            }

            const wTx = await tx.merchantWalletTransaction.create({
                data: {
                    merchantWalletId: wallet.id,
                    amount: creditAmount,          // base credited
                    type: "CREDIT_RECHARGE",
                    status: "COMPLETED",
                    description: `Wallet top-up via Payment Gateway (incl. ${gstPercent}% GST)`,
                    referenceId: pTx.id,
                    gstPercent,
                    gstAmount,
                    totalCharged,                  // full gateway charge recorded for audit
                },
            });

            return {
                walletId: wallet.id,
                newBalance: Number(wallet.balance),
                totalSpent: Number(wallet.totalSpent),
                baseAmount: creditAmount,
                gstPercent,
                gstAmount,
                totalCharged,
                rechargeDate: wallet.lastRechargeAt,
                transactionId: wTx.id,
            };
        }, { maxWait: 10000, timeout: 30000 });

        return responseHelper.success(res, 'Funds added to wallet successfully', result);
    } catch (error) {
        console.error("verifyMerchantWalletFunds controller error:", error);
        return responseHelper.unknownError(res, error.message);
    }
};

export const getMerchantWalletTransactions = async (req, res) => {
    try {
        const result = await getMerchantWalletTransactionsHelper(req.query, req.merchantId);
        if (!result.status) {
            return responseHelper.badRequest(res, result.message, result.data);
        }
        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        console.error("getMerchantWalletTransactions controller error:", error);
        return responseHelper.unknownError(res, error.message);
    }
};

export const updateMerchantWalletSettings = async (req, res) => {
    try {
        const result = await updateMerchantWalletSettingsHelper(req.merchantId, req.body);
        if (!result.status) {
            return responseHelper.badRequest(res, result.message, result.data);
        }
        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        console.error("updateMerchantWalletSettings controller error:", error);
        return responseHelper.unknownError(res, error.message);
    }
};

export const getMerchantWalletAutoPayStatus = async (req, res) => {
    try {
        const result = await getMerchantWalletAutoPayStatusHelper(req.merchantId);
        if (!result.status) {
            return responseHelper.badRequest(res, result.message, result.data);
        }
        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        console.error("getMerchantWalletAutoPayStatus controller error:", error);
        return responseHelper.unknownError(res, error.message);
    }
};

export const initiateWalletAutoPayMandate = async (req, res) => {
    try {
        const result = await initiateWalletAutoPayMandateHelper(req.merchantId, req.body);
        if (!result.status) {
            return responseHelper.badRequest(res, result.message, result.data);
        }
        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        console.error("initiateWalletAutoPayMandate controller error:", error);
        return responseHelper.unknownError(res, error.message);
    }
};

export const verifyWalletAutoPayMandate = async (req, res) => {
    try {
        const result = await verifyWalletAutoPayMandateHelper(req.merchantId, req.body);
        if (!result.status) {
            return responseHelper.badRequest(res, result.message, result.data);
        }
        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        console.error("verifyWalletAutoPayMandate controller error:", error);
        return responseHelper.unknownError(res, error.message);
    }
};

export const disableWalletAutoPayMandate = async (req, res) => {
    try {
        const result = await disableWalletAutoPayMandateHelper(req.merchantId);
        if (!result.status) {
            return responseHelper.badRequest(res, result.message, result.data);
        }
        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        console.error("disableWalletAutoPayMandate controller error:", error);
        return responseHelper.unknownError(res, error.message);
    }
};

export const handleWalletRazorpayWebhook = async (req, res) => {
    try {
        const signature = req.headers["x-razorpay-signature"];
        const rawPayload = req.rawBody ? req.rawBody.toString("utf8") : req.body;
        const result = await processWalletRazorpayWebhookHelper(rawPayload, signature, req.headers);
        if (!result.status) {
            return responseHelper.badRequest(res, result.message, result.data);
        }
        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        console.error("handleWalletRazorpayWebhook controller error:", error);
        return responseHelper.unknownError(res, error.message);
    }
};
