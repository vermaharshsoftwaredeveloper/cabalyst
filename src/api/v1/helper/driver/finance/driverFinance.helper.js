import prisma from "../../../config/db.js";
import { Role } from "@prisma/client";
import { returnFormatter } from "../../../formatters/common.formatter.js";
import { sendPushNotification } from "../../../services/pushNotification.service.js";
import { resolveDriverId, validateDriverContext } from "../common/driverContext.helper.js";
import { debitRewardCoins, getRewardSettings, getRewardTransactionHistory } from "../../common/reward/reward.helper.js";
import { toRound2 } from "../../../utils/currency.js";
import { initiatePayment, verifyPayment } from "../../../services/payment/payment.service.js";
import { processAutomatedDriverPayout } from "../../../services/payout/payout.service.js";
import {
    driverAuthenticationRequiredMessage,
    driverEarningsSummaryFetchFailedMessage,
    driverRecentEarningsFetchFailedMessage,
    driverRewardRedeemFailedMessage,
    driverRewardRedeemedSuccessfullyMessage,
    driverRewardRedeemInvalidCoinsMessage,
    driverWalletFetchFailedMessage,
    driverWalletFetchedSuccessfullyMessage,
    driverWalletHistoryFetchFailedMessage,
    driverWalletHistoryFetchedSuccessfullyMessage,
} from "../../../constants/driverMessage.constant.js";

const normalizeLimit = (value, fallback = 10, max = 50) => {
    const parsed = Number(value);
    if (!Number.isInteger(parsed) || parsed <= 0) return fallback;
    return Math.min(parsed, max);
};

const parsePagination = (query = {}) => {
    const page = Number.isInteger(Number(query?.page)) && Number(query.page) > 0 ? Number(query.page) : 1;
    const limit = normalizeLimit(query?.limit);

    return { page, limit };
};

const toNumber = (value) => toRound2(value);

const normalizeRedeemCoins = (value) => {
    const parsed = Number(value);
    return Number.isInteger(parsed) ? parsed : Number.NaN;
};

const ensureDriverWallet = async (userId) => {
    let wallet = await prisma.wallet.findUnique({
        where: { userId },
        select: {
            id: true,
            userId: true,
            balance: true,
            createdAt: true,
            updatedAt: true,
        },
    });

    if (wallet) {
        return wallet;
    }

    try {
        wallet = await prisma.wallet.create({
            data: {
                userId,
                balance: 0,
            },
            select: {
                id: true,
                userId: true,
                balance: true,
                createdAt: true,
                updatedAt: true,
            },
        });
        return wallet;
    } catch (error) {
        if (error.code === "P2002") {
            return prisma.wallet.findUnique({
                where: { userId },
                select: {
                    id: true,
                    userId: true,
                    balance: true,
                    createdAt: true,
                    updatedAt: true,
                },
            });
        }
        throw error;
    }
};

export const resolveDateRangeFilter = (query = {}) => {
    const rawFilter = String(query?.filter || query?.period || query?.range || "TODAY").trim().toUpperCase();
    const today = new Date();

    let filter = "TODAY";
    let startDate;
    let endDate;

    if (rawFilter === "THIS_WEEK" || rawFilter === "WEEK") {
        filter = "THIS_WEEK";
        const currentDay = today.getDay(); // 0 is Sunday, 1 is Monday...
        const distanceToMonday = currentDay === 0 ? 6 : currentDay - 1;
        startDate = new Date(today.getFullYear(), today.getMonth(), today.getDate() - distanceToMonday, 0, 0, 0, 0);
        endDate = new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate() + 6, 23, 59, 59, 999);
    } else if (rawFilter === "THIS_MONTH" || rawFilter === "MONTH") {
        filter = "THIS_MONTH";
        startDate = new Date(today.getFullYear(), today.getMonth(), 1, 0, 0, 0, 0);
        endDate = new Date(today.getFullYear(), today.getMonth() + 1, 0, 23, 59, 59, 999);
    } else if (rawFilter === "CUSTOM" || rawFilter === "CUSTOME") {
        filter = "CUSTOM";
        if (query.startDate || query.from) {
            startDate = new Date(query.startDate || query.from);
            startDate.setHours(0, 0, 0, 0);
        } else {
            startDate = new Date(today.getFullYear(), today.getMonth(), today.getDate(), 0, 0, 0, 0);
        }

        if (query.endDate || query.to) {
            endDate = new Date(query.endDate || query.to);
            endDate.setHours(23, 59, 59, 999);
        } else {
            endDate = new Date(today.getFullYear(), today.getMonth(), today.getDate(), 23, 59, 59, 999);
        }
    } else if (rawFilter === "ALL") {
        filter = "ALL";
        startDate = null;
        endDate = null;
    } else {
        // Default is TODAY
        filter = "TODAY";
        startDate = new Date(today.getFullYear(), today.getMonth(), today.getDate(), 0, 0, 0, 0);
        endDate = new Date(today.getFullYear(), today.getMonth(), today.getDate(), 23, 59, 59, 999);
    }

    return {
        filter,
        startDate,
        endDate,
    };
};

