import prisma from '../../config/db.js';
import { Role } from '@prisma/client';
import { decrypt } from '../../utils/crypto.js';
import PaymentFactory from './paymentFactory.js';
import { returnFormatter } from '../../formatters/common.formatter.js';
import { toRound2 } from '../../utils/currency.js';
import { sendPushNotification } from '../pushNotification.service.js';
import { settleBookingCommission } from '../../helper/common/settlement/platformSettlement.helper.js';

const PLATFORM_RAZORPAY_CONFIG = {
    gateway: { code: 'razorpay', id: null },
    credentials: {
        keyId: process.env.RAZORPAY_KEY_ID || 'rzp_test_PlatformWalletKey',
        keySecret: process.env.RAZORPAY_KEY_SECRET || 'PlatformWalletSecret',
        webhookSecret: process.env.RAZORPAY_WEBHOOK_SECRET || 'PlatformWalletSecret'
    }
};

// In-memory cache to map Cashfree paymentSessionId and customerId to setup orderId
const cashfreeSetupSessionMap = new Map();

/**
 * Initiate booking payment session with the merchant's configured gateway.
 * @param {string} merchantId
 * @param {string} bookingId
 * @param {number} rawAmount - base amount (before GST)
 * @param {string} currency
 * @param {{ gstPercent: number } | null} gstOptions - GST config; only applied for MWALLET_ top-ups
 */
export const initiatePayment = async (merchantId, bookingId, rawAmount, currency = 'INR', gstOptions = null, extraMetadata = {}) => {
    try {
        const isPlatformWallet = bookingId && bookingId.startsWith('MWALLET_');
        const isUserWallet = bookingId && bookingId.startsWith('WALLET_');
        const isWallet = isPlatformWallet || isUserWallet;

        // ── GST calculation (wallet top-ups only) ──────────────────────────────────
        const gstPercent = isWallet && gstOptions?.gstPercent != null ? Number(gstOptions.gstPercent) : 0;
        const baseAmount = toRound2(rawAmount);
        const gstAmount = toRound2(baseAmount * gstPercent / 100);
        const totalCharged = toRound2(baseAmount + gstAmount);
        // Gateway is always charged the full amount (base + GST for wallet; raw fare for bookings)
        const chargeAmount = isWallet ? totalCharged : baseAmount;

        let config, credentials;

        if (isPlatformWallet) {
            const razorpayGateway = await prisma.paymentGateway.findUnique({ where: { code: 'razorpay' } });
            if (!razorpayGateway) {
                return returnFormatter(false, 'Razorpay gateway is not seeded in the database.', null);
            }
            config = {
                gateway: { code: 'razorpay', id: razorpayGateway.id }
            };
            credentials = PLATFORM_RAZORPAY_CONFIG.credentials;
        } else {
            const preferredGateway = (extraMetadata?.gatewayCode || extraMetadata?.savedPaymentMethod?.gatewayCode)?.toLowerCase();
            if (preferredGateway) {
                config = await prisma.merchantPaymentConfig.findFirst({
                    where: { merchantId, isActive: true, gateway: { code: preferredGateway } },
                    include: { gateway: true },
                });
            }

            if (!config) {
                config = await prisma.merchantPaymentConfig.findFirst({
                    where: { merchantId, isActive: true },
                    include: { gateway: true },
                });
            }

            if (!config) {
                return returnFormatter(false, 'Merchant has not configured any active payment gateway.', null);
            }

            if (preferredGateway && config.gateway.code.toLowerCase() !== preferredGateway) {
                return returnFormatter(
                    false,
                    `Selected payment method is registered with ${extraMetadata.savedPaymentMethod.gatewayCode}, but the merchant currently accepts payments via ${config.gateway.code.toUpperCase()}. Please select a ${config.gateway.code.toUpperCase()} payment method or add a new one.`,
                    null
                );
            }

            credentials = JSON.parse(decrypt(config.credentials));
        }

        // 3. Resolve gateway instance
        const gateway = PaymentFactory.getGateway(config.gateway.code, credentials);

        // 4. Create gateway order for chargeAmount (includes GST for wallet top-ups)
        const customerId = extraMetadata?.savedPaymentMethod?.gatewayCustomerId
            || extraMetadata?.customerId
            || extraMetadata?.customer_id
            || (extraMetadata?.userId ? (await prisma.savedPaymentMethod.findFirst({
                where: { userId: extraMetadata.userId, gatewayCode: config.gateway.code.toUpperCase(), isActive: true }
            }))?.gatewayCustomerId : null)
            || null;

        const metadata = { merchantId, bookingId, customerId, customer_id: customerId, ...extraMetadata };
        const gatewayOrder = await gateway.createOrder(chargeAmount, currency, bookingId, metadata);
        if (customerId && gatewayOrder && typeof gatewayOrder === 'object') {
            gatewayOrder.customer_id = customerId;
            gatewayOrder.customerId = customerId;
        }

        // 4b. S2S Direct Pay Session if saved instrument details are provided (Option 2)
        let s2sResult = null;
        if (typeof gateway.payOrderSession === 'function' && extraMetadata?.savedPaymentMethod) {
            const savedMethod = extraMetadata.savedPaymentMethod;
            const hasCvv = Boolean(extraMetadata.cvv);
            const isUpi = savedMethod.type === 'UPI' || Boolean(savedMethod.upiId);

            if (isUpi || hasCvv) {
                const sessionToken = gatewayOrder.paymentSessionId || gatewayOrder.payment_session_id || gatewayOrder.id || gatewayOrder.orderId;
                if (sessionToken) {
                    s2sResult = await gateway.payOrderSession(sessionToken, {
                        savedPaymentMethod: savedMethod,
                        cvv: extraMetadata.cvv,
                        amount: chargeAmount,
                        customerInfo: {
                            customerId,
                            email: extraMetadata?.email,
                            phoneNo: extraMetadata?.phoneNo,
                        }
                    });

                    if (s2sResult && !s2sResult.success) {
                        console.warn(`[initiatePayment] S2S direct payment session failed (${s2sResult.message || 'Error'}). Gracefully falling back to Drop-in checkout session.`);
                        s2sResult = null;
                    }
                }
            }
        }

        // Extract gateway order/session fields
        const gatewayOrderId = gatewayOrder.id || gatewayOrder.orderId || null;

        // 5. Log transaction attempt in DB (amount = what was charged to gateway)
        const transaction = await prisma.paymentTransaction.create({
            data: {
                merchantId,
                bookingId: isWallet ? null : bookingId,
                gatewayId: config.gateway.id,
                gatewayOrderId: gatewayOrderId,
                amount: Number(chargeAmount),
                currency,
                gstPercent: gstPercent,
                gstAmount: Number(gstAmount),
                status: 'PENDING',
                requestPayload: isWallet ? { ...gatewayOrder, pseudoBookingId: bookingId, s2s: s2sResult, ...extraMetadata } : { ...gatewayOrder, s2s: s2sResult },
            },
        });

        const rawEnv = credentials.environment
            || (credentials.keyId?.startsWith('rzp_live') ? 'production' : null)
            || (process.env.NODE_ENV === 'production' ? 'production' : 'sandbox');
        const environment = String(rawEnv).toLowerCase();

        return returnFormatter(true, 'Payment initiated successfully.', {
            transactionId: transaction.id,
            gatewayCode: config.gateway.code,
            gatewayOrderId: gatewayOrderId,
            customerId: customerId || gatewayOrder.customer_id || null,
            customer_id: customerId || gatewayOrder.customer_id || null,
            environment,
            // GST breakdown
            baseAmount: Number(baseAmount),
            gstPercent,
            gstAmount: Number(gstAmount),
            totalCharged: Number(chargeAmount),
            amount: Number(chargeAmount),      // alias — what the gateway will charge
            currency,
            gatewayResponse: gatewayOrder,
            gatewayKeyId: credentials.keyId || credentials.appId || null,
            s2s: s2sResult?.success ? {
                isS2S: true,
                action: s2sResult.action,
                paymentUrl: s2sResult.paymentUrl,
                cfPaymentId: s2sResult.cfPaymentId,
                paymentStatus: s2sResult.paymentStatus,
                paymentMethod: s2sResult.paymentMethod,
                channel: s2sResult.channel,
            } : null,
            gatewayConfig: {
                ...credentials,
                keySecret: undefined,
                secretKey: undefined,
                webhookSecret: undefined,
                salt: undefined
            },
        });
    } catch (error) {
        console.error('initiatePayment service error:', error);
        return returnFormatter(false, `Initiate payment failed: ${error.message}`, null);
    }
};

