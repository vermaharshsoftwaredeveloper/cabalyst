import prisma from '../../../config/db.js';
import { returnFormatter } from '../../../formatters/common.formatter.js';
import { toRound2 } from '../../../utils/currency.js';
import RazorpayGateway from '../../../services/payment/gateways/razorpay.gateway.js';
import { MIN_WALLET_TOPUP } from './merchantWallet.helper.js';

const WALLET_GST_PERCENT = 18;
const MIN_WALLET_TOPUP_BASE = MIN_WALLET_TOPUP;
const AUTO_TOPUP_COOLDOWN_MS = 60 * 1000;

/**
 * Resolves platform Razorpay credentials and instantiates RazorpayGateway.
 * @returns {Promise<{ gateway: RazorpayGateway, keyId: string, razorpayGatewayRow: Object|null }>}
 */
export const getWalletRazorpayGateway = async () => {
    let keyId = process.env.RAZORPAY_KEY_ID;
    let keySecret = process.env.RAZORPAY_KEY_SECRET;
    let webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;

    if (!keyId || !keySecret) {
        const adminSetting = await prisma.adminSetting.findFirst().catch(() => null);
        if (adminSetting?.razorpayKeyId && adminSetting?.razorpayKeySecret) {
            keyId = adminSetting.razorpayKeyId;
            keySecret = adminSetting.razorpayKeySecret;
        }
    }

    keyId = keyId ? String(keyId).trim() : 'rzp_test_PlatformWalletKey';
    keySecret = keySecret ? String(keySecret).trim() : 'PlatformWalletSecret';
    webhookSecret = webhookSecret ? String(webhookSecret).trim() : 'PlatformWalletSecret';

    const gateway = new RazorpayGateway({ keyId, keySecret, webhookSecret });
    let razorpayGatewayRow = await prisma.paymentGateway.findUnique({ where: { code: 'razorpay' } }).catch(() => null);
    if (!razorpayGatewayRow) {
        razorpayGatewayRow = await prisma.paymentGateway.findFirst().catch(() => null);
    }

    return { gateway, keyId, razorpayGatewayRow };
};

/**
 * Shared atomic wallet credit helper for both manual mandate setup and auto-top-up webhooks.
 * Uses status claim + referenceId deduplication so a payment can never credit twice.
 */
const creditMerchantWalletFromPaymentTx = async (tx, { merchantId, pTx, razorpayPaymentId = null, responsePayload = null, mandateUpdates = null, description }) => {
    const claim = await tx.paymentTransaction.updateMany({
        where: {
            id: pTx.id,
            status: { not: 'SUCCESS' },
        },
        data: {
            status: 'SUCCESS',
            gatewayTransactionId: razorpayPaymentId ? String(razorpayPaymentId) : (pTx.gatewayTransactionId || null),
            ...(responsePayload ? { responsePayload } : {}),
        },
    });

    const candidateRefs = [
        pTx.id,
        ...(pTx.gatewayOrderId ? [pTx.gatewayOrderId] : []),
        ...(pTx.gatewayTransactionId ? [pTx.gatewayTransactionId] : []),
        ...(razorpayPaymentId ? [String(razorpayPaymentId)] : []),
    ];

    const existingWT = await tx.merchantWalletTransaction.findFirst({
        where: { referenceId: { in: candidateRefs } },
    });

    const totalCharged = Number(pTx.amount || 0);
    const gstAmount = Number(pTx.gstAmount || 0);
    const baseAmount = toRound2(totalCharged - gstAmount);

    let wallet = await tx.merchantWallet.findUnique({ where: { merchantId } });

    if ((claim.count === 0 || existingWT) && wallet) {
        if (mandateUpdates) {
            wallet = await tx.merchantWallet.update({
                where: { merchantId },
                data: mandateUpdates,
            });
        }
        return { wallet, baseAmount, gstAmount, totalCharged, alreadyCredited: true, transactionId: existingWT?.id || pTx.id };
    }

    if (!wallet) {
        wallet = await tx.merchantWallet.create({
            data: {
                merchantId,
                balance: baseAmount,
                lastRechargeAt: new Date(),
                ...(mandateUpdates || {}),
            },
        });
    } else {
        wallet = await tx.merchantWallet.update({
            where: { merchantId },
            data: {
                balance: { increment: baseAmount },
                lastRechargeAt: new Date(),
                ...(mandateUpdates || {}),
            },
        });
    }

    const wTx = await tx.merchantWalletTransaction.create({
        data: {
            merchantWalletId: wallet.id,
            amount: baseAmount,
            type: 'CREDIT_RECHARGE',
            status: 'COMPLETED',
            description: description || `Wallet top-up via Razorpay (incl. ${Number(pTx.gstPercent || WALLET_GST_PERCENT)}% GST)`,
            referenceId: pTx.id,
            gstPercent: Number(pTx.gstPercent || 0),
            gstAmount,
            totalCharged,
        },
    });

    return { wallet, baseAmount, gstAmount, totalCharged, alreadyCredited: false, transactionId: wTx.id };
};