const getRecentEarningsTrips = async (driverId, limit = 5, dateFilter = null) => {
    const where = {
        driverId,
        status: "COMPLETED",
        ...(dateFilter ? dateFilter : {}),
    };

    const trips = await prisma.booking.findMany({
        where,
        orderBy: {
            completedAt: "desc",
        },
        take: limit,
        select: {
            bookingId: true,
            displayId: true,
            bookingType: true,
            status: true,
            pickupAddress: true,
            dropAddress: true,
            finalFare: true,
            createdAt: true,
            completedAt: true,
        },
    });

    return trips.map((trip) => ({
        bookingId: trip.bookingId,
        displayId: trip.displayId || trip.bookingId,
        type: trip.bookingType,
        status: trip.status,
        route: [trip.pickupAddress, trip.dropAddress].filter(Boolean).join(" -> ") || null,
        fare: toNumber(trip.finalFare),
        createdAt: trip.createdAt,
        completedAt: trip.completedAt,
    }));
};

export const getDriverWalletHelper = async (user) => {
    try {
        const userId = resolveDriverId(user);

        if (!userId) {
            return returnFormatter(false, driverAuthenticationRequiredMessage, null);
        }

        const validation = await validateDriverContext(userId);
        if (!validation.status) {
            return validation;
        }

        const wallet = await ensureDriverWallet(userId);

        const rewardUser = await prisma.user.findUnique({
            where: { uid: userId },
            select: {
                rewardCoins: true,
            },
        });

        return returnFormatter(true, driverWalletFetchedSuccessfullyMessage, {
            id: wallet.id,
            userId: wallet.userId,
            balance: toNumber(wallet.balance),
            rewardCoins: Number(rewardUser?.rewardCoins || 0),
            createdAt: wallet.createdAt,
            updatedAt: wallet.updatedAt,
        });
    } catch (error) {
        console.error("getDriverWalletHelper error :", error);
        return returnFormatter(false, driverWalletFetchFailedMessage, error);
    }
};

export const getDriverWalletHistoryHelper = async (user, query = {}) => {
    try {
        const userId = resolveDriverId(user);

        if (!userId) {
            return returnFormatter(false, driverAuthenticationRequiredMessage, null);
        }

        const validation = await validateDriverContext(userId);
        if (!validation.status) {
            return validation;
        }

        const wallet = await ensureDriverWallet(userId);

        const { page, limit } = parsePagination(query);
        const skip = (page - 1) * limit;

        const where = {
            walletId: wallet.id,
        };

        if (query?.type) {
            const normalizedType = String(query.type).trim().toUpperCase();
            if (["CREDIT", "DEBIT"].includes(normalizedType)) {
                where.type = normalizedType;
            }
        }

        if (query?.status) {
            const normalizedStatus = String(query.status).trim().toUpperCase();
            if (["PENDING", "COMPLETED", "FAILED", "CANCELLED"].includes(normalizedStatus)) {
                where.status = normalizedStatus;
            }
        }

        const [total, transactions] = await Promise.all([
            prisma.walletTransaction.count({ where }),
            prisma.walletTransaction.findMany({
                where,
                orderBy: { createdAt: "desc" },
                skip,
                take: limit,
                include: {
                    booking: {
                        select: {
                            bookingId: true,
                            displayId: true,
                            status: true,
                        },
                    },
                },
            }),
        ]);

        return returnFormatter(true, driverWalletHistoryFetchedSuccessfullyMessage, {
            items: transactions,
            pagination: {
                page,
                limit,
                total,
                totalPages: Math.max(1, Math.ceil(total / limit)),
            },
        });
    } catch (error) {
        console.error("getDriverWalletHistoryHelper error :", error);
        return returnFormatter(false, driverWalletHistoryFetchFailedMessage, error);
    }
};