/**
 * Verify client payment completion.
 */
export const verifyPayment = async (merchantId, bookingId, payload) => {
    try {
        const isPlatformWallet = bookingId && bookingId.startsWith('MWALLET_');
        const isUserWallet = bookingId && bookingId.startsWith('WALLET_');
        const isWallet = isPlatformWallet || isUserWallet;

        let config, credentials;

        if (isPlatformWallet) {
            config = PLATFORM_RAZORPAY_CONFIG;
            credentials = PLATFORM_RAZORPAY_CONFIG.credentials;
        } else {
            config = await prisma.merchantPaymentConfig.findFirst({
                where: { merchantId, isActive: true },
                include: { gateway: true },
            });

            if (!config) {
                return returnFormatter(false, 'Merchant payment gateway configuration not found.', null);
            }
            credentials = JSON.parse(decrypt(config.credentials));
        }

        // 3. Resolve gateway instance and verify signature
        const gateway = PaymentFactory.getGateway(config.gateway.code, credentials);
        const verification = await gateway.verifyPayment(payload);

        // 4. Find the transaction
        const gatewayOrderId = payload.razorpay_order_id || payload.orderId || payload.order_id || payload.cf_order_id || null;
        const transaction = await prisma.paymentTransaction.findFirst({
            where: {
                ...(isWallet ? { bookingId: null } : { bookingId }),
                merchantId,
                ...(gatewayOrderId ? { gatewayOrderId } : {}),
            },
        });

        if (verification.success) {
            // For ride bookings, update payment transaction and booking status here.
            // For wallet top-ups, the status transition to SUCCESS is claimed atomically inside the wallet transaction.
            if (transaction && !isWallet) {
                await prisma.paymentTransaction.update({
                    where: { id: transaction.id },
                    data: {
                        status: 'SUCCESS',
                        gatewayTransactionId: verification.transactionId,
                        responsePayload: verification.gatewayResponse,
                    },
                });
            }

            // Fetch booking to check if advance payment needs update and dispatch
            if (!isWallet) {
                const booking = await prisma.booking.findUnique({ where: { bookingId } });

                const finalFare = Number(booking?.finalFare || booking?.fare || 0);
                const advanceAmount = Number(booking?.advanceAmount || 0);
                const isAdvancePending = booking && booking.advancePaymentStatus === 'PENDING';
                const remainingDue = Math.max(0, finalFare - (isAdvancePending ? advanceAmount : 0));

                const updateData = {
                    paymentTransactionId: verification.transactionId ? String(verification.transactionId) : null,
                };

                let shouldDispatch = false;
                if (isAdvancePending) {
                    updateData.advancePaymentStatus = 'PAID';
                    // If advance covers 100% of finalFare, mark full booking PAID; otherwise remain PENDING for remaining balance
                    updateData.paymentStatus = (remainingDue === 0 && finalFare > 0) ? 'PAID' : 'PENDING';
                    if (booking?.paymentMethod === 'CASH' && remainingDue > 0) {
                        updateData.cashCollectionStatus = 'PENDING';
                    }
                    if (!booking.isScheduled && ['SEARCHING', 'WAITING', 'SCHEDULED', 'PAYMENT_REQUIRED'].includes(booking.status)) {
                        updateData.status = 'SEARCHING';
                        shouldDispatch = true;
                    }
                    await prisma.booking.update({
                        where: { bookingId },
                        data: updateData,
                    });
                } else if (booking) {
                    updateData.paymentStatus = 'PAID';
                    updateData.paymentMethod = 'ONLINE';
                    updateData.cashCollectionStatus = null;
                    await prisma.$transaction(async (tx) => {
                        const updatedBooking = await tx.booking.update({
                            where: { bookingId },
                            data: updateData,
                        });
                        if (updatedBooking.status === 'COMPLETED' && updatedBooking.driverId) {
                            await settleBookingCommission(tx, updatedBooking, updatedBooking.pricingSnapshot?.revenue || null);
                        }
                    }, {
                        maxWait: 10000,
                        timeout: 30000,
                    });
                }

                if (shouldDispatch) {
                    const { dispatchBookingToDrivers } = await import('../../common/dispatch/bookingDispatch.helper.js');
                    await dispatchBookingToDrivers(booking.bookingId);
                }
            }

            return returnFormatter(true, 'Payment verified successfully.', {
                transactionId: verification.transactionId,
                gatewayResponse: verification.gatewayResponse,
            });
        } else {
            if (transaction) {
                await prisma.paymentTransaction.update({
                    where: { id: transaction.id },
                    data: {
                        status: 'FAILED',
                        responsePayload: verification,
                    },
                });
            }
            return returnFormatter(false, verification.message || 'Payment verification failed.', null);
        }
    } catch (error) {
        console.error('verifyPayment service error:', error);
        return returnFormatter(false, `Payment verification failed: ${error.message}`, null);
    }
};

