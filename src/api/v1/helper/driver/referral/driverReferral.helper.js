import prisma from "../../../config/db.js";
import { returnFormatter } from "../../../formatters/common.formatter.js";
import { resolveDriverId, validateDriverContext } from "../common/driverContext.helper.js";
import {
    getReferralSummary,
    recordReferralProgress,
} from "../../common/referral/referral.helper.js";

import {
    driverReferralFetchedSuccessfullyMessage,
    driverReferralFetchFailedMessage,
    driverReferralHistoryFetchedSuccessfullyMessage,
    driverReferralHistoryFetchFailedMessage,
} from "../../../constants/driverMessage.constant.js";

const buildReferralLink = (referralCode) => {
    const frontendBaseUrl = process.env.FRONTEND_BASE_URL || "";

    if (!frontendBaseUrl) {
        return null;
    }

    try {
        const url = new URL(frontendBaseUrl);
        url.pathname = "/referral";
        url.searchParams.set("code", referralCode);
        return url.toString();
    } catch (error) {
        return `${frontendBaseUrl.replace(/\/$/, "")}/referral?code=${encodeURIComponent(referralCode)}`;
    }
};

export const getDriverReferralSummaryHelper = async (user, query = {}) => {
    try {
        const validation = await validateDriverContext(resolveDriverId(user));

        if (!validation.status) {
            return validation;
        }

        const driverId = validation.data.driverId;
        const result = await getReferralSummary({
            referralType: "DRIVER",
            userId: driverId,
            merchantId: user?.merchantId || null,
            query,
        });

        if (!result.status) return result;

        const referralCode = result.data.referralCode || null;
        const appName = user?.merchantName || user?.merchant?.businessName || "RideSwift";

        return returnFormatter(true, driverReferralFetchedSuccessfullyMessage, {
            ...result.data,
            referralLink: referralCode ? buildReferralLink(referralCode) : null,
            shareText: referralCode
                ? `Use my referral code ${referralCode} to join ${appName} as a driver.`
                : null,
        });
    } catch (error) {
        console.error("getDriverReferralSummaryHelper error :", error);
        return returnFormatter(false, driverReferralFetchFailedMessage, error);
    }
};

export const recordDriverReferralProgressHelper = async (driverId, merchantId = null, tx) =>
    recordReferralProgress({
        referralType: "DRIVER",
        refereeUserId: driverId,
        merchantId,
    }, tx);

