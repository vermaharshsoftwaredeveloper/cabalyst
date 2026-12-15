import prisma from "../../../config/db.js";
import {
    rewardCoinsInvalidMessage,
    rewardCoinsInsufficientMessage,
    rewardRedemptionDisabledMessage,
} from "../../../constants/userMessage.constant.js";
import { returnFormatter } from "../../../formatters/common.formatter.js";
import { toRound2 } from "../../../utils/currency.js";
import { isPlatformFeatureEnabled } from "../platformFeature.helper.js";

const defaultRewardSettings = {
    coinsPerRupee: 100,
    maxCoinsPerApply: 0,
    maxCoinsPerDay: null,
    maxDiscountPercentPerApply: null,
    isRedemptionEnabled: true,
};

export const getRewardSettings = async (merchantId = null, tx = prisma) => {
    if (!merchantId) return null;

    return tx.rewardSetting.upsert({
        where: { merchantId },
        update: {},
        create: {
            merchantId,
            ...defaultRewardSettings,
        },
    });
};

const normalizeCoins = (coins) => {
    const parsed = Number(coins || 0);

    if (!Number.isInteger(parsed) || parsed <= 0) {
        return 0;
    }

    return parsed;
};

const normalizeUserRole = (value) => {
    const role = String(value || "").trim().toUpperCase();

    if (role === "USER") return "PASSENGER";
    if (role === "PASSENGER" || role === "DRIVER") return role;

    return "";
};

const normalizeDate = (value) => {
    if (value === undefined || value === null || value === "") return undefined;

    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? undefined : date;
};

const getRewardDisplayName = (user) => {
    const profile = user?.userRole === "DRIVER" ? user?.driverProfile : user?.passengerProfile;

    return (
        user?.fullName ||
        [profile?.firstName, profile?.lastName].filter(Boolean).join(" ").trim() ||
        null
    );
};

const getRewardOwnerType = (userRole) => (userRole === "DRIVER" ? "DRIVER" : "USER");

export const creditRewardCoins = async ({
    userId,
    coins,
    sourceType,
    referenceId,
    bookingId,
    description,
}, tx = prisma) => {
    const creditCoins = normalizeCoins(coins);

    if (!userId || creditCoins <= 0) {
        return null;
    }

    const user = await tx.user.update({
        where: { uid: userId },
        data: {
            rewardCoins: {
                increment: creditCoins,
            },
        },
        select: {
            uid: true,
            rewardCoins: true,
        },
    });

    await tx.rewardTransaction.create({
        data: {
            userId,
            type: "CREDIT",
            coins: creditCoins,
            sourceType: sourceType || "MANUAL",
            referenceId: referenceId || null,
            bookingId: bookingId || null,
            description: description || null,
            balanceAfterTx: user.rewardCoins,
        },
    });

    return user;
};

export const debitRewardCoins = async ({
    userId,
    coins,
    sourceType,
    referenceId,
    bookingId,
    description,
    redemptionStatus,
}, tx = prisma) => {
    const debitCoins = normalizeCoins(coins);

    if (!userId || debitCoins <= 0) {
        return null;
    }

    const currentUser = await tx.user.findUnique({
        where: { uid: userId },
        select: {
            uid: true,
            rewardCoins: true,
        },
    });

    if (!currentUser || Number(currentUser.rewardCoins || 0) < debitCoins) {
        return null;
    }

    const user = await tx.user.update({
        where: { uid: userId },
        data: {
            rewardCoins: {
                decrement: debitCoins,
            },
        },
        select: {
            uid: true,
            rewardCoins: true,
        },
    });

    await tx.rewardTransaction.create({
        data: {
            userId,
            type: "DEBIT",
            coins: debitCoins,
            sourceType: sourceType || "REDEMPTION",
            referenceId: referenceId || null,
            bookingId: bookingId || null,
            redemptionStatus: redemptionStatus || null,
            description: description || null,
            balanceAfterTx: user.rewardCoins,
        },
    });

    return user;
};