/**
 * Process refund.
 */
export const refundPayment = async (merchantId, transactionId, amount, reason = '') => {
    try {
        // 1. Fetch transaction record
        const transaction = await prisma.paymentTransaction.findFirst({
            where: { id: transactionId, merchantId },
            include: { gateway: true },
        });

        if (!transaction) {
            return returnFormatter(false, 'Transaction record not found.', null);
        }

        if (transaction.status !== 'SUCCESS') {
            return returnFormatter(false, 'Only successful transactions can be refunded.', null);
        }

        // 2. Fetch config
        const config = await prisma.merchantPaymentConfig.findFirst({
            where: { merchantId, gatewayId: transaction.gatewayId },
        });

        if (!config) {
            return returnFormatter(false, 'Gateway credentials not found for this merchant.', null);
        }

        // 3. Decrypt credentials
        const credentials = JSON.parse(decrypt(config.credentials));

        // 4. Resolve gateway and execute refund
        const gateway = PaymentFactory.getGateway(transaction.gateway.code, credentials);
        const refundResult = await gateway.refund(transaction.gatewayTransactionId, amount, reason);

        if (refundResult.success) {
            // Update transaction status
            await prisma.paymentTransaction.update({
                where: { id: transactionId },
                data: {
                    status: 'REFUNDED',
                    responsePayload: {
                        ...((transaction.responsePayload && typeof transaction.responsePayload === 'object') ? transaction.responsePayload : {}),
                        refundDetails: refundResult.gatewayResponse,
                    },
                },
            });

            // Update associated booking refund details (if applicable)
            if (transaction.bookingId) {
                await prisma.booking.update({
                    where: { bookingId: transaction.bookingId },
                    data: { paymentStatus: 'REFUNDED' },
                });
            }

            return returnFormatter(true, 'Refund processed successfully.', {
                refundId: refundResult.refundId,
            });
        }

        return returnFormatter(false, 'Refund request failed.', null);
    } catch (error) {
        console.error('refundPayment service error:', error);
        return returnFormatter(false, `Refund failed: ${error.message}`, null);
    }
};

/**
 * Unified Webhook Handler
 * Identifies the merchant using metadata/ids, fetches credential webhook secret, verifies signature, and updates status.
 */
