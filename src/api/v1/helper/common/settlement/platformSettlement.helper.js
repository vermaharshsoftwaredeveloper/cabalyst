import prisma from '../../../config/db.js';
import { Role } from '@prisma/client';
import {
    revenueDefaults,
    revenueSettingKeys,
} from '../../../constants/revenue.constant.js';
import { toRound2 } from '../../../utils/currency.js';
import realtimeService from '../../../services/realtime.service.js';
import { sendPushNotification } from '../../../services/pushNotification.service.js';
import {
    recordNegativeWalletReminderSent,
    getMerchantMinimumWalletBalance,
    buildNegativeWalletPayload,
} from '../../driver/wallet/driverNegativeWallet.helper.js';
import { checkAndTriggerWalletAutoTopup } from '../../merchant/wallet/merchantWalletAutoPay.helper.js';
import {
    ensureRideInvoiceForBooking,
    ensureMerchantCommissionInvoice,
} from '../invoice/rideInvoice.helper.js';

const platformSystemUserId = process.env.PLATFORM_SYSTEM_USER_ID || 'SYSTEM_PLATFORM';
const platformSystemName = process.env.PLATFORM_SYSTEM_NAME || 'Cabalyst Platform';

const toNumber = (value, fallback = 0) => {
    if (value === null || value === undefined || value === '') return fallback;
    if (typeof value?.toNumber === 'function') {
        const converted = value.toNumber();
        return Number.isFinite(converted) ? toRound2(converted, fallback) : fallback;
    }
    const parsed = Number(value);
    return Number.isFinite(parsed) ? toRound2(parsed, fallback) : fallback;
};

const getRevenueSettingValue = (setting, key, fallback) => {
    const raw = setting?.value?.[key];
    return raw === undefined || raw === null ? fallback : toNumber(raw, fallback);
};

export async function getRevenueSettlementSnapshot(client = prisma) {
    const [commission, commissionGstSetting, platformFeeSetting] = await Promise.all([
        client.adminCommissionRule.findFirst({ where: { isActive: true } }),
        client.adminPlatformSetting.findUnique({
            where: { key: revenueSettingKeys.COMMISSION_GST },
        }),
        client.adminPlatformSetting.findUnique({
            where: { key: revenueSettingKeys.PLATFORM_FEE_GST },
        }),
    ]);

    return {
        commissionRate: toNumber(commission?.commissionPercent, revenueDefaults.commissionRate),
        gstOnCommission: getRevenueSettingValue(
            commissionGstSetting,
            'gstOnCommission',
            revenueDefaults.commissionGstRate,
        ),
        platformFee: getRevenueSettingValue(
            platformFeeSetting,
            'platformFee',
            revenueDefaults.platformFee,
        ),
        gstOnPlatformFee: getRevenueSettingValue(
            platformFeeSetting,
            'gstOnPlatformFee',
            revenueDefaults.platformGstRate,
        ),
        capturedAt: new Date().toISOString(),
    };
}

let cachedPlatformWallet = null;

export async function ensurePlatformWallet(client = prisma) {
    if (cachedPlatformWallet?.id) {
        return cachedPlatformWallet;
    }

    let wallet = await prisma.wallet.findFirst({
        where: { userId: platformSystemUserId },
        select: {
            id: true,
            userId: true,
            balance: true,
        },
    });

    if (!wallet) {
        const user = await prisma.user.upsert({
            where: { uid: platformSystemUserId },
            create: {
                uid: platformSystemUserId,
                userRole: 'ADMIN',
                isSuperAdmin: true,
                fullName: platformSystemName,
            },
            update: {
                userRole: 'ADMIN',
                isSuperAdmin: true,
                fullName: platformSystemName,
            },
            select: {
                uid: true,
            },
        });

        wallet = await prisma.wallet.upsert({
            where: { userId: user.uid },
            create: {
                userId: user.uid,
                balance: 0,
            },
            update: {},
            select: {
                id: true,
                userId: true,
                balance: true,
            },
        });
    }

    cachedPlatformWallet = wallet;
    return wallet;
}