const getDayRange = (date = new Date()) => {
    const start = new Date(date);
    start.setHours(0, 0, 0, 0);

    const end = new Date(date);
    end.setHours(23, 59, 59, 999);

    return { start, end };
};

const getDecimalAmount = (value) => toRound2(value);

export const calculateRewardRedemption = async ({
    userId,
    requestedCoins,
    bookingSubtotal,
    promoDiscount = 0,
    merchantId = null,
}, tx = prisma) => {
    if (!(await isPlatformFeatureEnabled('reward.redemption', true))) {
        return returnFormatter(false, rewardRedemptionDisabledMessage, null);
    }

    const settings = await getRewardSettings(merchantId, tx);

    if (!settings) {
        return returnFormatter(false, rewardRedemptionDisabledMessage, null);
    }

    if (!settings.isRedemptionEnabled) {
        return returnFormatter(false, rewardRedemptionDisabledMessage, null);
    }

    const requested = normalizeCoins(requestedCoins);
    if (requested <= 0) {
        return returnFormatter(false, rewardCoinsInvalidMessage, null);
    }

    const user = await tx.user.findUnique({
        where: { uid: userId },
        select: {
            uid: true,
            rewardCoins: true,
        },
    });

    const availableCoins = Number(user?.rewardCoins || 0);

    if (availableCoins <= 0) {
        return returnFormatter(false, rewardCoinsInsufficientMessage, null);
    }

    const { start, end } = getDayRange();
    const dayRedemptionAggregate = await tx.rewardTransaction.aggregate({
        where: {
            userId,
            sourceType: "REDEMPTION",
            type: "DEBIT",
            redemptionStatus: {
                in: ["RESERVED", "APPLIED"],
            },
            createdAt: {
                gte: start,
                lte: end,
            },
        },
        _sum: {
            coins: true,
        },
    });

    const usedTodayCoins = Number(dayRedemptionAggregate?._sum?.coins || 0);
    const dayLimit = settings.maxCoinsPerDay === null ? null : Number(settings.maxCoinsPerDay || 0);
    const dayRemainingCoins = dayLimit === null ? Infinity : Math.max(dayLimit - usedTodayCoins, 0);
    const perApplyLimit = Number(settings.maxCoinsPerApply || 0) > 0 ? Number(settings.maxCoinsPerApply) : Infinity;
    const coinsPerRupee = Math.max(Number(settings.coinsPerRupee || 1), 1);
    const subtotalAmount = getDecimalAmount(bookingSubtotal);
    const promoDiscountAmount = getDecimalAmount(promoDiscount);
    const payableBeforeRewards = Math.max(subtotalAmount - promoDiscountAmount, 0);
    const fareCapCoins = Math.floor(payableBeforeRewards * coinsPerRupee);
    const percentCapCoins = settings.maxDiscountPercentPerApply === null
        ? Infinity
        : Math.floor(
            Math.max(
                subtotalAmount * (Number(settings.maxDiscountPercentPerApply) / 100),
                0,
            ) * coinsPerRupee,
        );

    const allowedCoins = Math.min(
        requested,
        availableCoins,
        perApplyLimit,
        dayRemainingCoins,
        fareCapCoins,
        percentCapCoins,
    );

    if (allowedCoins <= 0) {
        return returnFormatter(false, rewardCoinsInsufficientMessage, null);
    }

    return returnFormatter(true, "", {
        requestedCoins: requested,
        allowedCoins,
        availableCoins,
        dayUsedCoins: usedTodayCoins,
        dayRemainingCoins: Number.isFinite(dayRemainingCoins) ? dayRemainingCoins : null,
        coinsPerRupee,
        rewardDiscountAmount: getDecimalAmount(allowedCoins / coinsPerRupee),
        payableBeforeRewards,
        settings,
    });
};