export const handleWebhook = async (gatewayCode, payload, signature, headers = {}) => {
    try {
        const parsedPayload = typeof payload === 'string' ? JSON.parse(payload) : payload;

        // 1. Find matching transaction using gateway payload identifiers
        let gatewayOrderId = null;
        let bookingId = null;

        if (gatewayCode === 'razorpay') {
            gatewayOrderId = parsedPayload.payload?.payment?.entity?.order_id || parsedPayload.payload?.order?.entity?.id || null;
            bookingId = parsedPayload.payload?.payment?.entity?.receipt
                || parsedPayload.payload?.order?.entity?.receipt
                || parsedPayload.payload?.payment?.entity?.notes?.bookingId
                || parsedPayload.payload?.order?.entity?.notes?.bookingId
                || null;
        } else if (gatewayCode === 'cashfree') {
            gatewayOrderId = parsedPayload.data?.order?.order_id || parsedPayload.orderId || parsedPayload.order_id || null;
            bookingId = gatewayOrderId;
        } else if (gatewayCode === 'payumoney' || gatewayCode === 'easebuzz') {
            gatewayOrderId = parsedPayload.txnid || null;
            bookingId = parsedPayload.txnid || null;
        } else if (gatewayCode === 'phonepe') {
            const dataObj = parsedPayload.data || parsedPayload;
            gatewayOrderId = dataObj.merchantTransactionId || null;
            bookingId = dataObj.merchantTransactionId || null;
        } else {
            // Stub defaults
            gatewayOrderId = parsedPayload.orderId || parsedPayload.txnid || null;
            bookingId = parsedPayload.receipt || parsedPayload.bookingId || null;
        }

        const orConditions = [];
        if (gatewayOrderId) {
            orConditions.push({ gatewayOrderId });
        }
        if (bookingId) {
            orConditions.push({ bookingId });
            orConditions.push({ requestPayload: { path: ['pseudoBookingId'], equals: bookingId } });
        }

        if (orConditions.length === 0) {
            return returnFormatter(false, 'Could not resolve transaction identifiers from webhook payload.', null);
        }

        // Search transaction in DB to resolve merchant context (latest first)
        const transaction = await prisma.paymentTransaction.findFirst({
            where: { OR: orConditions },
            include: { gateway: true },
            orderBy: { createdAt: 'desc' }
        });

        if (!transaction) {
            return returnFormatter(false, 'Transaction not found in local system.', null);
        }

        // 2. Fetch merchant payment config to verify webhook authenticity
        const reqPayload = typeof transaction.requestPayload === 'string'
            ? JSON.parse(transaction.requestPayload)
            : (transaction.requestPayload || {});

        const actualBookingId = transaction.bookingId
            || reqPayload.pseudoBookingId
            || reqPayload.notes?.bookingId
            || bookingId;

        const isPlatformWallet = actualBookingId && actualBookingId.startsWith('MWALLET_');
        const isUserWallet = actualBookingId && actualBookingId.startsWith('WALLET_');
        const isWallet = isPlatformWallet || isUserWallet;

        let config, credentials;

        if (isPlatformWallet) {
            config = PLATFORM_RAZORPAY_CONFIG;
            credentials = PLATFORM_RAZORPAY_CONFIG.credentials;
        } else {
            config = await prisma.merchantPaymentConfig.findFirst({
                where: {
                    merchantId: transaction.merchantId,
                    gatewayId: transaction.gatewayId,
                    isActive: true
                }
            });

            if (!config) {
                return returnFormatter(false, 'Merchant payment configuration not found.', null);
            }
            credentials = JSON.parse(decrypt(config.credentials));
        }

        // 3. Resolve gateway and verify webhook
        const gateway = PaymentFactory.getGateway(gatewayCode, credentials);
        const verification = await gateway.verifyWebhook(payload, signature, headers);

        if (!verification.verified) {
            return returnFormatter(false, `Signature check failed: ${verification.message}`, null);
        }

        // 4. Update transaction status and execute fulfillment atomically
        if (verification.status === 'SUCCESS') {
            if (actualBookingId && (actualBookingId.startsWith('WALLET_') || actualBookingId.startsWith('MWALLET_'))) {
                // Wallet top-up fulfillment: atomic claim and credit inside the SAME interactive transaction
                if (actualBookingId.startsWith('WALLET_')) {
                    let userId = reqPayload.userId
                        || reqPayload.metadata?.userId
                        || reqPayload.notes?.userId
                        || (actualBookingId ? actualBookingId.split('_')[1] : null);

                    const wasCredited = await prisma.$transaction(async (tx) => {
                        // Atomic claim: only the single thread transitioning status from non-SUCCESS to SUCCESS wins!
                        const claim = await tx.paymentTransaction.updateMany({
                            where: {
                                id: transaction.id,
                                status: { not: 'SUCCESS' },
                            },
                            data: {
                                status: 'SUCCESS',
                                gatewayTransactionId: verification.transactionId ? String(verification.transactionId) : (transaction.gatewayTransactionId || null),
                                responsePayload: verification.rawPayload || undefined,
                            },
                        });

                        const candidateRefs = [
                            transaction.id,
                            ...(transaction.gatewayOrderId ? [transaction.gatewayOrderId] : []),
                            ...(transaction.gatewayTransactionId ? [transaction.gatewayTransactionId] : []),
                            ...(verification.transactionId ? [String(verification.transactionId)] : [])
                        ];

                        const existingWT = await tx.walletTransaction.findFirst({
                            where: {
                                referenceId: { in: candidateRefs }
                            }
                        });

                        if (claim.count === 0 || existingWT) {
                            // Already claimed and credited by verifyTopup or concurrent webhook!
                            return false;
                        }

                        // If userId was shortened (e.g. 16 chars from older transactions), resolve full UUID from User table
                        if (userId && (userId.length < 36 || !userId.includes('-'))) {
                            const matchedUser = await tx.user.findFirst({
                                where: {
                                    uid: {
                                        startsWith: userId.replace(/[^a-zA-Z0-9]/g, '').slice(0, 8)
                                    }
                                },
                                select: { uid: true }
                            });
                            if (matchedUser) {
                                userId = matchedUser.uid;
                            }
                        }

                        if (!userId) {
                            console.error('Wallet top-up webhook: userId could not be resolved for transaction', transaction.id);
                            return false;
                        }

                        let wallet = await tx.wallet.findUnique({ where: { userId } });
                        if (!wallet) {
                            wallet = await tx.wallet.create({ data: { userId, balance: 0 } });
                        }
                        await tx.wallet.update({
                            where: { id: wallet.id },
                            data: { balance: { increment: transaction.amount } }
                        });
                        await tx.walletTransaction.create({
                            data: {
                                walletId: wallet.id,
                                type: 'CREDIT',
                                amount: transaction.amount,
                                description: 'Wallet Top-up',
                                status: 'COMPLETED',
                                referenceId: transaction.id,
                            }
                        });

                        return true;
                    }, { maxWait: 10000, timeout: 30000 });

                    if (wasCredited && userId) {
                        console.log(`[NotificationTrigger: WebhookWalletTopup] Sending top-up push to user ${userId} for ₹${toRound2(transaction.amount)}`);
                        sendPushNotification(
                            userId,
                            'Wallet Top-Up Successful',
                            `₹${toRound2(transaction.amount)} has been credited to your wallet.`,
                            {
                                type: 'WALLET_TOPUP',
                                amount: String(transaction.amount),
                                transactionId: transaction.id,
                            }
                        ).then((res) => {
                            console.log(`[NotificationTrigger: WebhookWalletTopup] Push dispatch for ${userId}:`, res?.sent ? 'SENT' : `NOT_SENT (${res?.reason || res?.error})`);
                        }).catch((err) => {
                            console.error(`[NotificationTrigger: WebhookWalletTopup] Error sending to ${userId}:`, err?.message);
                        });
                    }
                } else if (actualBookingId.startsWith('MWALLET_')) {
                    const merchantId = transaction.merchantId;
                    const wasMerchantCredited = await prisma.$transaction(async (tx) => {
                        const claim = await tx.paymentTransaction.updateMany({
                            where: {
                                id: transaction.id,
                                status: { not: 'SUCCESS' },
                            },
                            data: {
                                status: 'SUCCESS',
                                gatewayTransactionId: verification.transactionId ? String(verification.transactionId) : (transaction.gatewayTransactionId || null),
                                responsePayload: verification.rawPayload || undefined,
                            },
                        });

                        const candidateRefs = [
                            transaction.id,
                            ...(transaction.gatewayOrderId ? [transaction.gatewayOrderId] : []),
                            ...(transaction.gatewayTransactionId ? [transaction.gatewayTransactionId] : []),
                            ...(verification.transactionId ? [String(verification.transactionId)] : [])
                        ];

                        const existingWT = await tx.merchantWalletTransaction.findFirst({
                            where: { referenceId: { in: candidateRefs } }
                        });

                        if (claim.count === 0 || existingWT) {
                            return false;
                        }

                        let wallet = await tx.merchantWallet.findUnique({ where: { merchantId } });
                        if (!wallet) {
                            wallet = await tx.merchantWallet.create({ data: { merchantId, balance: 0, lastRechargeAt: new Date() } });
                        }
                        await tx.merchantWallet.update({
                            where: { id: wallet.id },
                            data: { balance: { increment: transaction.amount }, lastRechargeAt: new Date() }
                        });
                        await tx.merchantWalletTransaction.create({
                            data: {
                                merchantWalletId: wallet.id,
                                type: 'CREDIT_RECHARGE',
                                amount: transaction.amount,
                                description: 'Wallet Top-up',
                                status: 'COMPLETED',
                                referenceId: transaction.id,
                            }
                        });

                        return true;
                    }, { maxWait: 10000, timeout: 30000 });

                    if (wasMerchantCredited && merchantId) {
                        prisma.user.findFirst({
                            where: { merchantId, userRole: { in: [Role.MERCHANT_OWNER, Role.MERCHANT_ADMIN] } },
                            select: { uid: true, userRole: true },
                        }).then((merchantUser) => {
                            if (merchantUser) {
                                console.log(`[NotificationTrigger: MerchantWalletRecharge] Sending push to merchant ${merchantUser.userRole} ${merchantUser.uid} for ₹${toRound2(transaction.amount)}`);
                                sendPushNotification(
                                    merchantUser.uid,
                                    merchantUser.userRole,
                                    'Merchant Wallet Recharged',
                                    `₹${toRound2(transaction.amount)} has been credited to your merchant wallet.`,
                                    {
                                        type: 'MERCHANT_WALLET_RECHARGE',
                                        amount: String(transaction.amount),
                                        merchantId,
                                    }
                                ).then((res) => {
                                    console.log(`[NotificationTrigger: MerchantWalletRecharge] Push dispatch for ${merchantUser.uid}:`, res?.sent ? 'SENT' : `NOT_SENT (${res?.reason || res?.error})`);
                                }).catch((err) => {
                                    console.error(`[NotificationTrigger: MerchantWalletRecharge] Error sending to ${merchantUser.uid}:`, err?.message);
                                });
                            }
                        }).catch(() => {});
                    }
                }
            } else {
                // Booking / Ride payment fulfillment
                const updateResult = await prisma.paymentTransaction.updateMany({
                    where: {
                        id: transaction.id,
                        status: { not: 'SUCCESS' },
                    },
                    data: {
                        status: 'SUCCESS',
                        gatewayTransactionId: verification.transactionId ? String(verification.transactionId) : (transaction.gatewayTransactionId || null),
                        responsePayload: verification.rawPayload || undefined,
                    },
                });

                const isFirstSuccessfulExecution = updateResult.count > 0;

                if (!isFirstSuccessfulExecution && verification.transactionId && !transaction.gatewayTransactionId) {
                    await prisma.paymentTransaction.update({
                        where: { id: transaction.id },
                        data: { gatewayTransactionId: String(verification.transactionId) },
                    }).catch(() => null);
                }

                if (isFirstSuccessfulExecution && actualBookingId) {
                    const booking = await prisma.booking.findUnique({ where: { bookingId: actualBookingId } });
                    if (booking) {
                        const finalFare = Number(booking.finalFare || booking.fare || 0);
                        const advanceAmount = Number(booking.advanceAmount || 0);
                        const isAdvancePending = booking.advancePaymentStatus === 'PENDING';
                        const remainingDue = Math.max(0, finalFare - (isAdvancePending ? advanceAmount : 0));

                        const updateData = {
                            paymentTransactionId: verification.transactionId ? String(verification.transactionId) : null,
                        };
                        let shouldDispatch = false;
                        if (isAdvancePending) {
                            updateData.advancePaymentStatus = 'PAID';
                            updateData.paymentStatus = (remainingDue === 0 && finalFare > 0) ? 'PAID' : 'PENDING';
                            if (booking.paymentMethod === 'CASH' && remainingDue > 0) {
                                updateData.cashCollectionStatus = 'PENDING';
                            }
                        } else {
                            updateData.paymentStatus = 'PAID';
                            updateData.paymentMethod = 'ONLINE';
                            updateData.cashCollectionStatus = null;
                        }

                        if (booking.status === 'PAYMENT_REQUIRED') {
                            updateData.status = booking.isScheduled ? 'SCHEDULED' : 'SEARCHING';
                            if (!booking.isScheduled) {
                                shouldDispatch = true;
                            }
                        } else if (isAdvancePending) {
                            if (!booking.isScheduled && ['SEARCHING', 'WAITING', 'SCHEDULED'].includes(booking.status)) {
                                shouldDispatch = true;
                            }
                        }
                        await prisma.$transaction(async (tx) => {
                            const updatedBooking = await tx.booking.update({
                                where: { bookingId: transaction.bookingId },
                                data: updateData,
                            });
                            if (!isAdvancePending && updatedBooking.status === 'COMPLETED' && updatedBooking.driverId) {
                                await settleBookingCommission(tx, updatedBooking, updatedBooking.pricingSnapshot?.revenue || null);
                            }
                        }, {
                            maxWait: 10000,
                            timeout: 30000,
                        });

                        if (shouldDispatch) {
                            const { dispatchBookingToDrivers } = await import('../../common/dispatch/bookingDispatch.helper.js');
                            await dispatchBookingToDrivers(booking.bookingId);
                        }
                    }
                }
            }
        }

        if (verification.status === 'FAILED' && transaction.status === 'PENDING') {
            await prisma.paymentTransaction.update({
                where: { id: transaction.id },
                data: {
                    status: 'FAILED',
                    responsePayload: verification.rawPayload,
                },
            });
        }

        return returnFormatter(true, 'Webhook handled and sync completed successfully.', {
            event: verification.event,
            status: verification.status
        });
    } catch (error) {
        console.error('handleWebhook service error:', error);
        return returnFormatter(false, `Webhook handling failed: ${error.message}`, null);
    }
};