export const getDriverReferralHistoryHelper = async (user, query = {}) => {
    try {
        const validation = await validateDriverContext(resolveDriverId(user));

        if (!validation.status) {
            return validation;
        }

        const driverId = validation.data.driverId;
        const page = Number(query?.page) > 0 ? Number(query.page) : 1;
        const limit = Number(query?.limit) > 0 ? Math.min(Number(query.limit), 100) : 10;
        const skip = (page - 1) * limit;
        const status = query?.status?.trim()?.toUpperCase() || "";
        const search = query?.search?.trim() || "";
        const merchantId = user?.merchantId || query?.merchantId?.trim() || null;

        const baseConditions = [
            {
                OR: [
                    { referrerUserId: driverId },
                    { refereeUserId: driverId },
                ],
            },
            { referralType: "DRIVER" },
        ];

        if (merchantId) {
            baseConditions.push({ merchantId });
        }

        if (status && status !== "ALL") {
            baseConditions.push({ rewardStatus: status });
        }

        let fromDate = undefined;
        let toDate = undefined;
        if (query?.fromDate) {
            const parsed = new Date(query.fromDate);
            if (!Number.isNaN(parsed.getTime())) {
                fromDate = parsed;
            }
        }
        if (query?.toDate) {
            const parsed = new Date(query.toDate);
            if (!Number.isNaN(parsed.getTime())) {
                const toDateEnd = new Date(parsed);
                toDateEnd.setHours(23, 59, 59, 999);
                toDate = toDateEnd;
            }
        }

        if (fromDate || toDate) {
            baseConditions.push({
                createdAt: {
                    ...(fromDate ? { gte: fromDate } : {}),
                    ...(toDate ? { lte: toDate } : {}),
                },
            });
        }

        if (search) {
            baseConditions.push({
                OR: [
                    { referralCodeUsed: { contains: search, mode: "insensitive" } },
                    { referee: { fullName: { contains: search, mode: "insensitive" } } },
                    { referee: { email: { contains: search, mode: "insensitive" } } },
                    { referee: { phoneNo: { contains: search, mode: "insensitive" } } },
                    { referrer: { fullName: { contains: search, mode: "insensitive" } } },
                    { referrer: { email: { contains: search, mode: "insensitive" } } },
                    { referrer: { phoneNo: { contains: search, mode: "insensitive" } } },
                    {
                        referee: {
                            driverProfile: {
                                OR: [
                                    { firstName: { contains: search, mode: "insensitive" } },
                                    { lastName: { contains: search, mode: "insensitive" } },
                                ],
                            },
                        },
                    },
                    {
                        referrer: {
                            driverProfile: {
                                OR: [
                                    { firstName: { contains: search, mode: "insensitive" } },
                                    { lastName: { contains: search, mode: "insensitive" } },
                                ],
                            },
                        },
                    },
                ],
            });
        }

        const where = { AND: baseConditions };

        const [items, total, statsAsReferrer, statsAsReferee] = await Promise.all([
            prisma.referral.findMany({
                where,
                skip,
                take: limit,
                include: {
                    referee: {
                        select: {
                            uid: true,
                            fullName: true,
                            email: true,
                            phoneNo: true,
                            profileImage: true,
                            userRole: true,
                            driverProfile: {
                                select: {
                                    firstName: true,
                                    lastName: true,
                                    profilePic: true,
                                },
                            },
                        },
                    },
                    referrer: {
                        select: {
                            uid: true,
                            fullName: true,
                            email: true,
                            phoneNo: true,
                            profileImage: true,
                            userRole: true,
                            driverProfile: {
                                select: {
                                    firstName: true,
                                    lastName: true,
                                    profilePic: true,
                                },
                            },
                        },
                    },
                },
                orderBy: { createdAt: "desc" },
            }),
            prisma.referral.count({ where }),
            prisma.referral.groupBy({
                by: ["rewardStatus"],
                where: {
                    referrerUserId: driverId,
                    referralType: "DRIVER",
                    ...(merchantId ? { merchantId } : {}),
                },
                _count: { _all: true },
                _sum: { referrerBonusCoins: true },
            }),
            prisma.referral.groupBy({
                by: ["rewardStatus"],
                where: {
                    refereeUserId: driverId,
                    referralType: "DRIVER",
                    ...(merchantId ? { merchantId } : {}),
                },
                _count: { _all: true },
                _sum: { refereeBonusCoins: true },
            }),
        ]);

        let totalReferrals = 0;
        let successfulReferrals = 0;
        let pendingReferrals = 0;
        let cancelledReferrals = 0;
        let expiredReferrals = 0;
        let totalCoinsEarned = 0;

        for (const stat of statsAsReferrer) {
            const count = stat._count?._all || 0;
            totalReferrals += count;
            if (stat.rewardStatus === "CREDITED") {
                successfulReferrals += count;
                totalCoinsEarned += Number(stat._sum?.referrerBonusCoins || 0);
            } else if (stat.rewardStatus === "PENDING") {
                pendingReferrals += count;
            } else if (stat.rewardStatus === "CANCELLED") {
                cancelledReferrals += count;
            } else if (stat.rewardStatus === "EXPIRED") {
                expiredReferrals += count;
            }
        }

        for (const stat of statsAsReferee) {
            const count = stat._count?._all || 0;
            totalReferrals += count;
            if (stat.rewardStatus === "CREDITED") {
                successfulReferrals += count;
                totalCoinsEarned += Number(stat._sum?.refereeBonusCoins || 0);
            } else if (stat.rewardStatus === "PENDING") {
                pendingReferrals += count;
            } else if (stat.rewardStatus === "CANCELLED") {
                cancelledReferrals += count;
            } else if (stat.rewardStatus === "EXPIRED") {
                expiredReferrals += count;
            }
        }

        const formattedItems = items.map((item) => {
            const isReferee = item.refereeUserId === driverId;
            const otherParty = isReferee ? item.referrer : item.referee;
            const otherPartyName =
                otherParty?.driverProfile?.firstName
                    ? `${otherParty.driverProfile.firstName} ${otherParty.driverProfile.lastName || ""}`.trim()
                    : otherParty?.fullName || (isReferee ? "Referrer" : "Invited Driver");

            const coins = isReferee
                ? Number(item.refereeBonusCoins || 0)
                : Number(item.referrerBonusCoins || 0);
            const isRewardGiven = isReferee
                ? Boolean(item.isRefereeRewardGiven)
                : Boolean(item.isReferrerRewardGiven);
            const completedRides = Number(item.completedRidesCount || 0);
            const requiredRides = Number(item.minRidesForActivation || 0);

            return {
                id: item.id,
                referralCodeUsed: item.referralCodeUsed || null,
                role: isReferee ? "REFEREE" : "REFERRER",
                referee: {
                    uid: otherParty?.uid || (isReferee ? item.referrerUserId : item.refereeUserId),
                    name: otherPartyName,
                    phoneNo: otherParty?.phoneNo || null,
                    email: otherParty?.email || null,
                    profileImage: otherParty?.driverProfile?.profilePic || otherParty?.profileImage || null,
                },
                refereeName: otherPartyName,
                referralType: item.referralType,
                type: item.referralType === "DRIVER" ? "Driver" : "Rider",
                rewardStatus: item.rewardStatus,
                status: item.rewardStatus,
                referrerBonusCoins: Number(item.referrerBonusCoins || 0),
                refereeBonusCoins: Number(item.refereeBonusCoins || 0),
                bonusCoins: coins,
                referrerBonusAmount: Number(item.referrerBonusCoins || 0),
                refereeBonusAmount: Number(item.refereeBonusCoins || 0),
                bonus: coins,
                completedRidesCount: completedRides,
                requiredRides,
                ridesRemaining: Math.max(0, requiredRides - completedRides),
                isRewardGiven,
                date: item.rewardedAt || item.createdAt,
                rewardedAt: item.rewardedAt || null,
                createdAt: item.createdAt,
            };
        });

        return returnFormatter(true, driverReferralHistoryFetchedSuccessfullyMessage, {
            items: formattedItems,
            summary: {
                totalReferrals,
                successfulReferrals,
                pendingReferrals,
                cancelledReferrals,
                expiredReferrals,
                totalCoinsEarned,
            },
            pagination: {
                page,
                limit,
                total,
                totalPages: Math.ceil(total / limit) || 1,
            },
        });
    } catch (error) {
        console.error("getDriverReferralHistoryHelper error :", error);
        return returnFormatter(false, driverReferralHistoryFetchFailedMessage, error);
    }
};
