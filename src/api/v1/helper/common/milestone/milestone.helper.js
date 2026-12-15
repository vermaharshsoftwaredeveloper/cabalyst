import prisma from "../../../config/db.js";
import { creditRewardCoins, debitRewardCoins, getRewardSettings } from "../reward/reward.helper.js";
import { toRound2 } from "../../../utils/currency.js";

const normalizeDate = (value) => {
    if (value === undefined || value === null || value === "") return undefined;

    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? undefined : date;
};

const getMilestoneDisplayName = (user) => {
    const profile = user?.userRole === "DRIVER" ? user?.driverProfile : user?.passengerProfile;

    return (
        user?.fullName ||
        [profile?.firstName, profile?.lastName].filter(Boolean).join(" ").trim() ||
        null
    );
};

export const getCompletedRideCountForRule = async ({ ownerType, userId, rule, merchantId = null }, tx = prisma) => {
    if (!userId || !rule?.createdAt) return 0;

    const startDate = new Date(rule.createdAt);
    let endDate = null;
    if (rule.duration && Number(rule.duration) > 0) {
        endDate = new Date(startDate.getTime() + Number(rule.duration) * 24 * 60 * 60 * 1000);
    }

    const where = {
        status: "COMPLETED",
        ...(ownerType === "DRIVER" ? { driverId: userId } : { passengerId: userId }),
        ...(merchantId ? { merchantId } : {}),
        OR: [
            {
                completedAt: {
                    gte: startDate,
                    ...(endDate ? { lte: endDate } : {}),
                },
            },
            {
                completedAt: null,
                createdAt: {
                    gte: startDate,
                    ...(endDate ? { lte: endDate } : {}),
                },
            },
        ],
    };

    return tx.booking.count({ where });
};

const getCompletedRideCount = async ({ ownerType, userId }, tx = prisma) => {
    if (!userId) return 0;

    const where = {
        status: "COMPLETED",
        ...(ownerType === "DRIVER" ? { driverId: userId } : { passengerId: userId }),
    };

    return tx.booking.count({ where });
};

const getMilestoneOwnerLabel = (ownerType) => (ownerType === "DRIVER" ? "Driver" : "User");

export const awardMilestoneRewards = async ({
    ownerType,
    userId,
    metricType = "COMPLETED_RIDES",
    merchantId = null,
}, tx = prisma) => {
    if (!userId) {
        return [];
    }

    if (!merchantId) {
        return [];
    }

    const normalizedOwnerType = String(ownerType || "").toUpperCase();
    const normalizedMetricType = String(metricType || "").toUpperCase();

    const candidateRules = await tx.adminMilestoneRule.findMany({
        where: {
            merchantId,
            ownerType: normalizedOwnerType,
            metricType: normalizedMetricType,
            isActive: true,
            achievements: {
                none: {
                    userId,
                },
            },
        },
        orderBy: {
            threshold: "asc",
        },
    });

    if (!candidateRules.length) {
        return [];
    }

    const now = new Date();
    const ownerLabel = getMilestoneOwnerLabel(normalizedOwnerType);
    const awards = [];

    for (const rule of candidateRules) {
        // If rule has a duration window that has already passed, skip awarding
        if (rule.duration && Number(rule.duration) > 0) {
            const ruleExpiry = new Date(new Date(rule.createdAt).getTime() + Number(rule.duration) * 24 * 60 * 60 * 1000);
            if (now > ruleExpiry) {
                continue;
            }
        }

        const progressCount = await getCompletedRideCountForRule({
            ownerType: normalizedOwnerType,
            userId,
            rule,
            merchantId,
        }, tx);

        if (progressCount < Number(rule.threshold || 0)) {
            continue;
        }

        const achievement = await tx.milestoneAchievement.create({
            data: {
                milestoneRuleId: rule.id,
                userId,
                progressSnapshot: progressCount,
            },
        });

        await creditRewardCoins({
            userId,
            coins: Number(rule.coins || 0),
            sourceType: "MILESTONE",
            referenceId: rule.id,
            description: `${ownerLabel} milestone reward coins - ${rule.threshold} completed rides`,
        }, tx);

        awards.push({
            achievementId: achievement.id,
            ruleId: rule.id,
            ownerType: rule.ownerType,
            metricType: rule.metricType,
            threshold: rule.threshold,
            coins: Number(rule.coins || 0),
            walletCreditedAmount: 0,
            progressSnapshot: progressCount,
        });
    }

    return awards;
};

