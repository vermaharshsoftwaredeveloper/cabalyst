import { success, badRequest, unknownError } from '../../../helper/response.helper.js';
import { initiatePayment, verifyPayment } from '../../../services/payment/payment.service.js';
import prisma from '../../../config/db.js';
import { toRound2 } from '../../../utils/currency.js';
import { sendPushNotification } from '../../../services/pushNotification.service.js';

export const initiateTopup = async (req, res) => {
    try {
        const merchantId = req.merchantId || null;
        const userId = req.user?.uid || req.user?.userId;
        const amount = toRound2(req.body?.amount);
        const cvv = req.body?.cvv || req.body?.cardCvv || null;
        
        if (!amount || amount <= 0) {
            return badRequest(res, 'A valid amount is required for top-up.');
        }

        let savedMethod = null;
        const paymentMethodId = req.body?.paymentMethodId || req.body?.savedPaymentMethodId;
        if (paymentMethodId && userId) {
            savedMethod = await prisma.savedPaymentMethod.findFirst({
                where: {
                    id: paymentMethodId,
                    userId,
                    isActive: true,
                },
            }).catch(() => null);
        }

        const pseudoBookingId = `WALLET_${userId.replace(/-/g, '').slice(0, 10)}_${Date.now()}_${Math.floor(100 + Math.random() * 900)}`;

        const paymentInitiation = await initiatePayment(
            merchantId,
            pseudoBookingId,
            amount,
            'INR',
            null,
            {
                userId,
                cvv,
                savedPaymentMethod: savedMethod ? {
                    id: savedMethod.id,
                    type: savedMethod.type,
                    cardBrand: savedMethod.cardBrand,
                    cardLast4: savedMethod.cardLast4,
                    upiId: savedMethod.upiId,
                    gatewayTokenId: savedMethod.gatewayTokenId,
                    gatewayCustomerId: savedMethod.gatewayCustomerId,
                    gatewayCode: savedMethod.gatewayCode,
                } : null,
            }
        );
        
        if (!paymentInitiation.status) {
            return badRequest(res, paymentInitiation.message, paymentInitiation.data);
        }

        const gatewayResponse = paymentInitiation.data.gatewayResponse || {};
        const paymentSessionId = gatewayResponse.payment_session_id || gatewayResponse.paymentSessionId || paymentInitiation.data.gatewayOrderId;
        const s2s = paymentInitiation.data?.s2s || null;

        let message = 'Top-up initiated successfully';
        if (s2s?.action === 'custom_redirect') {
            message = 'Top-up initiated successfully. Redirect to 3DS OTP verification.';
        } else if (s2s?.action === 'collect') {
            message = `UPI Collect request sent. Please approve the payment in your UPI app.`;
        }

        const resolvedCustomerId = paymentInitiation.data?.customerId
            || paymentInitiation.data?.customer_id
            || savedMethod?.gatewayCustomerId
            || null;

        return success(res, message, {
            customerId: resolvedCustomerId,
            customer_id: resolvedCustomerId,
            payment_session_id: paymentSessionId,
            gatewayOrderId: paymentInitiation.data.gatewayOrderId,
            transactionId: pseudoBookingId,
            gatewayCode: paymentInitiation.data.gatewayCode,
            gatewayKeyId: paymentInitiation.data.gatewayKeyId || null,
            environment: paymentInitiation.data.environment || 'sandbox',
            isS2S: Boolean(s2s?.isS2S),
            action: s2s?.action || null,
            paymentUrl: s2s?.paymentUrl || null,
            cfPaymentId: s2s?.cfPaymentId || null,
            paymentStatus: s2s?.paymentStatus || 'PENDING',
            gatewayResponse: gatewayResponse,
            savedPaymentMethod: savedMethod ? {
                id: savedMethod.id,
                cardBrand: savedMethod.cardBrand,
                cardLast4: savedMethod.cardLast4,
                type: savedMethod.type,
                upiId: savedMethod.upiId,
                gatewayTokenId: savedMethod.gatewayTokenId,
                gatewayCustomerId: savedMethod.gatewayCustomerId,
                gatewayCode: savedMethod.gatewayCode,
            } : null,
        });

    } catch (error) {
        console.error('initiateTopup controller error:', error);
        return unknownError(res, error.message);
    }
};