/**
 * Update merchant minimum wallet balance threshold and auto-recharge amount.
 */
export const updateMerchantWalletSettingsHelper = async (merchantId, body = {}) => {
    try {
        const minWalletBalance = body.minWalletBalance !== undefined ? Number(body.minWalletBalance) : undefined;
        const autoRechargeAmount = body.autoRechargeAmount !== undefined ? Number(body.autoRechargeAmount) : undefined;

        if (minWalletBalance === undefined || isNaN(minWalletBalance) || minWalletBalance < 0) {
            return returnFormatter(false, 'minWalletBalance must be a non-negative number.');
        }

        if (autoRechargeAmount !== undefined) {
            if (isNaN(autoRechargeAmount) || autoRechargeAmount < 0) {
                return returnFormatter(false, 'autoRechargeAmount must be a non-negative number.');
            }
            if (autoRechargeAmount > 0 && autoRechargeAmount < MIN_WALLET_TOPUP_BASE) {
                return returnFormatter(false, `autoRechargeAmount must be at least ₹${MIN_WALLET_TOPUP_BASE} when enabled.`);
            }
        }

        const updateData = {
            minWalletBalance: toRound2(minWalletBalance),
            ...(autoRechargeAmount !== undefined ? { autoRechargeAmount: toRound2(autoRechargeAmount) } : {}),
        };

        const wallet = await prisma.merchantWallet.upsert({
            where: { merchantId },
            create: {
                merchantId,
                balance: 0,
                ...updateData,
            },
            update: updateData,
        });

        const currentBalance = Number(wallet.balance);
        const minBal = Number(wallet.minWalletBalance);

        return returnFormatter(true, 'Wallet threshold and auto-recharge settings updated successfully.', {
            walletId: wallet.id,
            currentBalance,
            minWalletBalance: minBal,
            autoRechargeAmount: Number(wallet.autoRechargeAmount),
            autoPayEnabled: Boolean(wallet.autoPayEnabled),
            isLowBalance: currentBalance < minBal,
        });
    } catch (error) {
        console.error('updateMerchantWalletSettingsHelper error:', error);
        return returnFormatter(false, 'Failed to update wallet settings.', error.message);
    }
};

/**
 * Fetch merchant wallet Auto-Pay mandate status and thresholds.
 */
export const getMerchantWalletAutoPayStatusHelper = async (merchantId) => {
    try {
        let wallet = await prisma.merchantWallet.findUnique({ where: { merchantId } });
        if (!wallet) {
            wallet = await prisma.merchantWallet.create({
                data: { merchantId, balance: 0 },
            });
        }

        return returnFormatter(true, 'Wallet auto-pay settings fetched successfully.', {
            walletId: wallet.id,
            currentBalance: Number(wallet.balance),
            minWalletBalance: Number(wallet.minWalletBalance),
            autoRechargeAmount: Number(wallet.autoRechargeAmount),
            autoPayEnabled: Boolean(wallet.autoPayEnabled),
            autoPayMethod: wallet.autoPayMethod || null,
            hasActiveMandate: Boolean(wallet.autoPayEnabled && wallet.razorpayMandateTokenId),
            lastAutoTopupAttemptAt: wallet.lastAutoTopupAttemptAt || null,
        });
    } catch (error) {
        console.error('getMerchantWalletAutoPayStatusHelper error:', error);
        return returnFormatter(false, 'Failed to fetch wallet auto-pay status.', error.message);
    }
};