export const getDriverEarningsSummaryHelper = async (user, query = {}) => {
    try {
        const userId = resolveDriverId(user);

        if (!userId) {
            return returnFormatter(false, driverAuthenticationRequiredMessage, null);
        }

        const validation = await validateDriverContext(userId);
        if (!validation.status) {
            return validation;
        }

        const { filter, startDate, endDate } = resolveDateRangeFilter(query);

        const bookingDateFilter = {
            OR: [
                { completedAt: { gte: startDate, lte: endDate } },
                { completedAt: null, createdAt: { gte: startDate, lte: endDate } },
            ],
        };

        const [tripStats, activityLogs, recentTrips, completedBookings, driverProfile] = await Promise.all([
            prisma.booking.aggregate({
                where: {
                    driverId: userId,
                    status: "COMPLETED",
                    ...bookingDateFilter,
                },
                _count: {
                    bookingId: true,
                },
                _sum: {
                    finalFare: true,
                },
            }),
            prisma.driverActivityLog.findMany({
                where: {
                    driverId: userId,
                    onlineAt: { lte: endDate },
                    OR: [
                        { offlineAt: null },
                        { offlineAt: { gte: startDate } },
                    ],
                },
                select: {
                    onlineAt: true,
                    offlineAt: true,
                },
            }),
            getRecentEarningsTrips(userId, 5, bookingDateFilter),
            prisma.booking.findMany({
                where: {
                    driverId: userId,
                    status: "COMPLETED",
                    ...bookingDateFilter,
                },
                select: {
                    finalFare: true,
                    fare: true,
                    subtotal: true,
                    tipAmount: true,
                    pricingSnapshot: true,
                },
            }),
            prisma.driverProfile.findUnique({
                where: { driverId: userId },
                select: {
                    isMerchantOwned: true,
                    commissionRate: true,
                    subscriptionExpiresAt: true,
                    user: {
                        select: {
                            merchantId: true,
                            merchant: {
                                select: {
                                    revenueModel: true,
                                    revenueSetting: true,
                                },
                            },
                        },
                    },
                },
            }),
        ]);

        const now = new Date();
        let totalDurationMs = 0;
        for (const log of activityLogs) {
            const sessionStart = Math.max(new Date(log.onlineAt).getTime(), startDate.getTime());
            const sessionEnd = Math.min(new Date(log.offlineAt || now).getTime(), endDate.getTime());
            if (sessionEnd > sessionStart) {
                totalDurationMs += (sessionEnd - sessionStart);
            }
        }

        const totalMinutes = Math.floor(totalDurationMs / (1000 * 60));
        const hours = Math.floor(totalMinutes / 60);
        const minutes = totalMinutes % 60;
        const howmuchtimehewasonline = `${hours}h${minutes}m`;

        const totalTrips = tripStats._count?.bookingId || 0;
        const grossEarnings = toNumber(tripStats._sum?.finalFare);

        const isMerchantOwned = Boolean(driverProfile?.isMerchantOwned);
        const merchant = driverProfile?.user?.merchant || null;
        const hasActiveSub = Boolean(
            merchant?.revenueModel === 'SUBSCRIPTION' ||
            (driverProfile?.subscriptionExpiresAt && new Date(driverProfile.subscriptionExpiresAt) > new Date())
        );

        let totalCommissionDeducted = 0;
        for (const b of completedBookings) {
            if (isMerchantOwned || hasActiveSub) {
                continue; // 0% commission in subscription or fleet
            }
            const bookingFare = toNumber(b.finalFare ?? b.fare ?? b.subtotal ?? 0);
            const tip = toNumber(b.tipAmount ?? 0);
            const commissionable = Math.max(0, bookingFare - tip);

            const commRate = toNumber(
                b.pricingSnapshot?.revenue?.commissionRate ??
                driverProfile?.commissionRate ??
                merchant?.revenueSetting?.commissionRate ??
                0
            );
            const gstRate = toNumber(
                b.pricingSnapshot?.revenue?.gstOnCommission ??
                merchant?.revenueSetting?.gstOnCommission ??
                0
            );
            const commAmt = toRound2((commissionable * commRate) / 100);
            const gstAmt = toRound2((commAmt * gstRate) / 100);
            totalCommissionDeducted = toRound2(totalCommissionDeducted + commAmt + gstAmt);
        }

        const netEarnings = toRound2(Math.max(0, grossEarnings - totalCommissionDeducted));
        const avgPerTrip = totalTrips > 0 ? toRound2(netEarnings / totalTrips) : 0;

        return returnFormatter(true, "Driver earnings summary fetched successfully.", {
            filter,
            dateRange: {
                startDate,
                endDate,
            },
            stats: {
                filter,
                totalTrips,
                earnings: netEarnings,
                netEarnings,
                grossEarnings: toRound2(grossEarnings),
                totalCommissionDeducted: toRound2(totalCommissionDeducted),
                avgPerTrip,
                avg_Per_Trip: avgPerTrip,
                howmuchtimehewasonline,
                onlineTime: howmuchtimehewasonline,
            },
            recentTrips,
        });
    } catch (error) {
        console.error("getDriverEarningsSummaryHelper error :", error);
        return returnFormatter(false, driverEarningsSummaryFetchFailedMessage, error);
    }
};