export const verifyTopup = async (req, res) => {
    try {
        const merchantId = req.merchantId || null;
        const userId = req.user?.uid || req.user?.userId;
        const { transactionId } = req.body; // pseudoBookingId
        
        if (!transactionId) {
            return badRequest(res, 'transactionId is required.');
        }

        const verification = await verifyPayment(merchantId, transactionId, req.body);
        
        if (!verification.status) {
            return badRequest(res, verification.message, verification.data);
        }

        const topupResult = await prisma.$transaction(async (tx) => {
            const gatewayOrderId = req.body.razorpay_order_id || req.body.orderId || req.body.order_id || req.body.cf_order_id || null;
            const pTx = await tx.paymentTransaction.findFirst({
                where: {
                    merchantId,
                    OR: [
                        ...(gatewayOrderId ? [{ gatewayOrderId }] : []),
                        { id: verification.data?.transactionId || '' },
                        { gatewayTransactionId: verification.data?.transactionId || '' },
                        { gatewayOrderId: transactionId },
                        { requestPayload: { path: ['pseudoBookingId'], equals: transactionId } }
                    ]
                },
                orderBy: { createdAt: 'desc' }
            });

            if (!pTx) throw new Error("Transaction not found");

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

            // 2. Idempotency: Also check if wallet was already credited under candidate refs
            const candidateRefs = [
                pTx.id,
                ...(pTx.gatewayOrderId ? [pTx.gatewayOrderId] : []),
                ...(pTx.gatewayTransactionId ? [pTx.gatewayTransactionId] : []),
                ...(verification.data?.transactionId ? [String(verification.data.transactionId)] : [])
            ];

            const existingWT = await tx.walletTransaction.findFirst({
                where: {
                    referenceId: { in: candidateRefs }
                }
            });

            if (claim.count === 0 || existingWT) {
                // Already credited by webhook or earlier verify, do not increment again
                return;
            }

            let wallet = await tx.wallet.findUnique({
                where: { userId }
            });

            if (!wallet) {
                wallet = await tx.wallet.create({
                    data: { userId, balance: 0 }
                });
            }

            const creditAmount = toRound2(pTx.amount);

            await tx.wallet.update({
                where: { id: wallet.id },
                data: { balance: { increment: creditAmount } }
            });

            await tx.walletTransaction.create({
                data: {
                    walletId: wallet.id,
                    type: 'CREDIT',
                    amount: creditAmount,
                    description: 'Wallet Top-up via Payment Gateway',
                    status: 'COMPLETED',
                    referenceId: pTx.id,
                }
            });

            return { creditAmount, transactionId: pTx.id };
        }, { maxWait: 10000, timeout: 30000 });

        if (topupResult && topupResult.creditAmount > 0) {
            const topupAmount = toRound2(topupResult.creditAmount);
            console.log(`[NotificationTrigger: WalletTopup] Sending top-up notification to user ${userId} for ₹${topupAmount}`);
            sendPushNotification(
                userId,
                'Wallet Top-Up Successful',
                `₹${topupAmount} has been credited to your wallet.`,
                {
                    type: 'WALLET_TOPUP',
                    amount: String(topupAmount),
                    transactionId: String(topupResult.transactionId || transactionId || ''),
                }
            ).then((res) => {
                console.log(`[NotificationTrigger: WalletTopup] Push dispatch for ${userId}:`, res?.sent ? 'SENT' : `NOT_SENT (${res?.reason || res?.error})`);
            }).catch((err) => {
                console.error(`[NotificationTrigger: WalletTopup] Error sending to ${userId}:`, err?.message);
            });
        }

        return success(res, 'Wallet top-up successful');

    } catch (error) {
        console.error('verifyTopup controller error:', error);
        return unknownError(res, error.message);
    }
};