/**
 * Initiate Razorpay Wallet Auto-Pay Mandate authorization order.
 */
export const initiateWalletAutoPayMandateHelper = async (merchantId, body = {}) => {
    try {
        const minWalletBalance = Number(body.minWalletBalance ?? -1);
        const autoRechargeAmount = Number(body.autoRechargeAmount ?? 0);
        const initialTopupAmount = body.initialTopupAmount !== undefined ? Number(body.initialTopupAmount) : autoRechargeAmount;

        if (isNaN(minWalletBalance) || minWalletBalance < 0) {
            return returnFormatter(false, 'minWalletBalance is required and must be >= 0.');
        }
        if (isNaN(autoRechargeAmount) || autoRechargeAmount < MIN_WALLET_TOPUP_BASE) {
            return returnFormatter(false, `autoRechargeAmount is required and must be at least ₹${MIN_WALLET_TOPUP_BASE}.`);
        }
        if (isNaN(initialTopupAmount) || initialTopupAmount < MIN_WALLET_TOPUP_BASE) {
            return returnFormatter(false, `initialTopupAmount must be at least ₹${MIN_WALLET_TOPUP_BASE}.`);
        }

        const merchant = await prisma.merchant.findUnique({
            where: { merchantId, isDeleted: false },
            select: { merchantId: true, legalName: true, name: true, email: true, phoneNo: true, razorpayCustomerId: true },
        });
        if (!merchant) {
            return returnFormatter(false, 'Merchant not found.');
        }

        const { gateway, keyId, razorpayGatewayRow } = await getWalletRazorpayGateway();

        // Ensure Razorpay Customer ID exists on Merchant
        let customerId = merchant.razorpayCustomerId;
        if (!customerId) {
            const customer = await gateway.createCustomer({
                name: merchant.legalName || merchant.name || 'Merchant Partner',
                email: merchant.email,
                contact: merchant.phoneNo,
                notes: { merchantId },
            });
            customerId = customer?.id || null;
            if (customerId) {
                await prisma.merchant.update({
                    where: { merchantId },
                    data: { razorpayCustomerId: customerId },
                });
            }
        }

        if (!customerId) {
            return returnFormatter(false, 'Failed to create or resolve Razorpay customer for mandate registration.');
        }

        const baseAmount = toRound2(initialTopupAmount);
        const gstAmount = toRound2((baseAmount * WALLET_GST_PERCENT) / 100);
        const totalCharged = toRound2(baseAmount + gstAmount);
        const amountInPaise = Math.round(totalCharged * 100);
        const transactionId = `MWALLET_MANDATE_${merchantId.slice(0, 8)}_${Date.now()}`;

        const rzpOrder = await gateway.createOrder(totalCharged, 'INR', transactionId, {
            merchantId,
            customerId,
        });

        if (razorpayGatewayRow) {
            await prisma.paymentTransaction.create({
                data: {
                    merchantId,
                    bookingId: null,
                    gatewayId: razorpayGatewayRow.id,
                    gatewayOrderId: rzpOrder.id,
                    amount: totalCharged,
                    currency: 'INR',
                    gstPercent: WALLET_GST_PERCENT,
                    gstAmount,
                    status: 'PENDING',
                    requestPayload: {
                        path: 'MWALLET_MANDATE',
                        transactionId,
                        minWalletBalance: toRound2(minWalletBalance),
                        autoRechargeAmount: toRound2(autoRechargeAmount),
                        baseAmount,
                        customerId,
                    },
                },
            });
        }

        return returnFormatter(true, 'Wallet Auto-Pay mandate registration initiated successfully.', {
            gatewayOrderId: rzpOrder.id,
            transactionId,
            razorpayCustomerId: customerId,
            recurring: true,
            gatewayCode: 'razorpay',
            gatewayKeyId: keyId,
            baseAmount,
            gstPercent: WALLET_GST_PERCENT,
            gstAmount,
            totalCharged,
            amountInPaise,
            currency: 'INR',
            minWalletBalance: toRound2(minWalletBalance),
            autoRechargeAmount: toRound2(autoRechargeAmount),
        });
    } catch (error) {
        console.error('initiateWalletAutoPayMandateHelper error:', error);
        return returnFormatter(false, error.message || 'Failed to initiate wallet Auto-Pay mandate.');
    }
};