export const getDriverRecentEarningsHelper = async (user, query = {}) => {
    try {
        const userId = resolveDriverId(user);

        if (!userId) {
            return returnFormatter(false, driverAuthenticationRequiredMessage, null);
        }

        const validation = await validateDriverContext(userId);
        if (!validation.status) {
            return validation;
        }

        const { page, limit } = parsePagination(query);
        const skip = (page - 1) * limit;

        const { filter, startDate, endDate } = resolveDateRangeFilter(query);

        const bookingDateFilter = (startDate && endDate) ? {
            OR: [
                { completedAt: { gte: startDate, lte: endDate } },
                { completedAt: null, createdAt: { gte: startDate, lte: endDate } },
            ],
        } : {};

        const where = {
            driverId: userId,
            status: "COMPLETED",
            ...bookingDateFilter,
        };

        const [total, bookings] = await Promise.all([
            prisma.booking.count({ where }),
            prisma.booking.findMany({
                where,
                orderBy: { completedAt: "desc" },
                skip,
                take: limit,
                select: {
                    bookingId: true,
                    displayId: true,
                    status: true,
                    bookingType: true,
                    pickupAddress: true,
                    dropAddress: true,
                    finalFare: true,
                    createdAt: true,
                    completedAt: true,
                },
            }),
        ]);

        return returnFormatter(true, "Driver recent earnings fetched successfully.", {
            filter,
            dateRange: {
                startDate,
                endDate,
            },
            items: bookings.map((booking) => ({
                bookingId: booking.bookingId,
                displayId: booking.displayId || booking.bookingId,
                status: booking.status,
                type: booking.bookingType,
                route: [booking.pickupAddress, booking.dropAddress].filter(Boolean).join(" -> ") || null,
                fare: toNumber(booking.finalFare),
                createdAt: booking.createdAt,
                completedAt: booking.completedAt,
            })),
            pagination: {
                page,
                limit,
                total,
                totalPages: Math.max(1, Math.ceil(total / limit)),
            },
        });
    } catch (error) {
        console.error("getDriverRecentEarningsHelper error :", error);
        return returnFormatter(false, driverRecentEarningsFetchFailedMessage, error);
    }
};

export const getDriverRewardHistoryHelper = async (user, query = {}) => {
    try {
        const userId = resolveDriverId(user);

        if (!userId) {
            return returnFormatter(false, driverAuthenticationRequiredMessage, null);
        }

        const validation = await validateDriverContext(userId);
        if (!validation.status) {
            return validation;
        }

        const rewardUser = await prisma.user.findUnique({
            where: { uid: userId },
            select: {
                rewardCoins: true,
            },
        });

        const history = await getRewardTransactionHistory({
            userId,
            page: query?.page,
            limit: query?.limit,
            sourceType: query?.sourceType,
        });

        return returnFormatter(true, "Driver reward history fetched successfully.", {
            rewardCoins: Number(rewardUser?.rewardCoins || 0),
            ...history,
        });
    } catch (error) {
        console.error("getDriverRewardHistoryHelper error :", error);
        return returnFormatter(false, driverWalletHistoryFetchFailedMessage, error);
    }
};

export const redeemDriverRewardCoinsHelper = async (user, body = {}) => {
    try {
        const userId = resolveDriverId(user);

        if (!userId) {
            return returnFormatter(false, driverAuthenticationRequiredMessage, null);
        }

        const validation = await validateDriverContext(userId);
        if (!validation.status) {
            return validation;
        }

        const coins = normalizeRedeemCoins(body?.coins);

        if (!Number.isInteger(coins) || coins < 1) {
            return returnFormatter(false, driverRewardRedeemInvalidCoinsMessage, null);
        }

        const result = await prisma.$transaction(async (tx) => {
            const rewardSettings = await getRewardSettings(user?.merchantId || null, tx);
            if (!rewardSettings) {
                return returnFormatter(false, "Driver is not linked to a merchant.", null);
            }
            const coinsPerRupee = Math.max(Number(rewardSettings.coinsPerRupee || 1), 1);
            const walletAmount = toRound2(coins / coinsPerRupee);

            if (walletAmount <= 0) {
                return returnFormatter(false, driverRewardRedeemInvalidCoinsMessage, null);
            }

            const rewardDebit = await debitRewardCoins({
                userId,
                coins,
                sourceType: "REDEMPTION",
                description: "Driver reward coins redeemed to wallet",
            }, tx);

            if (!rewardDebit) {
                return returnFormatter(false, "Insufficient reward coins.", null);
            }

            const wallet = await tx.wallet.upsert({
                where: { userId },
                create: {
                    userId,
                    balance: walletAmount,
                },
                update: {
                    balance: {
                        increment: walletAmount,
                    },
                },
                select: {
                    id: true,
                    balance: true,
                },
            });

            await tx.walletTransaction.create({
                data: {
                    walletId: wallet.id,
                    amount: walletAmount,
                    type: "CREDIT",
                    status: "COMPLETED",
                    description: "Driver reward coins redeemed to wallet",
                    referenceType: "MANUAL",
                    referenceId: userId,
                },
            });

            return returnFormatter(true, driverRewardRedeemedSuccessfullyMessage, {
                redeemedCoins: coins,
                creditedAmount: walletAmount,
                rewardCoinsBalance: Number(rewardDebit.rewardCoins || 0),
                walletBalance: toNumber(wallet.balance),
                coinsPerRupee,
            });
        });

        return result;
    } catch (error) {
        console.error("redeemDriverRewardCoinsHelper error :", error);
        return returnFormatter(false, driverRewardRedeemFailedMessage, error);
    }
};