/**
 * Resolve the active payment gateway configuration for a merchant.
 * @param {string} merchantId
 */
export const getMerchantActiveGateway = async (merchantId) => {
    try {
        if (!merchantId) {
            return returnFormatter(false, 'Merchant ID is required to resolve gateway.', null);
        }

        const config = await prisma.merchantPaymentConfig.findFirst({
            where: { merchantId, isActive: true },
            include: { gateway: true },
        });

        if (!config) {
            return returnFormatter(false, 'Merchant has not configured any active payment gateway.', null);
        }

        const credentials = JSON.parse(decrypt(config.credentials));
        const rawEnv = credentials.environment
            || (credentials.keyId?.startsWith('rzp_live') ? 'production' : null)
            || (process.env.NODE_ENV === 'production' ? 'production' : 'sandbox');
        const environment = String(rawEnv).toLowerCase();

        return returnFormatter(true, 'Active payment gateway resolved.', {
            gatewayCode: config.gateway.code, // 'cashfree' | 'razorpay'
            gatewayName: config.gateway.name,
            environment,
            keyId: credentials.keyId || credentials.appId || null,
            credentials,
            configId: config.id,
        });
    } catch (error) {
        console.error('getMerchantActiveGateway error:', error);
        return returnFormatter(false, error.message, null);
    }
};