/**
 * Verify Razorpay mandate authorization order, save recurring token, and credit initial top-up.
 */
export const verifyWalletAutoPayMandateHelper = async (merchantId, body = {}) => {
    try {
        const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = body;
        if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
            return returnFormatter(false, 'razorpay_order_id, razorpay_payment_id, and razorpay_signature are required.');
        }

        const { gateway } = await getWalletRazorpayGateway();
        const verification = await gateway.verifyPayment({ razorpay_order_id, razorpay_payment_id, razorpay_signature });
        if (!verification.success) {
            return returnFormatter(false, verification.message || 'Razorpay signature verification failed.');
        }

        const pTx = await prisma.paymentTransaction.findFirst({
            where: { merchantId, gatewayOrderId: razorpay_order_id },
        });
        if (!pTx) {
            return returnFormatter(false, 'Mandate initiation transaction record not found.');
        }

        const merchant = await prisma.merchant.findUnique({
            where: { merchantId },
            select: { razorpayCustomerId: true },
        });

        const reqMeta = pTx.requestPayload && typeof pTx.requestPayload === 'object' ? pTx.requestPayload : {};
        const customerId = reqMeta.customerId || merchant?.razorpayCustomerId;

        // Fetch Razorpay payment details + customer tokens to extract recurring token_id
        const paymentDetails = await gateway.getPaymentDetails(razorpay_payment_id);
        let tokenId = paymentDetails?.token_id || null;
        let autoPayMethod = paymentDetails?.method || null;

        if (!tokenId && customerId) {
            const tokens = await gateway.getCustomerTokens(customerId).catch(() => []);
            const confirmed = tokens.find(t => t.recurring_details?.status === 'confirmed' || t.recurring) || tokens[0];
            if (confirmed) {
                tokenId = confirmed.id;
                autoPayMethod = autoPayMethod || confirmed.method || null;
            }
        }

        if (!tokenId) {
            return returnFormatter(
                false,
                'Razorpay did not return a recurring mandate token for this payment. Please complete authorization with a recurring-enabled method (UPI AutoPay / e-Mandate / Card SI).'
            );
        }

        const minWalletBalance = reqMeta.minWalletBalance !== undefined ? Number(reqMeta.minWalletBalance) : Number(body.minWalletBalance ?? 0);
        const autoRechargeAmount = reqMeta.autoRechargeAmount !== undefined ? Number(reqMeta.autoRechargeAmount) : Number(body.autoRechargeAmount ?? MIN_WALLET_TOPUP_BASE);

        const creditResult = await prisma.$transaction(async (tx) => {
            return creditMerchantWalletFromPaymentTx(tx, {
                merchantId,
                pTx,
                razorpayPaymentId: razorpay_payment_id,
                responsePayload: { ...body, tokenId, autoPayMethod },
                description: `Wallet Auto-Pay Mandate Initial Top-up (incl. ${Number(pTx.gstPercent || WALLET_GST_PERCENT)}% GST)`,
                mandateUpdates: {
                    minWalletBalance: toRound2(minWalletBalance),
                    autoRechargeAmount: toRound2(autoRechargeAmount),
                    autoPayEnabled: true,
                    razorpayMandateTokenId: tokenId,
                    autoPayMethod,
                },
            });
        }, { maxWait: 10000, timeout: 30000 });

        return returnFormatter(true, 'Wallet Auto-Pay mandate verified and activated successfully.', {
            walletId: creditResult.wallet.id,
            newBalance: Number(creditResult.wallet.balance),
            minWalletBalance: Number(creditResult.wallet.minWalletBalance),
            autoRechargeAmount: Number(creditResult.wallet.autoRechargeAmount),
            autoPayEnabled: true,
            autoPayMethod: creditResult.wallet.autoPayMethod,
            mandateTokenSaved: true,
        });
    } catch (error) {
        console.error('verifyWalletAutoPayMandateHelper error:', error);
        return returnFormatter(false, error.message || 'Failed to verify wallet Auto-Pay mandate.');
    }
};