// ----------------------------------------------------
// DRIVER WALLET - MULTI-GATEWAY TOP-UP & WITHDRAWAL HELPERS
// ----------------------------------------------------

const resolveDriverMerchantId = async (user, validation) => {
    if (user?.merchantId) return user.merchantId;
    if (validation?.data?.user?.merchantId) return validation.data.user.merchantId;
    const userId = resolveDriverId(user);
    if (!userId) return null;
    const dbUser = await prisma.user.findUnique({
        where: { uid: userId },
        select: { merchantId: true },
    });
    return dbUser?.merchantId || null;
};

export const getDriverMerchantGatewaysHelper = async (user) => {
    try {
        const userId = resolveDriverId(user);
        if (!userId) {
            return returnFormatter(false, driverAuthenticationRequiredMessage, null);
        }

        const validation = await validateDriverContext(userId);
        if (!validation.status) {
            return validation;
        }

        const merchantId = await resolveDriverMerchantId(user, validation);
        if (!merchantId) {
            return returnFormatter(false, "Driver is not linked to any merchant.", null);
        }

        const configs = await prisma.merchantPaymentConfig.findMany({
            where: {
                merchantId,
                isActive: true,
                gateway: {
                    status: "ACTIVE",
                },
            },
            include: {
                gateway: {
                    select: {
                        id: true,
                        name: true,
                        code: true,
                        logo: true,
                    },
                },
            },
            orderBy: {
                createdAt: "asc",
            },
        });

        const gateways = configs.map((cfg) => ({
            configId: cfg.id,
            gatewayId: cfg.gateway.id,
            code: cfg.gateway.code,
            name: cfg.gateway.name,
            logo: cfg.gateway.logo,
            isActive: cfg.isActive,
        }));

        return returnFormatter(true, "Driver merchant payment gateways fetched successfully.", {
            merchantId,
            gateways,
            defaultGateway: gateways[0]?.code || null,
        });
    } catch (error) {
        console.error("getDriverMerchantGatewaysHelper error :", error);
        return returnFormatter(false, "Failed to fetch driver merchant payment gateways.", error);
    }
};

export const initiateDriverWalletTopupHelper = async (user, body = {}) => {
    try {
        const userId = resolveDriverId(user);
        if (!userId) {
            return returnFormatter(false, driverAuthenticationRequiredMessage, null);
        }

        const validation = await validateDriverContext(userId);
        if (!validation.status) {
            return validation;
        }

        const merchantId = await resolveDriverMerchantId(user, validation);
        if (!merchantId) {
            return returnFormatter(false, "Driver is not linked to any merchant.", null);
        }

        const amount = toRound2(body?.amount);
        if (!amount || amount <= 0) {
            return returnFormatter(false, "A valid positive amount is required for top-up.", null);
        }

        const requestedGatewayCode = body?.gatewayCode ? String(body.gatewayCode).trim().toLowerCase() : null;

        const pseudoBookingId = `WALLET_${userId.replace(/-/g, "").slice(0, 10)}_${Date.now()}_${Math.floor(100 + Math.random() * 900)}`;

        const paymentInitiation = await initiatePayment(
            merchantId,
            pseudoBookingId,
            amount,
            "INR",
            null,
            {
                userId,
                role: "DRIVER",
                gatewayCode: requestedGatewayCode || undefined,
                savedPaymentMethod: requestedGatewayCode ? { gatewayCode: requestedGatewayCode } : null,
            }
        );

        if (!paymentInitiation.status) {
            return returnFormatter(false, paymentInitiation.message, paymentInitiation.data);
        }

        const gatewayResponse = paymentInitiation.data.gatewayResponse || {};
        const paymentSessionId = gatewayResponse.payment_session_id || gatewayResponse.paymentSessionId || paymentInitiation.data.gatewayOrderId;
        const s2s = paymentInitiation.data?.s2s || null;

        let message = "Driver wallet top-up initiated successfully";
        if (s2s?.action === "custom_redirect") {
            message = "Driver wallet top-up initiated successfully. Redirect to 3DS OTP verification.";
        } else if (s2s?.action === "collect") {
            message = "UPI Collect request sent. Please approve the payment in your UPI app.";
        }

        const resolvedCustomerId = paymentInitiation.data?.customerId || paymentInitiation.data?.customer_id || null;

        return returnFormatter(true, message, {
            customerId: resolvedCustomerId,
            customer_id: resolvedCustomerId,
            payment_session_id: paymentSessionId,
            gatewayOrderId: paymentInitiation.data.gatewayOrderId,
            transactionId: pseudoBookingId,
            gatewayCode: paymentInitiation.data.gatewayCode,
            gatewayKeyId: paymentInitiation.data.gatewayKeyId || null,
            environment: paymentInitiation.data.environment || "sandbox",
            isS2S: Boolean(s2s?.isS2S),
            action: s2s?.action || null,
            paymentUrl: s2s?.paymentUrl || null,
            cfPaymentId: s2s?.cfPaymentId || null,
            paymentStatus: s2s?.paymentStatus || "PENDING",
            amount,
            gatewayResponse,
        });
    } catch (error) {
        console.error("initiateDriverWalletTopupHelper error :", error);
        return returnFormatter(false, "Failed to initiate driver wallet top-up.", error);
    }
};