/**
 * Create a setup intent / session for a user to save a payment method via the merchant's gateway SDK.
 * @param {string} merchantId
 * @param {Object} user
 * @param {Object} options
 */
export const createPaymentMethodSetupSession = async (merchantId, user, options = {}) => {
    try {
        const gatewayRes = await getMerchantActiveGateway(merchantId);
        if (!gatewayRes.status) {
            return gatewayRes;
        }

        const { gatewayCode, environment, keyId, credentials } = gatewayRes.data;
        const gateway = PaymentFactory.getGateway(gatewayCode, credentials);
        const userId = user.uid || user.id;

        const customerInfo = {
            customerId: `cust_${userId.replace(/-/g, '').slice(0, 30)}`,
            userId,
            fullName: user.fullName || `${user.firstName || ''} ${user.lastName || ''}`.trim() || 'Passenger',
            email: user.email || `user_${userId.slice(0, 8)}@rideswift.com`,
            phoneNo: user.phoneNo || '9999999999',
        };


        if (gatewayCode === 'cashfree') {
            const setupId = `SETUP_${userId.slice(0, 8)}_${Date.now()}`;
            const setupOrder = await gateway.createSetupOrder(customerInfo, setupId);

            if (setupOrder?.paymentSessionId && setupOrder?.orderId) {
                cashfreeSetupSessionMap.set(setupOrder.paymentSessionId, setupOrder.orderId);
                cashfreeSetupSessionMap.set(setupOrder.orderId, setupOrder.orderId);
                if (customerInfo.customerId) {
                    cashfreeSetupSessionMap.set(customerInfo.customerId, setupOrder.orderId);
                }
            }

            return returnFormatter(true, 'Cashfree setup session created successfully.', {
                gateway: 'CASHFREE',
                environment,
                appId: keyId,
                customerId: setupOrder.customerId,
                orderId: setupOrder.orderId,
                paymentSessionId: setupOrder.paymentSessionId,
                customer: {
                    name: customerInfo.fullName,
                    email: customerInfo.email,
                    phone: customerInfo.phoneNo,
                },
            });
        }

        if (gatewayCode === 'razorpay') {
            const rzpCustomer = await gateway.createCustomer({
                name: customerInfo.fullName,
                email: customerInfo.email,
                contact: customerInfo.phoneNo,
                notes: { userId, merchantId },
            });

            return returnFormatter(true, 'Razorpay customer setup initialized successfully.', {
                gateway: 'RAZORPAY',
                environment,
                keyId,
                customerId: rzpCustomer.id,
                customer: {
                    id: rzpCustomer.id,
                    name: rzpCustomer.name,
                    email: rzpCustomer.email,
                    contact: rzpCustomer.contact,
                },
            });
        }

        return returnFormatter(false, `Gateway '${gatewayCode}' does not support tokenization setup.`, null);
    } catch (error) {
        console.error('createPaymentMethodSetupSession error:', error);
        return returnFormatter(false, `Failed to initialize payment method setup: ${error.message}`, null);
    }
};