export const applyRewardRedemptionToBooking = async ({
    userId,
    bookingId,
    requestedCoins,
    bookingSubtotal,
    tipAmount = 0,
    promoDiscount = 0,
    merchantId = null,
    tx = prisma,
}) => {
    const calculation = await calculateRewardRedemption({
        userId,
        requestedCoins,
        bookingSubtotal,
        promoDiscount,
        merchantId,
    }, tx);

    if (!calculation.status) {
        return calculation;
    }

    const rewardData = calculation.data;
    const tipAmountValue = getDecimalAmount(tipAmount);
    const finalFare = getDecimalAmount(
        Math.max(rewardData.payableBeforeRewards + tipAmountValue - rewardData.rewardDiscountAmount, 0),
    );

    await debitRewardCoins({
        userId,
        coins: rewardData.allowedCoins,
        sourceType: "REDEMPTION",
        referenceId: bookingId,
        bookingId,
        redemptionStatus: "RESERVED",
        description: `Reward coins reserved for booking ${bookingId}`,
    }, tx);

    return returnFormatter(true, "", {
        ...rewardData,
        finalFare,
        tipAmount: tipAmountValue,
    });
};

export const releaseRewardRedemptionForBooking = async ({
    userId,
    bookingId,
    tx = prisma,
}) => {
    const reservedTransactions = await tx.rewardTransaction.findMany({
        where: {
            userId,
            bookingId,
            sourceType: "REDEMPTION",
            type: "DEBIT",
            redemptionStatus: "RESERVED",
        },
        orderBy: {
            createdAt: "asc",
        },
    });

    if (!reservedTransactions.length) {
        return 0;
    }

    let totalReleasedCoins = 0;

    for (const transaction of reservedTransactions) {
        const releasedCoins = Number(transaction.coins || 0);
        totalReleasedCoins += releasedCoins;

        await tx.rewardTransaction.update({
            where: { id: transaction.id },
            data: {
                redemptionStatus: "RELEASED",
            },
        });
    }

    await creditRewardCoins({
        userId,
        coins: totalReleasedCoins,
        sourceType: "ADJUSTMENT",
        referenceId: bookingId,
        bookingId,
        description: `Reward coins released for booking ${bookingId}`,
    }, tx);

    return totalReleasedCoins;
};

export const markRewardRedemptionAppliedForBooking = async ({
    bookingId,
    tx = prisma,
}) => {
    await tx.rewardTransaction.updateMany({
        where: {
            bookingId,
            sourceType: "REDEMPTION",
            type: "DEBIT",
            redemptionStatus: "RESERVED",
        },
        data: {
            redemptionStatus: "APPLIED",
        },
    });
};

const formatRewardTransactionHistoryItem = (item) => ({
    id: item.id,
    userId: item.userId,
    ownerType: getRewardOwnerType(item.user?.userRole),
    userRole: item.user?.userRole || null,
    ownerName: getRewardDisplayName(item.user),
    type: item.type,
    sourceType: item.sourceType,
    coins: Number(item.coins || 0),
    referenceId: item.referenceId,
    bookingId: item.bookingId,
    booking: item.booking
        ? {
            bookingId: item.booking.bookingId,
            displayId: item.booking.displayId,
            bookingType: item.booking.bookingType,
            status: item.booking.status,
        }
        : null,
    redemptionStatus: item.redemptionStatus,
    balanceAfterTx: item.balanceAfterTx === null ? null : Number(item.balanceAfterTx),
    description: item.description,
    createdAt: item.createdAt,
});