/**
 * Disable and revoke wallet Auto-Pay mandate.
 */
export const disableWalletAutoPayMandateHelper = async (merchantId) => {
    try {
        const wallet = await prisma.merchantWallet.findUnique({ where: { merchantId } });
        if (!wallet) {
            return returnFormatter(false, 'Merchant wallet not found.');
        }

        const existingTokenId = wallet.razorpayMandateTokenId;
        if (existingTokenId) {
            const merchant = await prisma.merchant.findUnique({
                where: { merchantId },
                select: { razorpayCustomerId: true },
            });
            if (merchant?.razorpayCustomerId) {
                const { gateway } = await getWalletRazorpayGateway();
                await gateway.deleteToken(merchant.razorpayCustomerId, existingTokenId).catch(() => null);
            }
        }

        const updated = await prisma.merchantWallet.update({
            where: { merchantId },
            data: {
                autoPayEnabled: false,
                razorpayMandateTokenId: null,
                autoPayMethod: null,
            },
        });

        return returnFormatter(true, 'Wallet Auto-Pay mandate disabled and removed successfully.', {
            walletId: updated.id,
            autoPayEnabled: false,
        });
    } catch (error) {
        console.error('disableWalletAutoPayMandateHelper error:', error);
        return returnFormatter(false, 'Failed to disable wallet Auto-Pay mandate.', error.message);
    }
};

/**
 * Checks if merchant wallet dropped below minWalletBalance and executes S2S Razorpay recurring auto-top-up.
 * Safe against concurrent duplicate triggers via lastAutoTopupAttemptAt cooldown and pending transaction check.
 */