export async function calculateBookingCommissionBreakdown(booking, revenueSnapshot = null) {
    const previousCancellationFee = toRound2(Math.max(0, Number(
        booking?.fareBreakdownSnapshot?.previousCancellationFee ??
        booking?.previousCancellationFee ??
        0
    )), 0);
    const bookingFare = toRound2(
        booking?.finalFare ?? booking?.fare ?? booking?.subtotal ?? 0,
        0,
    );
    const tripBookingFare = toRound2(Math.max(0, bookingFare - previousCancellationFee), 0);
    const promoSubsidyAmount = toRound2(Math.max(0, Number(booking?.discount ?? 0)), 0);
    const grossFareBeforeDiscount = toRound2(tripBookingFare + promoSubsidyAmount, 0);
    const tipAmount = toRound2(booking?.tipAmount ?? 0, 0);

    // Read platform settings and rules using root prisma (no interactive transaction lock needed)
    const snapshot = revenueSnapshot || (await getRevenueSettlementSnapshot(prisma));

    // Resolve platform fee and GST from booking snapshot (or active settings fallback)
    const platformFee = toRound2(
        booking?.fareBreakdownSnapshot?.platformFee ??
        booking?.fareBreakdownSnapshot?.revenue?.platformFee ??
        booking?.pricingSnapshot?.revenue?.platformFee ??
        (snapshot.platformFee > 0 ? snapshot.platformFee : 0)
    );

    const platformFeeGst = toRound2(
        booking?.fareBreakdownSnapshot?.platformFeeGst ??
        booking?.fareBreakdownSnapshot?.revenue?.platformFeeGst ??
        (platformFee > 0 && snapshot.gstOnPlatformFee > 0 ? (platformFee * toNumber(snapshot.gstOnPlatformFee, 0)) / 100 : 0)
    );

    const totalPlatformFeeAmount = toRound2(platformFee + platformFeeGst);

    // Tip is passed 100% to the driver and should not be commissioned.
    // Platform fee belongs 100% to the Admin Platform and should not be commissioned.
    // Commissionable amount is based on full trip fare before promo/coupon discount, minus tip and platform fee.
    const commissionableAmount = toRound2(Math.max(0, grossFareBeforeDiscount - tipAmount - totalPlatformFeeAmount));
    
    let commissionRate = toNumber(snapshot.commissionRate, 0);
    let gstOnCommissionRate = toNumber(snapshot.gstOnCommission, 0);

    let isMerchantOwned = false;
    let driverCustomCommission = null;
    let hasActiveSubscription = false;

    if (booking?.driverId) {
        const driverProfile = await prisma.driverProfile.findUnique({
            where: { driverId: booking.driverId },
            select: {
                isMerchantOwned: true,
                commissionRate: true,
                subscriptionExpiresAt: true,
            },
        });
        if (driverProfile) {
            isMerchantOwned = Boolean(driverProfile.isMerchantOwned);
            if (driverProfile.commissionRate !== null && driverProfile.commissionRate !== undefined) {
                driverCustomCommission = toNumber(driverProfile.commissionRate, null);
            }
            if (driverProfile.subscriptionExpiresAt && new Date(driverProfile.subscriptionExpiresAt) > new Date()) {
                hasActiveSubscription = true;
            }
        }
    }

    const merchantId = booking?.merchantId;
    if (merchantId) {
        const merchant = await prisma.merchant.findUnique({
            where: { merchantId },
            include: { revenueSetting: true },
        });
        if (merchant) {
            if (isMerchantOwned || merchant.revenueModel === 'SUBSCRIPTION' || hasActiveSubscription) {
                commissionRate = 0;
                gstOnCommissionRate = 0;
            } else if (driverCustomCommission !== null && !isNaN(driverCustomCommission)) {
                commissionRate = driverCustomCommission;
                gstOnCommissionRate = toNumber(merchant.revenueSetting?.gstOnCommission, gstOnCommissionRate);
            } else if (merchant.revenueSetting) {
                commissionRate = toNumber(merchant.revenueSetting.commissionRate, commissionRate);
                gstOnCommissionRate = toNumber(merchant.revenueSetting.gstOnCommission, gstOnCommissionRate);
            }
        }
    }

    const commissionAmount = toRound2((commissionableAmount * commissionRate) / 100);
    const commissionGstAmount = toRound2((commissionAmount * gstOnCommissionRate) / 100);
    const totalPlatformDeduction = toRound2(commissionAmount + commissionGstAmount + totalPlatformFeeAmount);

    // Driver gets the remaining commissionable fare PLUS 100% of the tip
    const driverNetAmount = toRound2(Math.max(commissionableAmount - commissionAmount - commissionGstAmount, 0) + tipAmount);

    return {
        snapshot,
        grossAmount: bookingFare,
        tripBookingFare,
        previousCancellationFee,
        promoSubsidyAmount,
        grossFareBeforeDiscount,
        commissionableAmount,
        commissionRate,
        gstOnCommissionRate,
        commissionAmount,
        commissionGstAmount,
        platformFee,
        platformFeeGst,
        totalPlatformFeeAmount,
        totalPlatformDeduction,
        driverNetAmount,
        isMerchantOwned,
        merchantId,
    };
}