export const verifyDriverWalletTopupHelper = async (user, body = {}) => {
    try {
        const userId = resolveDriverId(user);
        if (!userId) {
            return returnFormatter(false, driverAuthenticationRequiredMessage, null);
        }

        const validation = await validateDriverContext(userId);
        if (!validation.status) {
            return validation;
        }

        const merchantId = await resolveDriverMerchantId(user, validation);
        if (!merchantId) {
            return returnFormatter(false, "Driver is not linked to any merchant.", null);
        }

        const transactionId = body?.transactionId || body?.pseudoBookingId;
        if (!transactionId) {
            return returnFormatter(false, "transactionId is required.", null);
        }

        const verification = await verifyPayment(merchantId, transactionId, body);
        if (!verification.status) {
            return returnFormatter(false, verification.message, verification.data);
        }

        const result = await prisma.$transaction(async (tx) => {
            const gatewayOrderId = body.razorpay_order_id || body.orderId || body.order_id || body.cf_order_id || null;
            const pTx = await tx.paymentTransaction.findFirst({
                where: {
                    merchantId,
                    OR: [
                        ...(gatewayOrderId ? [{ gatewayOrderId }] : []),
                        { id: verification.data?.transactionId || "" },
                        { gatewayTransactionId: verification.data?.transactionId || "" },
                        { gatewayOrderId: transactionId },
                        { requestPayload: { path: ["pseudoBookingId"], equals: transactionId } },
                    ],
                },
                orderBy: { createdAt: "desc" },
            });

            if (!pTx) {
                throw new Error("Transaction not found");
            }

            // 1. ATOMIC CLAIM: Only the single transaction that flips status from non-SUCCESS to SUCCESS wins!
            const claim = await tx.paymentTransaction.updateMany({
                where: {
                    id: pTx.id,
                    status: { not: "SUCCESS" },
                },
                data: {
                    status: "SUCCESS",
                    gatewayTransactionId: verification.data?.transactionId ? String(verification.data.transactionId) : (pTx.gatewayTransactionId || null),
                    responsePayload: verification.data?.gatewayResponse || undefined,
                },
            });

            // 2. Idempotency: Check if wallet was already credited
            const candidateRefs = [
                pTx.id,
                ...(pTx.gatewayOrderId ? [pTx.gatewayOrderId] : []),
                ...(pTx.gatewayTransactionId ? [pTx.gatewayTransactionId] : []),
                ...(verification.data?.transactionId ? [String(verification.data.transactionId)] : []),
            ];

            const existingWT = await tx.walletTransaction.findFirst({
                where: {
                    referenceId: { in: candidateRefs },
                },
            });

            let wallet = await tx.wallet.findUnique({
                where: { userId },
            });

            if (!wallet) {
                wallet = await tx.wallet.create({
                    data: { userId, balance: 0 },
                });
            }

            if (claim.count === 0 || existingWT) {
                return {
                    walletBalance: toNumber(wallet.balance),
                    amountCredited: 0,
                    alreadyCredited: true,
                };
            }

            const creditAmount = toRound2(pTx.amount);

            const updatedWallet = await tx.wallet.update({
                where: { id: wallet.id },
                data: { balance: { increment: creditAmount } },
            });

            await tx.walletTransaction.create({
                data: {
                    walletId: wallet.id,
                    type: "CREDIT",
                    amount: creditAmount,
                    description: "Driver Wallet Top-up via Payment Gateway",
                    status: "COMPLETED",
                    referenceId: pTx.id,
                    referenceType: "MANUAL",
                },
            });

            return {
                walletBalance: toNumber(updatedWallet.balance),
                amountCredited: creditAmount,
                alreadyCredited: false,
            };
        }, { maxWait: 10000, timeout: 30000 });

        return returnFormatter(true, "Driver wallet top-up verified and credited successfully.", result);
    } catch (error) {
        console.error("verifyDriverWalletTopupHelper error :", error);
        return returnFormatter(false, "Driver wallet top-up verification failed.", error);
    }
};

