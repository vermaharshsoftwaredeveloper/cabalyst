import prisma from "../../../config/db.js";
import { returnFormatter } from "../../../formatters/common.formatter.js";
import {
    awardMilestoneRewards,
    getCompletedRideCountForRule,
    getMilestoneAchievementHistory,
} from "../../common/milestone/milestone.helper.js";
import { creditRewardCoins, debitRewardCoins, getRewardSettings } from "../../common/reward/reward.helper.js";
import { toRound2 } from "../../../utils/currency.js";
import {
    driverIdRequiredMessage,
    driverMilestonesFetchedSuccessMessage,
    driverMilestoneHistoryFetchedSuccessMessage,
    driverMilestoneDetailsFetchedSuccessMessage,
    driverMilestoneNotFoundMessage,
    driverMilestoneAlreadyAchievedMessage,
    driverMilestoneThresholdNotMetMessage,
    driverMilestoneClaimedSuccessMessage,
    driverMilestonesFetchFailedMessage,
    driverMilestoneHistoryFetchFailedMessage,
    driverMilestoneDetailsFetchFailedMessage,
    driverMilestoneClaimFailedMessage,
} from "../../../constants/driverMessage.constant.js";

/**
 * 1. Fetch Driver Milestones Overview with live ride progress and status
 */
export const getDriverMilestonesOverviewHelper = async (user, merchantId = null) => {
    try {
        const driverId = user?.uid || user?.id;
        if (!driverId) {
            return returnFormatter(false, driverIdRequiredMessage, null);
        }

        const effectiveMerchantId = merchantId || user?.merchantId || null;
        if (!effectiveMerchantId) {
            return returnFormatter(false, "Merchant ID is required", null);
        }

        // Count completed rides
        const completedRides = await prisma.booking.count({
            where: {
                driverId,
                merchantId: effectiveMerchantId,
                status: "COMPLETED",
            },
        });

        // Auto-evaluate and award any newly eligible milestones on-the-fly
        await awardMilestoneRewards({
            ownerType: "DRIVER",
            userId: driverId,
            merchantId: effectiveMerchantId,
        }).catch((err) => console.error("[DriverMilestone] Auto award error:", err?.message));

        // Fetch active milestone rules for drivers in this merchant
        const milestoneRules = await prisma.adminMilestoneRule.findMany({
            where: {
                merchantId: effectiveMerchantId,
                ownerType: "DRIVER",
                isActive: true,
            },
            orderBy: {
                threshold: "asc",
            },
        });

        // Fetch achievements for this driver
        const achievements = milestoneRules.length > 0
            ? await prisma.milestoneAchievement.findMany({
                where: {
                    userId: driverId,
                    milestoneRuleId: { in: milestoneRules.map((r) => r.id) },
                },
            })
            : [];

        const achievementMap = new Map(achievements.map((a) => [a.milestoneRuleId, a]));

        let milestoneRulesTotalCoins = 0;
        let unlockedMilestones = 0;
        let pendingMilestones = 0;

        const allMilestonesWithProgress = await Promise.all(
            milestoneRules.map(async (rule) => {
                const achievement = achievementMap.get(rule.id);
                const completedRidesForRule = await getCompletedRideCountForRule({
                    ownerType: "DRIVER",
                    userId: driverId,
                    rule,
                    merchantId: effectiveMerchantId,
                });

                const isCompleted = Boolean(achievement) || completedRidesForRule >= rule.threshold;
                const currentProgress = Math.min(completedRidesForRule, rule.threshold);
                const remaining = Math.max(0, rule.threshold - completedRidesForRule);
                const progressPercentage = rule.threshold > 0
                    ? Math.min(100, Math.round((currentProgress / rule.threshold) * 100))
                    : 0;

                if (isCompleted) {
                    unlockedMilestones += 1;
                    milestoneRulesTotalCoins += Number(rule.coins || 0);
                } else {
                    pendingMilestones += 1;
                }

                return {
                    id: rule.id,
                    name: rule.name || "Milestone Rule",
                    metricType: rule.metricType,
                    threshold: Number(rule.threshold || 0),
                    coins: Number(rule.coins || 0),
                    duration: Number(rule.duration || 0),
                    currentProgress,
                    remaining,
                    progressPercentage,
                    isCompleted,
                    achievedAt: achievement?.awardedAt || null,
                    badge: isCompleted ? "COMPLETED" : (currentProgress > 0 ? "IN_PROGRESS" : "LOCKED"),
                };
            })
        );

        // Active/In-progress milestones only (completed milestones shift to /history API)
        const activeMilestones = allMilestonesWithProgress.filter((m) => !m.isCompleted);

        // Group driver's lifetime earned coins from RewardTransaction table
        const earnedCoinsGroup = await prisma.rewardTransaction.groupBy({
            by: ["sourceType"],
            where: {
                userId: driverId,
                type: "CREDIT",
            },
            _sum: {
                coins: true,
            },
        });

        const earnedCoinsMap = new Map(
            earnedCoinsGroup.map((g) => [g.sourceType, Number(g._sum?.coins || 0)])
        );

        const milestonesCoinsFromTx = earnedCoinsMap.get("MILESTONE") || 0;
        const referralCoinsEarned = earnedCoinsMap.get("REFERRAL") || 0;
        const manualCoinsEarned = earnedCoinsMap.get("MANUAL") || 0;
        const adjustmentCoinsEarned = earnedCoinsMap.get("ADJUSTMENT") || 0;
        const otherCoinsEarned = manualCoinsEarned + adjustmentCoinsEarned;

        const milestonesCoinsEarned = Math.max(milestonesCoinsFromTx, milestoneRulesTotalCoins);
        const totalCoinsEarned = milestonesCoinsEarned + referralCoinsEarned + otherCoinsEarned;

        const rewardSettings = await getRewardSettings(effectiveMerchantId);
        const coinsPerRupee = Math.max(Number(rewardSettings?.coinsPerRupee || 100), 1);
        const coinsValueInRupees = toRound2(totalCoinsEarned / coinsPerRupee);

        const rewardUser = await prisma.user.findUnique({
            where: { uid: driverId },
            select: {
                rewardCoins: true,
            },
        });

        // The actual unspent coin balance sitting in the driver's purse ready to redeem
        const availableCoinBalance = Number(rewardUser?.rewardCoins || 0);
        const availableCoinsValueInRupees = toRound2(availableCoinBalance / coinsPerRupee);

        const overview = {
            driverId,
            merchantId: effectiveMerchantId,
            completedRides,
            totalMilestones: milestoneRules.length,
            unlockedMilestones,
            pendingMilestones,
            totalCoinsEarned,
            coinsValueInRupees,
            availableCoinBalance,
            availableCoinsValueInRupees,
            milestonesCoinsEarned,
            referralCoinsEarned,
            otherCoinsEarned,
            milestones: activeMilestones,
        };

        return returnFormatter(true, driverMilestonesFetchedSuccessMessage, overview);
    } catch (error) {
        console.error("getDriverMilestonesOverviewHelper error:", error);
        return returnFormatter(false, driverMilestonesFetchFailedMessage, error.message || error);
    }
};