export const checkAndTriggerWalletAutoTopup = async (merchantId) => {
    try {
        if (!merchantId) return { triggered: false, reason: 'No merchantId' };

        const [merchant, wallet] = await Promise.all([
            prisma.merchant.findUnique({
                where: { merchantId, isDeleted: false },
                select: { merchantId: true, email: true, phoneNo: true, razorpayCustomerId: true },
            }),
            prisma.merchantWallet.findUnique({ where: { merchantId } }),
        ]);

        if (!merchant || !wallet) return { triggered: false, reason: 'Merchant or wallet missing' };
        if (!wallet.autoPayEnabled || !wallet.razorpayMandateTokenId || !merchant.razorpayCustomerId) {
            return { triggered: false, reason: 'Auto-Pay mandate not active' };
        }

        const currentBalance = Number(wallet.balance || 0);
        const minBalance = Number(wallet.minWalletBalance || 0);
        if (minBalance <= 0 || currentBalance >= minBalance) {
            return { triggered: false, reason: 'Balance above threshold' };
        }

        // Anti-duplicate cooldown & pending charge check
        if (wallet.lastAutoTopupAttemptAt && (Date.now() - wallet.lastAutoTopupAttemptAt.getTime()) < AUTO_TOPUP_COOLDOWN_MS) {
            return { triggered: false, reason: 'Auto-top-up cooldown active' };
        }

        const recentPending = await prisma.paymentTransaction.findFirst({
            where: {
                merchantId,
                status: 'PENDING',
                createdAt: { gte: new Date(Date.now() - 15 * 60 * 1000) },
                requestPayload: { path: ['path'], equals: 'MWALLET_AUTO' },
            },
        });
        if (recentPending) {
            return { triggered: false, reason: 'Pending auto-top-up already exists' };
        }

        // Atomic cooldown stamp so concurrent requests don't double-fire
        const stamp = await prisma.merchantWallet.updateMany({
            where: {
                id: wallet.id,
                OR: [
                    { lastAutoTopupAttemptAt: null },
                    { lastAutoTopupAttemptAt: { lt: new Date(Date.now() - AUTO_TOPUP_COOLDOWN_MS) } },
                ],
            },
            data: { lastAutoTopupAttemptAt: new Date() },
        });
        if (stamp.count === 0) {
            return { triggered: false, reason: 'Concurrent auto-top-up locked' };
        }

        const shortfall = Math.max(0, minBalance - currentBalance);
        const configuredRecharge = Number(wallet.autoRechargeAmount || 0);
        const baseAmount = toRound2(Math.max(configuredRecharge, shortfall, MIN_WALLET_TOPUP_BASE));
        const gstAmount = toRound2((baseAmount * WALLET_GST_PERCENT) / 100);
        const totalCharged = toRound2(baseAmount + gstAmount);
        const transactionId = `MWALLET_AUTO_${merchantId.slice(0, 8)}_${Date.now()}`;

        const { gateway, razorpayGatewayRow } = await getWalletRazorpayGateway();
        const rzpOrder = await gateway.createOrder(totalCharged, 'INR', transactionId, {
            merchantId,
            customerId: merchant.razorpayCustomerId,
        });

        let pTx = null;
        if (razorpayGatewayRow) {
            pTx = await prisma.paymentTransaction.create({
                data: {
                    merchantId,
                    bookingId: null,
                    gatewayId: razorpayGatewayRow.id,
                    gatewayOrderId: rzpOrder.id,
                    amount: totalCharged,
                    currency: 'INR',
                    gstPercent: WALLET_GST_PERCENT,
                    gstAmount,
                    status: 'PENDING',
                    requestPayload: {
                        path: 'MWALLET_AUTO',
                        transactionId,
                        baseAmount,
                        previousBalance: currentBalance,
                        minWalletBalance: minBalance,
                    },
                },
            });
        }

        // Trigger recurring debit using saved mandate token
        const cleanContact = (merchant.phoneNo || '9999999999').replace(/\D/g, '').slice(-10) || '9999999999';
        const recRes = await gateway.client.post('/payments/create/recurring', {
            email: merchant.email || `merchant_${merchantId.slice(0, 8)}@rideswift.com`,
            contact: cleanContact,
            amount: Math.round(totalCharged * 100),
            currency: 'INR',
            order_id: rzpOrder.id,
            customer_id: merchant.razorpayCustomerId,
            token: wallet.razorpayMandateTokenId,
            recurring: true,
            description: `Auto-Topup to maintain ₹${minBalance} minimum wallet balance`,
        });

        const rzpPaymentId = recRes.data?.razorpay_payment_id || recRes.data?.id || null;
        let capturedNow = recRes.data?.status === 'captured';
        if (!capturedNow && rzpPaymentId) {
            const pDetails = await gateway.getPaymentDetails(rzpPaymentId);
            capturedNow = pDetails?.status === 'captured';
        }

        if (capturedNow && pTx) {
            const credited = await prisma.$transaction(async (tx) => {
                return creditMerchantWalletFromPaymentTx(tx, {
                    merchantId,
                    pTx,
                    razorpayPaymentId: rzpPaymentId,
                    responsePayload: recRes.data,
                    description: `Auto-Topup via Mandate (incl. ${WALLET_GST_PERCENT}% GST)`,
                });
            }, { maxWait: 10000, timeout: 30000 });

            console.log(`[WalletAutoPay] Auto-topped up ₹${baseAmount} for merchant ${merchantId}. New balance: ₹${credited.wallet.balance}`);
            return { triggered: true, settled: true, orderId: rzpOrder.id, paymentId: rzpPaymentId, baseAmount, newBalance: Number(credited.wallet.balance) };
        }

        console.log(`[WalletAutoPay] Initiated async recurring debit ${rzpOrder.id} (payment ${rzpPaymentId}) for merchant ${merchantId}`);
        return { triggered: true, settled: false, orderId: rzpOrder.id, paymentId: rzpPaymentId, baseAmount };
    } catch (error) {
        console.error(`[WalletAutoPay] Error during auto-top-up for merchant ${merchantId}:`, error.response?.data || error.message);
        return { triggered: false, error: error.response?.data?.error?.description || error.message };
    }
};