export const requestDriverWalletWithdrawalHelper = async (user, body = {}) => {
    try {
        const userId = resolveDriverId(user);
        if (!userId) {
            return returnFormatter(false, driverAuthenticationRequiredMessage, null);
        }

        const validation = await validateDriverContext(userId);
        if (!validation.status) {
            return validation;
        }

        const merchantId = await resolveDriverMerchantId(user, validation);
        if (!merchantId) {
            return returnFormatter(false, "Driver is not linked to any merchant.", null);
        }

        const amount = toRound2(body?.amount);
        if (!amount || isNaN(amount) || amount <= 0) {
            return returnFormatter(false, "A valid positive withdrawal amount is required.", null);
        }

        if (amount < 100) {
            return returnFormatter(false, "Minimum withdrawal amount is ₹100.", null);
        }

        const rawMethod = String(body?.method || body?.payoutMethod || "BANK_TRANSFER").trim().toUpperCase();
        if (!["BANK_TRANSFER", "UPI"].includes(rawMethod)) {
            return returnFormatter(false, "Invalid payout method. Supported methods are 'BANK_TRANSFER' and 'UPI'.", null);
        }

        const savedBank = await prisma.driverBankDetail.findUnique({
            where: { driverId: userId },
        });

        if (!savedBank) {
            return returnFormatter(false, "Please add bank account first.", null);
        }

        let destinationMasked = "";
        let accountNumber = null;
        let ifsc = null;
        let upiId = null;

        if (rawMethod === "BANK_TRANSFER") {
            accountNumber = savedBank.accountNumber;
            ifsc = savedBank.ifsc;

            if (!accountNumber || !ifsc) {
                return returnFormatter(
                    false,
                    "Please add bank account first.",
                    null
                );
            }

            const accStr = String(accountNumber).trim();
            const visibleDigits = accStr.slice(-4);
            destinationMasked = `A/C ending in ${visibleDigits} (${String(ifsc).trim().toUpperCase()})`;
        } else if (rawMethod === "UPI") {
            upiId = savedBank.upiId;

            if (!upiId || !String(upiId).includes("@")) {
                return returnFormatter(
                    false,
                    "Please add UPI ID in your bank details first.",
                    null
                );
            }

            destinationMasked = String(upiId).trim();
        }

        // Pre-validate driver wallet balance before invoking automated transfer
        const driverWallet = await prisma.wallet.findUnique({
            where: { userId },
        });

        console.log('\n======================================================');
        console.log('🚀 [DRIVER-WITHDRAWAL] INCOMING WITHDRAWAL REQUEST');
        console.log(`   Driver ID       : ${userId}`);
        console.log(`   Merchant ID     : ${merchantId}`);
        console.log(`   Amount          : ₹${amount}`);
        console.log(`   Method          : ${rawMethod}`);
        console.log(`   Available Bal   : ₹${toNumber(driverWallet?.balance)}`);
        console.log(`   Destination     : ${destinationMasked}`);
        console.log('======================================================');

        if (!driverWallet || toNumber(driverWallet.balance) < amount) {
            const currentBal = driverWallet ? toNumber(driverWallet.balance) : 0;
            console.warn(`⚠️ [DRIVER-WITHDRAWAL] Insufficient balance! Required: ₹${amount}, Available: ₹${currentBal}`);
            console.log('======================================================\n');
            return returnFormatter(false, `Insufficient wallet balance. Available balance: ₹${currentBal}`, null);
        }

        // Execute Automated Payout Transfer via Merchant's Gateway Account
        const transferResult = await processAutomatedDriverPayout({
            merchantId,
            driverId: userId,
            amount,
            method: rawMethod,
            bankDetails: savedBank,
        });

        if (!transferResult.success) {
            console.error('❌ [DRIVER-WITHDRAWAL] Automated Payout FAILED:');
            console.error(`   Reason          : ${transferResult.message}`);
            console.error('   Wallet balance was NOT deducted.');
            console.log('======================================================\n');
            return returnFormatter(
                false,
                `Automated transfer failed from merchant account: ${transferResult.message}`,
                null
            );
        }

        console.log('✅ [DRIVER-WITHDRAWAL] Automated Payout SUCCEEDED:');
        console.log(`   Status          : ${transferResult.status}`);
        console.log(`   UTR / Ref ID    : ${transferResult.utrNumber}`);
        console.log(`   Transfer ID     : ${transferResult.transferId}`);

        const payoutResult = await prisma.$transaction(async (tx) => {
            const wallet = await tx.wallet.findUnique({
                where: { userId },
            });

            if (!wallet || toNumber(wallet.balance) < amount) {
                const currentBal = wallet ? toNumber(wallet.balance) : 0;
                return {
                    error: `Insufficient wallet balance. Available balance: ₹${currentBal}`,
                };
            }

            // 1. Decrement driver wallet balance
            const updatedWallet = await tx.wallet.update({
                where: { id: wallet.id },
                data: {
                    balance: { decrement: amount },
                },
            });

            // 2. Create payout record with automated status and gateway reference
            const payout = await tx.merchantPayout.create({
                data: {
                    merchantId,
                    driverId: userId,
                    amount,
                    method: rawMethod,
                    status: transferResult.status || "COMPLETED",
                    payoutDate: new Date(),
                    referenceId: transferResult.utrNumber || transferResult.transferId,
                },
            });

            // 3. Create wallet debit transaction
            const walletTx = await tx.walletTransaction.create({
                data: {
                    walletId: wallet.id,
                    type: "DEBIT",
                    amount,
                    status: "COMPLETED",
                    description: `Automated withdrawal via ${rawMethod === "UPI" ? "UPI" : "Bank Transfer"} (${destinationMasked}) - UTR: ${transferResult.utrNumber || payout.payoutId}`,
                    referenceType: "MANUAL",
                    referenceId: payout.payoutId,
                },
            });

            return {
                payout,
                walletTransaction: walletTx,
                newBalance: toNumber(updatedWallet.balance),
                destination: destinationMasked,
            };
        });

        if (payoutResult.error) {
            console.error(`❌ [DRIVER-WITHDRAWAL] Transaction commit failed: ${payoutResult.error}`);
            console.log('======================================================\n');
            return returnFormatter(false, payoutResult.error, null);
        }

        console.log('💾 [DRIVER-WITHDRAWAL] DB Ledger Updated:');
        console.log(`   Payout ID       : ${payoutResult.payout.payoutId}`);
        console.log(`   New Wallet Bal  : ₹${payoutResult.newBalance}`);
        console.log(`   Wallet Tx ID    : ${payoutResult.walletTransaction.id}`);
        console.log('======================================================\n');

        const successMessage = transferResult.status === "PROCESSING"
            ? "Automated withdrawal transfer initiated. Awaiting final bank settlement."
            : "Driver withdrawal processed successfully. Transferred to your registered account.";

        console.log(`[NotificationTrigger: DriverWithdrawal] Sending push to driver ${userId} for ₹${amount.toFixed(2)}`);
        sendPushNotification(
            userId,
            Role.DRIVER,
            "Withdrawal Initiated",
            `Your withdrawal request for ₹${amount.toFixed(2)} has been submitted successfully.`,
            {
                type: "DRIVER_WITHDRAWAL_INITIATED",
                payoutId: payoutResult.payout.payoutId,
                amount: String(amount),
            }
        ).then((res) => {
            console.log(`[NotificationTrigger: DriverWithdrawal] Push dispatch for driver ${userId}:`, res?.sent ? 'SENT' : `NOT_SENT (${res?.reason || res?.error})`);
        }).catch((err) => {
            console.error(`[NotificationTrigger: DriverWithdrawal] Error sending to driver ${userId}:`, err?.message);
        });

        return returnFormatter(true, successMessage, {
            payoutId: payoutResult.payout.payoutId,
            amount,
            method: rawMethod,
            status: payoutResult.payout.status,
            destination: payoutResult.destination,
            referenceId: transferResult.utrNumber || payoutResult.walletTransaction.id,
            remainingBalance: payoutResult.newBalance,
            payoutDate: payoutResult.payout.payoutDate,
            createdAt: payoutResult.payout.createdAt,
        });
    } catch (error) {
        console.error("❌ [DRIVER-WITHDRAWAL] requestDriverWalletWithdrawalHelper unexpected error:", error);
        console.log('======================================================\n');
        return returnFormatter(false, "Driver withdrawal request failed.", error);
    }
};