/**
 * Delete a saved payment method directly from the gateway Token Vault / Customer Tokens.
 * @param {string} merchantId
 * @param {string} gatewayCode
 * @param {string} gatewayCustomerId
 * @param {string} gatewayTokenId
 */
export const deleteSavedPaymentMethodFromGateway = async (merchantId, gatewayCode, gatewayCustomerId, gatewayTokenId) => {
    try {
        if (!gatewayCode || !gatewayTokenId) {
            return returnFormatter(true, 'No gateway token to remove.', null);
        }

        const gatewayRes = await getMerchantActiveGateway(merchantId);
        if (!gatewayRes.status) {
            return returnFormatter(false, gatewayRes.message, null);
        }

        const { credentials } = gatewayRes.data;
        const gateway = PaymentFactory.getGateway(gatewayCode.toLowerCase(), credentials);

        if (gatewayCode.toLowerCase() === 'cashfree') {
            const result = await gateway.deleteSavedInstrument(gatewayCustomerId, gatewayTokenId);
            return returnFormatter(result.success, result.message, result.data);
        }

        if (gatewayCode.toLowerCase() === 'razorpay') {
            const result = await gateway.deleteToken(gatewayCustomerId, gatewayTokenId);
            return returnFormatter(result.success, result.message, result.data);
        }

        return returnFormatter(true, 'Gateway deletion skipped: unknown gateway.', null);
    } catch (error) {
        console.error('deleteSavedPaymentMethodFromGateway error:', error);
        return returnFormatter(false, error.message, null);
    }
};

/**
 * Auto-detect payment method type (CARD or UPI) and enrich real card/UPI metadata directly from gateway.
 * @param {string} merchantId
 * @param {string} gatewayCode
 * @param {string} gatewayCustomerId
 * @param {string} gatewayTokenId
 * @returns {Promise<{ type: 'CARD'|'UPI', cardBrand?: string, cardLast4?: string, expiryMonth?: number, expiryYear?: number, holderName?: string, upiId?: string, rawData?: any } | null>}
 */