/**
 * 2. Fetch Driver Milestone Achievement History (Paginated)
 */
export const getDriverMilestoneHistoryHelper = async (user, merchantId = null, query = {}) => {
    try {
        const driverId = user?.uid || user?.id;
        if (!driverId) {
            return returnFormatter(false, driverIdRequiredMessage, null);
        }

        const effectiveMerchantId = merchantId || user?.merchantId || null;
        if (!effectiveMerchantId) {
            return returnFormatter(false, "Merchant ID is required", null);
        }

        const historyResult = await getMilestoneAchievementHistory({
            ownerType: "DRIVER",
            userId: driverId,
            merchantId: effectiveMerchantId,
            search: query.search,
            fromDate: query.fromDate,
            toDate: query.toDate,
            coinsMin: query.coinsMin,
            coinsMax: query.coinsMax,
            page: query.page,
            limit: query.limit,
        });

        return returnFormatter(
            true,
            driverMilestoneHistoryFetchedSuccessMessage,
            {
                items: historyResult.items,
                total: historyResult.total,
                page: historyResult.page,
                limit: historyResult.limit,
                totalPages: historyResult.totalPages,
            }
        );
    } catch (error) {
        console.error("getDriverMilestoneHistoryHelper error:", error);
        return returnFormatter(false, driverMilestoneHistoryFetchFailedMessage, error.message || error);
    }
};

/**
 * 3. Fetch Details of a Single Driver Milestone
 */