export const getDriverWithdrawalHistoryHelper = async (user, query = {}) => {
    try {
        const userId = resolveDriverId(user);
        if (!userId) {
            return returnFormatter(false, driverAuthenticationRequiredMessage, null);
        }

        const validation = await validateDriverContext(userId);
        if (!validation.status) {
            return validation;
        }

        const { page, limit } = parsePagination(query);
        const skip = (page - 1) * limit;

        const rawStatus = String(query?.status || "ALL").trim().toUpperCase();
        const where = { driverId: userId };
        if (["PROCESSING", "COMPLETED", "FAILED"].includes(rawStatus)) {
            where.status = rawStatus;
        }

        const [total, payouts] = await Promise.all([
            prisma.merchantPayout.count({ where }),
            prisma.merchantPayout.findMany({
                where,
                orderBy: { createdAt: "desc" },
                skip,
                take: limit,
            }),
        ]);

        const items = payouts.map((p) => ({
            payoutId: p.payoutId,
            amount: toNumber(p.amount),
            method: p.method,
            status: p.status,
            referenceId: p.referenceId,
            payoutDate: p.payoutDate,
            createdAt: p.createdAt,
            updatedAt: p.updatedAt,
        }));

        return returnFormatter(true, "Driver withdrawal history fetched successfully.", {
            items,
            pagination: {
                page,
                limit,
                total,
                totalPages: Math.max(1, Math.ceil(total / limit)),
            },
        });
    } catch (error) {
        console.error("getDriverWithdrawalHistoryHelper error :", error);
        return returnFormatter(false, "Failed to fetch driver withdrawal history.", error);
    }
};