/**
 * Razorpay Webhook handler for Wallet Auto-Topup & Mandate captures.
 */
export const processWalletRazorpayWebhookHelper = async (rawPayload, signature, headers = {}) => {
    try {
        if (!signature) {
            return returnFormatter(false, 'Missing x-razorpay-signature header.');
        }

        const { gateway } = await getWalletRazorpayGateway();
        const verified = await gateway.verifyWebhook(rawPayload, signature, headers);
        if (!verified.verified) {
            return returnFormatter(false, verified.message || 'Webhook signature verification failed.');
        }

        const event = verified.rawPayload;
        const eventType = event.event;
        const paymentEntity = event.payload?.payment?.entity;

        if (eventType === 'payment.captured' || eventType === 'order.paid') {
            const gatewayOrderId = paymentEntity?.order_id || event.payload?.order?.entity?.id;
            const gatewayPaymentId = paymentEntity?.id || null;

            if (!gatewayOrderId) {
                return returnFormatter(true, 'Webhook acknowledged (no order_id).');
            }

            const pTx = await prisma.paymentTransaction.findFirst({
                where: { gatewayOrderId },
            });

            const txPath = pTx?.requestPayload?.path;
            if (!pTx || !['MWALLET_AUTO', 'MWALLET_MANDATE'].includes(txPath)) {
                return returnFormatter(true, 'Webhook acknowledged (not a wallet auto-pay transaction).');
            }

            const mandateUpdates = {};
            if (txPath === 'MWALLET_MANDATE' && paymentEntity?.token_id) {
                mandateUpdates.autoPayEnabled = true;
                mandateUpdates.razorpayMandateTokenId = paymentEntity.token_id;
                mandateUpdates.autoPayMethod = paymentEntity.method || null;
                if (pTx.requestPayload.minWalletBalance !== undefined) {
                    mandateUpdates.minWalletBalance = toRound2(pTx.requestPayload.minWalletBalance);
                }
                if (pTx.requestPayload.autoRechargeAmount !== undefined) {
                    mandateUpdates.autoRechargeAmount = toRound2(pTx.requestPayload.autoRechargeAmount);
                }
            }

            await prisma.$transaction(async (tx) => {
                await creditMerchantWalletFromPaymentTx(tx, {
                    merchantId: pTx.merchantId,
                    pTx,
                    razorpayPaymentId: gatewayPaymentId,
                    responsePayload: event,
                    mandateUpdates: Object.keys(mandateUpdates).length > 0 ? mandateUpdates : null,
                    description: `Wallet Auto-Topup via Razorpay Webhook (incl. ${Number(pTx.gstPercent || WALLET_GST_PERCENT)}% GST)`,
                });
            }, { maxWait: 10000, timeout: 30000 });

            return returnFormatter(true, 'Wallet webhook payment captured and credited.');
        }

        if (eventType === 'payment.failed') {
            const gatewayOrderId = paymentEntity?.order_id;
            if (gatewayOrderId) {
                await prisma.paymentTransaction.updateMany({
                    where: { gatewayOrderId, status: 'PENDING' },
                    data: { status: 'FAILED', responsePayload: event },
                });
            }
            return returnFormatter(true, 'Wallet payment failure logged.');
        }

        return returnFormatter(true, `Wallet webhook event ${eventType} acknowledged.`);
    } catch (error) {
        console.error('processWalletRazorpayWebhookHelper error:', error);
        return returnFormatter(false, `Webhook error: ${error.message}`);
    }
};