export async function calculateBookingEarnedCommission(booking) {
    if (!booking || String(booking.status || '').toUpperCase() !== 'COMPLETED') {
        return 0;
    }

    const breakdown = await calculateBookingCommissionBreakdown(
        booking,
        booking?.pricingSnapshot?.revenue || null,
    );
    return toRound2(breakdown.commissionAmount, 0);
}

async function creditMerchantWalletEntry(client, { merchantId, amount, description, referenceId }) {
    if (!merchantId || !(amount > 0)) return null;

    const merchantWallet = await client.merchantWallet.upsert({
        where: { merchantId },
        create: {
            merchantId,
            balance: amount,
        },
        update: {
            balance: {
                increment: amount,
            },
        },
        select: {
            id: true,
            merchantId: true,
            balance: true,
        },
    });

    await client.merchantWalletTransaction.create({
        data: {
            merchantWalletId: merchantWallet.id,
            amount,
            type: 'CREDIT_RECHARGE',
            status: 'COMPLETED',
            description,
            referenceId,
        },
    });

    return merchantWallet;
}

export async function settleBookingCommission(client = prisma, booking, revenueSnapshot = null) {
    const {
        snapshot,
        grossAmount,
        tripBookingFare,
        previousCancellationFee,
        promoSubsidyAmount,
        grossFareBeforeDiscount,
        commissionableAmount,
        commissionAmount,
        commissionGstAmount,
        platformFee,
        platformFeeGst,
        totalPlatformFeeAmount,
        totalPlatformDeduction,
        driverNetAmount,
        isMerchantOwned,
        merchantId,
    } = await calculateBookingCommissionBreakdown(booking, revenueSnapshot);
    const commissionTotal = toRound2(commissionAmount + commissionGstAmount);
    const adminPlatformFeeTotal = toRound2(totalPlatformFeeAmount);
    const isCashRide = String(booking?.paymentMethod || '').toUpperCase() === 'CASH';
    const bookingRefId = booking?.bookingId;
    const displayRef = booking?.displayId || bookingRefId;

    const platformWallet = await ensurePlatformWallet(client);

    if (bookingRefId) {
        const [existingSettlementTx, existingMerchantTx] = await Promise.all([
            client.walletTransaction.findFirst({
                where: {
                    referenceType: 'BOOKING',
                    referenceId: bookingRefId,
                    OR: [
                        { description: { startsWith: 'Commission' } },
                        { description: { startsWith: 'Platform fee' } },
                        { description: { startsWith: 'Ride payment received:' } },
                        { description: { startsWith: 'Driver payout after commission:' } },
                        { description: { startsWith: 'Promo discount subsidy' } },
                        { description: { startsWith: 'Previous cancellation fee' } },
                        { description: { startsWith: 'Ride commission' } },
                    ],
                },
                select: { id: true },
            }),
            client.merchantWalletTransaction.findFirst({
                where: {
                    referenceId: bookingRefId,
                    OR: [
                        { description: { startsWith: 'Promo discount subsidy' } },
                        { description: { startsWith: 'Ride revenue from owned fleet driver:' } },
                        { description: { startsWith: 'Ride commission earned' } },
                        { description: { startsWith: 'Previous cancellation fee' } },
                    ],
                },
                select: { id: true },
            }),
        ]);

        if (existingSettlementTx || existingMerchantTx) {
            return {
                alreadySettled: true,
                snapshot,
                grossAmount,
                tripBookingFare,
                previousCancellationFee,
                promoSubsidyAmount,
                grossFareBeforeDiscount,
                commissionableAmount,
                commissionAmount,
                commissionGstAmount,
                platformFee,
                platformFeeGst,
                totalPlatformFeeAmount,
                totalPlatformDeduction,
                driverNetAmount,
                platformWallet,
                platformTransaction: null,
                driverWallet: null,
                driverTransaction: null,
            };
        }
    }

    let platformTransaction = null;
    let driverWallet = null;
    let driverTransaction = null;
    let merchantWallet = null;
    let shouldCheckMerchantAutoTopup = false;

    // Debit promo/coupon discount subsidy from creator MerchantWallet into PlatformWallet
    // whenever a non-fleet driver fulfilled a discounted ride.
    if (promoSubsidyAmount > 0 && !isMerchantOwned && booking?.driverId && merchantId) {
        merchantWallet = await client.merchantWallet.upsert({
            where: { merchantId },
            create: {
                merchantId,
                balance: -promoSubsidyAmount,
                totalSpent: promoSubsidyAmount,
            },
            update: {
                balance: {
                    decrement: promoSubsidyAmount,
                },
                totalSpent: {
                    increment: promoSubsidyAmount,
                },
            },
            select: {
                id: true,
                merchantId: true,
                balance: true,
            },
        });

        await client.merchantWalletTransaction.create({
            data: {
                merchantWalletId: merchantWallet.id,
                amount: promoSubsidyAmount,
                type: 'DEBIT_SUBSCRIPTION',
                status: 'COMPLETED',
                description: `Promo discount subsidy debited for ride: ${displayRef}`,
                referenceId: bookingRefId,
            },
        });

        await client.wallet.update({
            where: { id: platformWallet.id },
            data: {
                balance: {
                    increment: promoSubsidyAmount,
                },
            },
        });

        await client.walletTransaction.create({
            data: {
                walletId: platformWallet.id,
                amount: promoSubsidyAmount,
                type: 'CREDIT',
                status: 'COMPLETED',
                description: `Promo discount subsidy funded by merchant for ride: ${displayRef}`,
                referenceType: 'BOOKING',
                referenceId: bookingRefId,
            },
        });

        shouldCheckMerchantAutoTopup = true;
    }

    if (isCashRide) {
        // --- CASH RIDE SETTLEMENT ---
        // Passenger handed discounted cash to driver. Driver receives promo subsidy (if any) into wallet,
        // and owes commission + platform fee from wallet.
        if (isMerchantOwned && merchantId) {
            // Company fleet driver collected cash on behalf of the company
        } else if (booking?.driverId) {
            driverWallet = await client.wallet.upsert({
                where: { userId: booking.driverId },
                create: {
                    userId: booking.driverId,
                    balance: 0,
                },
                update: {},
                select: {
                    id: true,
                    userId: true,
                    balance: true,
                },
            });

            if (promoSubsidyAmount > 0) {
                driverWallet = await client.wallet.update({
                    where: { id: driverWallet.id },
                    data: {
                        balance: {
                            increment: promoSubsidyAmount,
                        },
                    },
                    select: {
                        id: true,
                        userId: true,
                        balance: true,
                    },
                });

                await client.walletTransaction.create({
                    data: {
                        walletId: driverWallet.id,
                        amount: promoSubsidyAmount,
                        type: 'CREDIT',
                        status: 'COMPLETED',
                        description: `Promo discount subsidy credited for cash ride: ${displayRef}`,
                        referenceType: 'BOOKING',
                        referenceId: bookingRefId,
                    },
                });

                await client.wallet.update({
                    where: { id: platformWallet.id },
                    data: {
                        balance: {
                            decrement: promoSubsidyAmount,
                        },
                    },
                });

                await client.walletTransaction.create({
                    data: {
                        walletId: platformWallet.id,
                        amount: promoSubsidyAmount,
                        type: 'DEBIT',
                        status: 'COMPLETED',
                        description: `Promo discount subsidy transferred to driver for ride: ${displayRef}`,
                        referenceType: 'BOOKING',
                        referenceId: bookingRefId,
                    },
                });
            }

            // Debit platform commission and platform fee from driver's digital wallet (if deduction > 0)
            if (totalPlatformDeduction > 0) {
                const updatedDriverWallet = await client.wallet.update({
                    where: { id: driverWallet.id },
                    data: {
                        balance: {
                            decrement: totalPlatformDeduction,
                        },
                    },
                    select: {
                        id: true,
                        userId: true,
                        balance: true,
                    },
                });

                driverWallet = updatedDriverWallet;

                driverTransaction = await client.walletTransaction.create({
                    data: {
                        walletId: driverWallet.id,
                        amount: totalPlatformDeduction,
                        type: 'DEBIT',
                        status: 'COMPLETED',
                        description: `Commission & platform fee deduction for cash ride: ${displayRef}`,
                        referenceType: 'BOOKING',
                        referenceId: bookingRefId,
                    },
                });

                // Route platform fee (+GST) to Admin platformWallet, and ride commission (+GST) to MerchantWallet
                const platformCreditAmount = merchantId ? adminPlatformFeeTotal : totalPlatformDeduction;
                if (platformCreditAmount > 0) {
                    await client.wallet.update({
                        where: { id: platformWallet.id },
                        data: {
                            balance: {
                                increment: platformCreditAmount,
                            },
                        },
                    });

                    platformTransaction = await client.walletTransaction.create({
                        data: {
                            walletId: platformWallet.id,
                            amount: platformCreditAmount,
                            type: 'CREDIT',
                            status: 'COMPLETED',
                            description: merchantId
                                ? `Platform fee collected on cash ride: ${displayRef}`
                                : `Commission & platform fee collected on cash ride: ${displayRef}`,
                            referenceType: 'BOOKING',
                            referenceId: bookingRefId,
                        },
                    });
                }

                if (merchantId && commissionTotal > 0) {
                    merchantWallet = await creditMerchantWalletEntry(client, {
                        merchantId,
                        amount: commissionTotal,
                        description: `Ride commission earned from cash ride: ${displayRef}`,
                        referenceId: bookingRefId,
                    });
                }
            }

            // Debit passenger's prior cancellation fee collected in cash by driver and transfer it to MerchantWallet
            if (previousCancellationFee > 0) {
                driverWallet = await client.wallet.update({
                    where: { id: driverWallet.id },
                    data: {
                        balance: {
                            decrement: previousCancellationFee,
                        },
                    },
                    select: {
                        id: true,
                        userId: true,
                        balance: true,
                    },
                });

                await client.walletTransaction.create({
                    data: {
                        walletId: driverWallet.id,
                        amount: previousCancellationFee,
                        type: 'DEBIT',
                        status: 'COMPLETED',
                        description: `Previous cancellation fee debited for cash ride: ${displayRef}`,
                        referenceType: 'BOOKING',
                        referenceId: bookingRefId,
                    },
                });

                if (merchantId) {
                    merchantWallet = await creditMerchantWalletEntry(client, {
                        merchantId,
                        amount: previousCancellationFee,
                        description: `Previous cancellation fee recovered from cash ride: ${displayRef}`,
                        referenceId: bookingRefId,
                    });
                } else {
                    await client.wallet.update({
                        where: { id: platformWallet.id },
                        data: {
                            balance: {
                                increment: previousCancellationFee,
                            },
                        },
                    });

                    await client.walletTransaction.create({
                        data: {
                            walletId: platformWallet.id,
                            amount: previousCancellationFee,
                            type: 'CREDIT',
                            status: 'COMPLETED',
                            description: `Previous cancellation fee recovered from cash ride: ${displayRef}`,
                            referenceType: 'BOOKING',
                            referenceId: bookingRefId,
                        },
                    });
                }
            }

            // Check minimum/negative balance ONLY after subsidy credit, commission debit, and cancellation fee recovery
            const totalDriverWalletDebit = toRound2(totalPlatformDeduction + previousCancellationFee);
            const resultingBalance = toRound2(toNumber(driverWallet.balance));
            const minimumWalletBalance = await getMerchantMinimumWalletBalance(booking.merchantId, client);
            if (totalDriverWalletDebit > 0 && resultingBalance < minimumWalletBalance && booking.driverId) {
                const driverId = booking.driverId;
                await client.driverProfile.update({
                    where: { driverId },
                    data: {
                        isOnline: false,
                        isAvailable: false,
                        updatedAt: new Date(),
                    },
                });

                const openLog = await client.driverActivityLog.findFirst({
                    where: { driverId, offlineAt: null },
                    orderBy: { createdAt: 'desc' },
                });
                if (openLog) {
                    await client.driverActivityLog.update({
                        where: { id: openLog.id },
                        data: { offlineAt: new Date() },
                    });
                }

                const negativeBalancePayload = {
                    ...buildNegativeWalletPayload(driverId, resultingBalance, minimumWalletBalance),
                    deductedAmount: totalDriverWalletDebit,
                    bookingId: booking.bookingId,
                };

                recordNegativeWalletReminderSent(driverId);
                realtimeService.emitToDriver(driverId, "driver.wallet.negative_balance", negativeBalancePayload);
                realtimeService.emitToDriver(driverId, "driver.status.updated", {
                    driverId,
                    isOnline: false,
                    isAvailable: false,
                    reason: "NEGATIVE_WALLET_BALANCE",
                    walletBalance: resultingBalance,
                    minimumWalletBalance,
                    message: negativeBalancePayload.message,
                });

                sendPushNotification(
                    driverId,
                    Role.DRIVER,
                    minimumWalletBalance > 0 ? "Low Wallet Balance — You Are Offline" : "Wallet Balance Negative — You Are Offline",
                    `A commission of ₹${toRound2(totalPlatformDeduction)} was deducted for ride ${displayRef}, leaving your wallet balance at ₹${resultingBalance.toFixed(2)} (required minimum: ₹${minimumWalletBalance.toFixed(2)}). Please recharge your wallet to go online.`,
                    {
                        type: "NEGATIVE_WALLET_BALANCE",
                        walletBalance: String(resultingBalance),
                        minimumWalletBalance: String(minimumWalletBalance),
                    }
                ).catch((err) => console.error("Push notification error on negative balance:", err));
            }
        }
    } else {
        // --- ONLINE / DIGITAL RIDE SETTLEMENT ---
        // Passenger paid digitally; funds entered the platform wallet.
        if (grossAmount > 0) {
            await client.wallet.update({
                where: { id: platformWallet.id },
                data: {
                    balance: {
                        increment: grossAmount,
                    },
                },
            });

            platformTransaction = await client.walletTransaction.create({
                data: {
                    walletId: platformWallet.id,
                    amount: grossAmount,
                    type: 'CREDIT',
                    status: 'COMPLETED',
                    description: `Ride payment received: ${displayRef}`,
                    referenceType: 'BOOKING',
                    referenceId: bookingRefId,
                },
            });
        }

        // For isMerchantOwned drivers: earnings belong to the Merchant, not driver's individual wallet.
        // Admin retains platform fee & GST; Merchant gets the net ride amount.
        const merchantAmount = toRound2(Math.max(0, grossAmount - totalPlatformFeeAmount));
        if (isMerchantOwned && merchantId && merchantAmount > 0) {
            merchantWallet = await client.merchantWallet.upsert({
                where: { merchantId },
                create: {
                    merchantId,
                    balance: merchantAmount,
                },
                update: {
                    balance: {
                        increment: merchantAmount,
                    },
                },
                select: {
                    id: true,
                    merchantId: true,
                    balance: true,
                },
            });

            await client.wallet.update({
                where: { id: platformWallet.id },
                data: {
                    balance: {
                        decrement: merchantAmount,
                    },
                },
            });

            await client.merchantWalletTransaction.create({
                data: {
                    merchantWalletId: merchantWallet.id,
                    amount: merchantAmount,
                    type: 'CREDIT_RECHARGE',
                    status: 'COMPLETED',
                    description: `Ride revenue from owned fleet driver: ${displayRef}`,
                    referenceId: bookingRefId,
                },
            });
        } else if (booking?.driverId && driverNetAmount > 0) {
            driverWallet = await client.wallet.upsert({
                where: { userId: booking.driverId },
                create: {
                    userId: booking.driverId,
                    balance: driverNetAmount,
                },
                update: {
                    balance: {
                        increment: driverNetAmount,
                    },
                },
                select: {
                    id: true,
                    userId: true,
                    balance: true,
                },
            });

            await client.wallet.update({
                where: { id: platformWallet.id },
                data: {
                    balance: {
                        decrement: driverNetAmount,
                    },
                },
            });

            driverTransaction = await client.walletTransaction.create({
                data: {
                    walletId: driverWallet.id,
                    amount: driverNetAmount,
                    type: 'CREDIT',
                    status: 'COMPLETED',
                    description: `Driver payout after commission: ${displayRef}`,
                    referenceType: 'BOOKING',
                    referenceId: bookingRefId,
                },
            });
        }

        if (!isMerchantOwned && merchantId && commissionTotal > 0) {
            await client.wallet.update({
                where: { id: platformWallet.id },
                data: {
                    balance: {
                        decrement: commissionTotal,
                    },
                },
            });

            await client.walletTransaction.create({
                data: {
                    walletId: platformWallet.id,
                    amount: commissionTotal,
                    type: 'DEBIT',
                    status: 'COMPLETED',
                    description: `Ride commission transferred to merchant for online ride: ${displayRef}`,
                    referenceType: 'BOOKING',
                    referenceId: bookingRefId,
                },
            });

            merchantWallet = await creditMerchantWalletEntry(client, {
                merchantId,
                amount: commissionTotal,
                description: `Ride commission earned from online ride: ${displayRef}`,
                referenceId: bookingRefId,
            });
        }

        if (!isMerchantOwned && previousCancellationFee > 0 && merchantId) {
            await client.wallet.update({
                where: { id: platformWallet.id },
                data: {
                    balance: {
                        decrement: previousCancellationFee,
                    },
                },
            });

            await client.walletTransaction.create({
                data: {
                    walletId: platformWallet.id,
                    amount: previousCancellationFee,
                    type: 'DEBIT',
                    status: 'COMPLETED',
                    description: `Previous cancellation fee transferred to merchant for ride: ${displayRef}`,
                    referenceType: 'BOOKING',
                    referenceId: bookingRefId,
                },
            });

            merchantWallet = await creditMerchantWalletEntry(client, {
                merchantId,
                amount: previousCancellationFee,
                description: `Previous cancellation fee recovered from online ride: ${displayRef}`,
                referenceId: bookingRefId,
            });
        }
    }

    // Ensure ride invoice & merchant commission billing invoice are generated idempotently on settlement
    const settledRideInvoice = await ensureRideInvoiceForBooking(client, {
        ...booking,
        paymentStatus: 'PAID',
    });
    const commissionBillingInvoice = !isMerchantOwned
        ? await ensureMerchantCommissionInvoice(client, {
              booking,
              commissionAmount,
              commissionGstAmount,
              status: 'PAID',
          })
        : null;

    if (shouldCheckMerchantAutoTopup && merchantId) {
        setImmediate(() => {
            checkAndTriggerWalletAutoTopup(merchantId).catch((err) =>
                console.error('[PlatformSettlement] Auto-topup trigger failed:', err?.message || err),
            );
        });
    }

    return {
        snapshot,
        grossAmount,
        tripBookingFare,
        previousCancellationFee,
        promoSubsidyAmount,
        grossFareBeforeDiscount,
        commissionableAmount,
        commissionAmount,
        commissionGstAmount,
        platformFee,
        platformFeeGst,
        totalPlatformFeeAmount,
        totalPlatformDeduction,
        driverNetAmount,
        platformWallet,
        platformTransaction,
        driverWallet,
        driverTransaction,
        merchantWallet,
        rideInvoice: settledRideInvoice,
        commissionBillingInvoice,
    };
}