export const getDriverMilestoneDetailsHelper = async (user, merchantId = null, milestoneId) => {
    try {
        const driverId = user?.uid || user?.id;
        if (!driverId) {
            return returnFormatter(false, driverIdRequiredMessage, null);
        }

        if (!milestoneId) {
            return returnFormatter(false, "Milestone ID is required", null);
        }

        const effectiveMerchantId = merchantId || user?.merchantId || null;
        if (!effectiveMerchantId) {
            return returnFormatter(false, "Merchant ID is required", null);
        }

        const rule = await prisma.adminMilestoneRule.findFirst({
            where: {
                id: milestoneId,
                merchantId: effectiveMerchantId,
                ownerType: "DRIVER",
            },
        });

        if (!rule) {
            return returnFormatter(false, driverMilestoneNotFoundMessage, null);
        }

        const completedRides = await getCompletedRideCountForRule({
            ownerType: "DRIVER",
            userId: driverId,
            rule,
            merchantId: effectiveMerchantId,
        });

        const achievement = await prisma.milestoneAchievement.findUnique({
            where: {
                milestoneRuleId_userId: {
                    milestoneRuleId: rule.id,
                    userId: driverId,
                },
            },
        });

        const isCompleted = Boolean(achievement) || completedRides >= rule.threshold;
        const currentProgress = Math.min(completedRides, rule.threshold);
        const remaining = Math.max(0, rule.threshold - completedRides);
        const progressPercentage = rule.threshold > 0
            ? Math.min(100, Math.round((currentProgress / rule.threshold) * 100))
            : 0;

        const details = {
            id: rule.id,
            name: rule.name || "Milestone Rule",
            ownerType: rule.ownerType,
            metricType: rule.metricType,
            threshold: Number(rule.threshold || 0),
            coins: Number(rule.coins || 0),
            duration: Number(rule.duration || 0),
            isActive: Boolean(rule.isActive),
            currentProgress,
            remaining,
            progressPercentage,
            isCompleted,
            achievedAt: achievement?.awardedAt || null,
            badge: isCompleted ? "COMPLETED" : (currentProgress > 0 ? "IN_PROGRESS" : "LOCKED"),
            createdAt: rule.createdAt,
            updatedAt: rule.updatedAt,
        };

        return returnFormatter(true, driverMilestoneDetailsFetchedSuccessMessage, details);
    } catch (error) {
        console.error("getDriverMilestoneDetailsHelper error:", error);
        return returnFormatter(false, driverMilestoneDetailsFetchFailedMessage, error.message || error);
    }
};

/**
 * 4. Claim / Verify a Specific Driver Milestone
 */
export const claimDriverMilestoneHelper = async (user, merchantId = null, milestoneId) => {
    try {
        const driverId = user?.uid || user?.id;
        if (!driverId) {
            return returnFormatter(false, driverIdRequiredMessage, null);
        }

        if (!milestoneId) {
            return returnFormatter(false, "Milestone ID is required", null);
        }

        const effectiveMerchantId = merchantId || user?.merchantId || null;
        if (!effectiveMerchantId) {
            return returnFormatter(false, "Merchant ID is required", null);
        }

        const rule = await prisma.adminMilestoneRule.findFirst({
            where: {
                id: milestoneId,
                merchantId: effectiveMerchantId,
                ownerType: "DRIVER",
                isActive: true,
            },
        });

        if (!rule) {
            return returnFormatter(false, driverMilestoneNotFoundMessage, null);
        }

        const existingAchievement = await prisma.milestoneAchievement.findUnique({
            where: {
                milestoneRuleId_userId: {
                    milestoneRuleId: rule.id,
                    userId: driverId,
                },
            },
        });

        if (existingAchievement) {
            return returnFormatter(false, driverMilestoneAlreadyAchievedMessage, {
                milestoneId: rule.id,
                name: rule.name,
                achievedAt: existingAchievement.awardedAt,
            });
        }

        const completedRides = await getCompletedRideCountForRule({
            ownerType: "DRIVER",
            userId: driverId,
            rule,
            merchantId: effectiveMerchantId,
        });

        if (completedRides < rule.threshold) {
            return returnFormatter(false, driverMilestoneThresholdNotMetMessage, {
                threshold: rule.threshold,
                currentProgress: completedRides,
                remaining: rule.threshold - completedRides,
            });
        }

        const claimed = await prisma.$transaction(async (tx) => {
            const achievement = await tx.milestoneAchievement.create({
                data: {
                    milestoneRuleId: rule.id,
                    userId: driverId,
                    progressSnapshot: completedRides,
                },
            });

            await creditRewardCoins({
                userId: driverId,
                coins: Number(rule.coins || 0),
                sourceType: "MILESTONE",
                referenceId: rule.id,
                description: `Driver milestone reward coins - ${rule.threshold} completed rides`,
            }, tx);

            return { achievement, walletCreditedAmount: 0 };
        });

        return returnFormatter(true, driverMilestoneClaimedSuccessMessage, {
            milestoneId: rule.id,
            name: rule.name,
            coinsAwarded: Number(rule.coins || 0),
            walletCreditedAmount: claimed.walletCreditedAmount,
            threshold: rule.threshold,
            progressSnapshot: completedRides,
            awardedAt: claimed.achievement.awardedAt,
        });
    } catch (error) {
        console.error("claimDriverMilestoneHelper error:", error);
        return returnFormatter(false, driverMilestoneClaimFailedMessage, error.message || error);
    }
};