export const resolveSavedPaymentMethodDetails = async (merchantId, gatewayCode, gatewayCustomerId, gatewayTokenId, options = {}) => {
    try {
        if (!merchantId || !gatewayCode || (!gatewayTokenId && !options.orderId && !options.gatewayOrderId)) {
            return null;
        }

        const gatewayRes = await getMerchantActiveGateway(merchantId);
        if (!gatewayRes.status) {
            console.warn(`[resolveSavedPaymentMethodDetails] Gateway not active for merchant ${merchantId}: ${gatewayRes.message}`);
            return null;
        }

        const { credentials } = gatewayRes.data;
        const normalizedCode = gatewayCode.toLowerCase();
        const gateway = PaymentFactory.getGateway(normalizedCode, credentials);

        if (normalizedCode === 'razorpay') {
            const tokenStr = String(gatewayTokenId || '').trim();

            if (tokenStr.startsWith('pay_')) {
                const payment = await gateway.getPaymentDetails(tokenStr);
                if (payment) {
                    const method = String(payment.method || '').toLowerCase();

                    if (method === 'upi' || payment.vpa) {
                        return {
                            type: 'UPI',
                            upiId: payment.vpa || null,
                            holderName: payment.card?.name || null,
                            resolvedTokenId: tokenStr,
                            rawData: payment,
                        };
                    }

                    if (method === 'card' || payment.card) {
                        const card = payment.card || {};
                        let actualToken = payment.token_id || card.id || payment.card_id || null;
                        if (!actualToken && gatewayCustomerId) {
                            try {
                                const tokens = await gateway.getCustomerTokens(gatewayCustomerId);
                                const last4 = card.last4 ? String(card.last4) : null;
                                const matched = Array.isArray(tokens) && tokens.length > 0
                                    ? (last4 ? tokens.find(t => t.card?.last4 === last4) || tokens[0] : tokens[0])
                                    : null;
                                if (matched?.id || matched?.token) {
                                    actualToken = matched.id || matched.token;
                                }
                            } catch (_) { }
                        }

                        return {
                            type: 'CARD',
                            cardBrand: card.network ? String(card.network).toUpperCase() : null,
                            cardLast4: card.last4 ? String(card.last4) : null,
                            expiryMonth: card.expiry_month ? Number(card.expiry_month) : null,
                            expiryYear: card.expiry_year ? Number(card.expiry_year) : null,
                            holderName: card.name || null,
                            resolvedTokenId: actualToken || tokenStr,
                            rawData: payment,
                        };
                    }
                }
            }

            // Fallback: Check customer tokens in Razorpay Vault
            if (gatewayCustomerId) {
                const tokens = await gateway.getCustomerTokens(gatewayCustomerId);
                const matchedToken = Array.isArray(tokens)
                    ? tokens.find((t) => t.id === tokenStr || t.token === tokenStr || (tokens.length === 1))
                    : null;

                if (matchedToken) {
                    const method = String(matchedToken.method || '').toLowerCase();
                    if (method === 'upi' || matchedToken.vpa) {
                        return {
                            type: 'UPI',
                            upiId: matchedToken.vpa || null,
                            holderName: matchedToken.card?.name || null,
                            resolvedTokenId: matchedToken.id || matchedToken.token || tokenStr,
                            rawData: matchedToken,
                        };
                    }

                    if (matchedToken.card) {
                        const card = matchedToken.card;
                        return {
                            type: 'CARD',
                            cardBrand: card.network ? String(card.network).toUpperCase() : null,
                            cardLast4: card.last4 ? String(card.last4) : null,
                            expiryMonth: card.expiry_month ? Number(card.expiry_month) : null,
                            expiryYear: card.expiry_year ? Number(card.expiry_year) : null,
                            holderName: card.name || null,
                            resolvedTokenId: matchedToken.id || matchedToken.token || tokenStr,
                            rawData: matchedToken,
                        };
                    }
                }
            }
        }

        if (normalizedCode === 'cashfree') {
            const tokenStr = String(gatewayTokenId || '').trim();
            const orderIdFromOptions = options.orderId || options.gatewayOrderId;

            let resolvedOrderId = orderIdFromOptions || null;

            if (!resolvedOrderId) {
                if (tokenStr.startsWith('SETUP_')) {
                    resolvedOrderId = tokenStr;
                } else if (cashfreeSetupSessionMap.has(tokenStr)) {
                    resolvedOrderId = cashfreeSetupSessionMap.get(tokenStr);
                } else if (gatewayCustomerId && cashfreeSetupSessionMap.has(gatewayCustomerId)) {
                    resolvedOrderId = cashfreeSetupSessionMap.get(gatewayCustomerId);
                } else if (!tokenStr.startsWith('session_')) {
                    resolvedOrderId = tokenStr;
                }
            }

            if (resolvedOrderId) {
                const payments = await gateway.getOrderPayments(resolvedOrderId);

                if (Array.isArray(payments) && payments.length > 0) {
                    const latestPayment = payments[payments.length - 1];
                    const methodObj = latestPayment.payment_method || {};
                    const group = String(latestPayment.payment_group || '').toLowerCase();

                    if (methodObj.upi || group === 'upi') {
                        return {
                            type: 'UPI',
                            upiId: methodObj.upi?.upi_id || 'UPI',
                            holderName: null,
                            resolvedTokenId: resolvedOrderId,
                            rawData: latestPayment,
                        };
                    }

                    if (methodObj.card || group === 'card') {
                        const card = methodObj.card || {};
                        const fullCardNo = card.card_number || '';
                        const last4 = fullCardNo.length >= 4 ? fullCardNo.slice(-4) : null;

                        let actualTokenId = card.instrument_id || null;
                        if (!actualTokenId && gatewayCustomerId) {
                            try {
                                const instruments = await gateway.getSavedInstruments(gatewayCustomerId, 'card');
                                const matched = Array.isArray(instruments) && instruments.length > 0
                                    ? (last4 ? instruments.find(i => i.instrument_details?.card?.card_number?.endsWith(last4)) || instruments[0] : instruments[0])
                                    : null;
                                if (matched?.instrument_id) {
                                    actualTokenId = matched.instrument_id;
                                }
                            } catch (_) { }
                        }

                        return {
                            type: 'CARD',
                            cardBrand: card.card_network ? String(card.card_network).toUpperCase() : null,
                            cardLast4: last4,
                            holderName: card.card_bank_name || null,
                            resolvedTokenId: actualTokenId || resolvedOrderId,
                            rawData: latestPayment,
                        };
                    }
                }
            }

            // Fallback: Check saved customer instruments in Cashfree
            if (gatewayCustomerId) {
                const instruments = await gateway.getSavedInstruments(gatewayCustomerId);
                const matched = Array.isArray(instruments)
                    ? instruments.find((i) => i.instrument_id === tokenStr || instruments.length === 1)
                    : null;

                if (matched) {
                    if (matched.instrument_type === 'upi') {
                        return {
                            type: 'UPI',
                            upiId: matched.instrument_details?.upi?.upi_id || null,
                            resolvedTokenId: matched.instrument_id || tokenStr,
                            rawData: matched,
                        };
                    }

                    if (matched.instrument_details?.card) {
                        const card = matched.instrument_details.card;
                        return {
                            type: 'CARD',
                            cardBrand: card.card_network ? String(card.card_network).toUpperCase() : null,
                            cardLast4: card.card_number ? String(card.card_number).slice(-4) : null,
                            expiryMonth: card.card_expiry_mm ? Number(card.card_expiry_mm) : null,
                            expiryYear: card.card_expiry_yy ? Number(`20${card.card_expiry_yy}`.slice(-4)) : null,
                            resolvedTokenId: matched.instrument_id || tokenStr,
                            rawData: matched,
                        };
                    }
                }
            }
        }

        return null;
    } catch (error) {
        console.error('resolveSavedPaymentMethodDetails error:', error);
        return null;
    }
};