export const getRewardTransactionHistory = async ({
    userId,
    ownerType,
    userRole,
    page = 1,
    limit = 10,
    sourceType,
    sourceTypeIn,
    transactionType,
    bookingId,
    search,
    fromDate,
    toDate,
    coinsMin,
    coinsMax,
}, tx = prisma) => {
    const safePage = Number(page) > 0 ? Number(page) : 1;
    const safeLimit = Number(limit) > 0 ? Math.min(Number(limit), 50) : 10;
    const skip = (safePage - 1) * safeLimit;
    const normalizedRole = normalizeUserRole(userRole || ownerType);
    const normalizedSourceType = sourceType ? String(sourceType).trim().toUpperCase() : "";
    const normalizedTransactionType = transactionType ? String(transactionType).trim().toUpperCase() : "";
    const normalizedBookingId = bookingId ? String(bookingId).trim() : "";
    const normalizedSearch = search ? String(search).trim() : "";
    const normalizedFromDate = normalizeDate(fromDate);
    const normalizedToDate = normalizeDate(toDate);
    const normalizedCoinsMin = Number(coinsMin) > 0 ? Number(coinsMin) : undefined;
    const normalizedCoinsMax = Number(coinsMax) > 0 ? Number(coinsMax) : undefined;

    const where = {
        ...(userId ? { userId } : {}),
        ...(normalizedRole ? { user: { userRole: normalizedRole } } : {}),
        ...(normalizedSourceType ? { sourceType: normalizedSourceType } : {}),
        ...(!normalizedSourceType && Array.isArray(sourceTypeIn) && sourceTypeIn.length > 0
            ? { sourceType: { in: sourceTypeIn } }
            : {}),
        ...(normalizedTransactionType ? { type: normalizedTransactionType } : {}),
        ...(normalizedBookingId ? { bookingId: normalizedBookingId } : {}),
        ...(normalizedFromDate || normalizedToDate
            ? {
                createdAt: {
                    ...(normalizedFromDate ? { gte: normalizedFromDate } : {}),
                    ...(normalizedToDate ? { lte: normalizedToDate } : {}),
                },
            }
            : {}),
        ...(normalizedCoinsMin || normalizedCoinsMax
            ? {
                coins: {
                    ...(normalizedCoinsMin ? { gte: normalizedCoinsMin } : {}),
                    ...(normalizedCoinsMax ? { lte: normalizedCoinsMax } : {}),
                },
            }
            : {}),
    };

    if (normalizedSearch) {
        where.OR = [
            {
                user: {
                    fullName: {
                        contains: normalizedSearch,
                        mode: "insensitive",
                    },
                },
            },
            {
                user: {
                    passengerProfile: {
                        OR: [
                            { firstName: { contains: normalizedSearch, mode: "insensitive" } },
                            { lastName: { contains: normalizedSearch, mode: "insensitive" } },
                        ],
                    },
                },
            },
            {
                user: {
                    driverProfile: {
                        OR: [
                            { firstName: { contains: normalizedSearch, mode: "insensitive" } },
                            { lastName: { contains: normalizedSearch, mode: "insensitive" } },
                        ],
                    },
                },
            },
            {
                booking: {
                    displayId: {
                        contains: normalizedSearch,
                        mode: "insensitive",
                    },
                },
            },
            {
                referenceId: {
                    contains: normalizedSearch,
                    mode: "insensitive",
                },
            },
            {
                description: {
                    contains: normalizedSearch,
                    mode: "insensitive",
                },
            },
        ];
    }

    const [total, items] = await Promise.all([
        tx.rewardTransaction.count({ where }),
        tx.rewardTransaction.findMany({
            where,
            orderBy: {
                createdAt: "desc",
            },
            skip,
            take: safeLimit,
            include: {
                user: {
                    select: {
                        uid: true,
                        fullName: true,
                        userRole: true,
                        passengerProfile: {
                            select: {
                                firstName: true,
                                lastName: true,
                            },
                        },
                        driverProfile: {
                            select: {
                                firstName: true,
                                lastName: true,
                            },
                        },
                    },
                },
                booking: {
                    select: {
                        bookingId: true,
                        displayId: true,
                        bookingType: true,
                        status: true,
                    },
                },
            },
        }),
    ]);

    return {
        items: items.map(formatRewardTransactionHistoryItem),
        pagination: {
            page: safePage,
            limit: safeLimit,
            total,
            totalPages: Math.max(1, Math.ceil(total / safeLimit)),
        },
    };
};