const formatMilestoneAchievementHistoryItem = (item) => ({
    id: item.id,
    ownerType: item.milestoneRule.ownerType,
    userId: item.userId,
    ownerName: getMilestoneDisplayName(item.user),
    userRole: item.user?.userRole || null,
    ruleId: item.milestoneRuleId,
    metricType: item.milestoneRule.metricType,
    threshold: Number(item.milestoneRule.threshold || 0),
    coins: Number(item.milestoneRule.coins || 0),
    progressSnapshot: Number(item.progressSnapshot || 0),
    awardedAt: item.awardedAt,
    createdAt: item.createdAt,
});

export const getMilestoneAchievementHistory = async ({
    ownerType,
    metricType,
    ruleId,
    userId,
    merchantId = null,
    search,
    fromDate,
    toDate,
    coinsMin,
    coinsMax,
    page = 1,
    limit = 10,
}, tx = prisma) => {
    const safePage = Number(page) > 0 ? Number(page) : 1;
    const safeLimit = Number(limit) > 0 ? Math.min(Number(limit), 50) : 10;
    const skip = (safePage - 1) * safeLimit;
    const normalizedOwnerType = ownerType ? String(ownerType).trim().toUpperCase() : "";
    const normalizedMetricType = metricType ? String(metricType).trim().toUpperCase() : "";
    const normalizedRuleId = ruleId ? String(ruleId).trim() : "";
    const normalizedSearch = search ? String(search).trim() : "";
    const normalizedFromDate = normalizeDate(fromDate);
    const normalizedToDate = normalizeDate(toDate);
    const normalizedCoinsMin = Number(coinsMin) > 0 ? Number(coinsMin) : undefined;
    const normalizedCoinsMax = Number(coinsMax) > 0 ? Number(coinsMax) : undefined;
    const milestoneRuleFilter = {};

    if (merchantId) milestoneRuleFilter.merchantId = merchantId;
    if (normalizedOwnerType) milestoneRuleFilter.ownerType = normalizedOwnerType;
    if (normalizedMetricType) milestoneRuleFilter.metricType = normalizedMetricType;
    if (normalizedCoinsMin || normalizedCoinsMax) {
        milestoneRuleFilter.coins = {
            ...(normalizedCoinsMin ? { gte: normalizedCoinsMin } : {}),
            ...(normalizedCoinsMax ? { lte: normalizedCoinsMax } : {}),
        };
    }

    const where = {
        ...(Object.keys(milestoneRuleFilter).length ? { milestoneRule: milestoneRuleFilter } : {}),
        ...(normalizedRuleId ? { milestoneRuleId: normalizedRuleId } : {}),
        ...(userId ? { userId } : {}),
        ...(normalizedFromDate || normalizedToDate
            ? {
                awardedAt: {
                    ...(normalizedFromDate ? { gte: normalizedFromDate } : {}),
                    ...(normalizedToDate ? { lte: normalizedToDate } : {}),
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
                milestoneRuleId: {
                    contains: normalizedSearch,
                    mode: "insensitive",
                },
            },
        ];
    }

    const [total, items] = await Promise.all([
        tx.milestoneAchievement.count({ where }),
        tx.milestoneAchievement.findMany({
            where,
            orderBy: {
                awardedAt: "desc",
            },
            skip,
            take: safeLimit,
            include: {
                milestoneRule: {
                    select: {
                        id: true,
                        ownerType: true,
                        metricType: true,
                        threshold: true,
                        coins: true,
                        isActive: true,
                    },
                },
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
            },
        }),
    ]);

    return {
        items: items.map(formatMilestoneAchievementHistoryItem),
        pagination: {
            page: safePage,
            limit: safeLimit,
            total,
            totalPages: Math.max(1, Math.ceil(total / safeLimit)),
        },
    };
};
