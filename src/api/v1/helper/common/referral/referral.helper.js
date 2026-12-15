import prisma from "../../../config/db.js";
import { returnFormatter } from "../../../formatters/common.formatter.js";
import { creditRewardCoins } from "../reward/reward.helper.js";
import { isPlatformFeatureEnabled } from "../platformFeature.helper.js";
import { referralProgramDisabledMessage } from "../../../constants/userMessage.constant.js";

export const invalidReferralCodeMessage = "Invalid referral code provided.";
export const referralUsageLimitReachedMessage = "Referral usage limit reached for this code.";
export const referralSelfUseMessage = "You cannot use your own referral code.";
export const referralSummaryFetchedMessage = "Referral details fetched successfully.";
export const referralHistoryFetchedMessage = "Referral usage fetched successfully.";

const defaultReferralConfigs = {
    RIDER: {
        referralType: "RIDER",
        referrerBonusCoins: 0,
        refereeBonusCoins: 0,
        minRidesForActivation: 1,
        maxReferralsPerUser: 5,
        isEnabled: true,
    },
    DRIVER: {
        referralType: "DRIVER",
        referrerBonusCoins: 0,
        refereeBonusCoins: 0,
        minRidesForActivation: 5,
        maxReferralsPerUser: 5,
        isEnabled: true,
    },
};

const getDisplayName = (user) => {
    const profile =
        user?.userRole === "DRIVER"
            ? user?.driverProfile
            : user?.passengerProfile;

    return (
        user?.fullName ||
        [profile?.firstName, profile?.lastName].filter(Boolean).join(" ").trim() ||
        null
    );
};

const formatConfig = (config) => {
    if (!config) return null;

    return {
        referralType: config.referralType,
        referrerBonusCoins: Number(config.referrerBonusCoins || 0),
        refereeBonusCoins: Number(config.refereeBonusCoins || 0),
        referrerBonusAmount: Number(config.referrerBonusCoins || 0),
        refereeBonusAmount: Number(config.refereeBonusCoins || 0),
        minRidesForActivation: Number(config.minRidesForActivation || 0),
        maxReferralsPerUser: config.maxReferralsPerUser,
        isEnabled: Boolean(config.isEnabled),
        updatedAt: config.updatedAt,
    };
};

export const getReferralConfig = async (referralType, merchantId = null, tx = prisma) => {
    const type = String(referralType || "").toUpperCase();
    const defaults = defaultReferralConfigs[type];

    if (!defaults || !merchantId) return null;

    return tx.adminReferralConfig.upsert({
        where: {
            merchantId_referralType: {
                merchantId,
                referralType: type,
            },
        },
        update: {},
        create: {
            merchantId,
            ...defaults,
        },
    });
};

export const resolveReferrerByCode = async (referralType, referralCode, tx = prisma) => {
    const type = String(referralType || "").toUpperCase();
    const code = String(referralCode || "").trim();

    if (!code) return null;

    const expectedRole = type === "DRIVER" ? "DRIVER" : "PASSENGER";
    let referrer = await tx.user.findUnique({
        where: { referralCode: code },
        include: {
            passengerProfile: true,
            driverProfile: true,
        },
    });

    if (!referrer && type === "RIDER") {
        const passengerProfile = await tx.passengerProfile.findUnique({
            where: { referralCode: code },
            include: { user: true },
        });

        if (passengerProfile?.user) {
            referrer = {
                ...passengerProfile.user,
                passengerProfile,
                driverProfile: null,
            };
        }
    }

    if (!referrer || referrer.userRole !== expectedRole) return null;
    if (type === "DRIVER" && !referrer.driverProfile) return null;
    if (type === "RIDER" && !referrer.passengerProfile) return null;

    return referrer;
};

export const createReferralFromCode = async ({
    referralType,
    referralCode,
    refereeUserId,
    merchantId = null,
}, tx = prisma) => {
    const validation = await validateReferralForUser({
        referralType,
        referralCode,
        refereeUserId,
        merchantId,
    }, tx);

    if (!validation.status) return validation;
    if (!validation.data) return validation;
    if (validation.data.alreadyRecorded) return validation;

    const { type, code, config, referrer } = validation.data;
    const referral = await tx.referral.create({
        data: {
            merchantId,
            referrerUserId: referrer.uid,
            refereeUserId,
            referralType: type,
            referralCodeUsed: code,
            referrerBonusCoins: config.referrerBonusCoins,
            refereeBonusCoins: config.refereeBonusCoins,
            minRidesForActivation: config.minRidesForActivation,
            maxReferralsPerUser: config.maxReferralsPerUser,
        },
    });

    return returnFormatter(true, "Referral recorded successfully.", referral);
};

export const validateReferralForUser = async ({
    referralType,
    referralCode,
    refereeUserId,
    merchantId = null,
}, tx = prisma) => {
    const type = String(referralType || "").toUpperCase();
    const code = String(referralCode || "").trim();

    if (!code) {
        return returnFormatter(true, "No referral code provided.", null);
    }

    if (!merchantId) {
        return returnFormatter(true, "No merchant context provided.", null);
    }

    if (!(await isPlatformFeatureEnabled("pricing.referral_program", true))) {
        return returnFormatter(true, referralProgramDisabledMessage, null);
    }

    const config = await getReferralConfig(type, merchantId, tx);

    if (!config?.isEnabled) {
        return returnFormatter(true, "Referral program is disabled.", null);
    }

    const referrer = await resolveReferrerByCode(type, code, tx);

    if (!referrer) {
        return returnFormatter(false, invalidReferralCodeMessage, null);
    }

    if (refereeUserId && referrer.uid === refereeUserId) {
        return returnFormatter(false, referralSelfUseMessage, null);
    }

    if (refereeUserId) {
        const existingReceivedReferral = await tx.referral.findUnique({
            where: {
                merchantId_refereeUserId: {
                    merchantId,
                    refereeUserId,
                },
            },
            select: { id: true },
        });

        if (existingReceivedReferral) {
            return returnFormatter(true, "Referral already recorded for this user.", {
                ...existingReceivedReferral,
                alreadyRecorded: true,
            });
        }
    }

    if (config.maxReferralsPerUser) {
        const referralCount = await tx.referral.count({
            where: {
                referrerUserId: referrer.uid,
                referralType: type,
                merchantId,
            },
        });

        if (referralCount >= config.maxReferralsPerUser) {
            return returnFormatter(false, referralUsageLimitReachedMessage, null);
        }
    }

    return returnFormatter(true, "Referral is valid.", {
        type,
        code,
        config,
        referrer,
    });
};

export const creditReferralRewards = async (referral, tx = prisma) => {
    const referrerBonusCoins = Number(referral.referrerBonusCoins || 0);
    const refereeBonusCoins = Number(referral.refereeBonusCoins || 0);
    const referralLabel = referral.referralType === "DRIVER" ? "Driver" : "Rider";

    await creditRewardCoins({
        userId: referral.referrerUserId,
        coins: referrerBonusCoins,
        sourceType: "REFERRAL",
        description: `${referralLabel} referral bonus coins - referrer`,
        referenceId: referral.id,
    }, tx);

    await creditRewardCoins({
        userId: referral.refereeUserId,
        coins: refereeBonusCoins,
        sourceType: "REFERRAL",
        description: `${referralLabel} referral bonus coins - referee`,
        referenceId: referral.id,
    }, tx);
};

export const recordReferralProgress = async ({
    referralType,
    refereeUserId,
    merchantId = null,
}, tx = prisma) => {
    const type = String(referralType || "").toUpperCase();
    if (!merchantId) return null;
    if (!(await isPlatformFeatureEnabled("pricing.referral_program", true))) {
        return null;
    }

    const referral = await tx.referral.findUnique({
        where: {
            merchantId_refereeUserId: {
                merchantId,
                refereeUserId,
            },
        },
    });

    if (!referral || referral.referralType !== type) return null;

    const nextCompletedRidesCount = Number(referral.completedRidesCount || 0) + 1;
    const shouldCredit =
        referral.rewardStatus !== "CREDITED" &&
        nextCompletedRidesCount >= Number(referral.minRidesForActivation || 0);

    const updatedReferral = await tx.referral.update({
        where: { id: referral.id },
        data: {
            completedRidesCount: nextCompletedRidesCount,
            ...(shouldCredit
                ? {
                    rewardStatus: "CREDITED",
                    isReferrerRewardGiven: true,
                    isRefereeRewardGiven: true,
                    rewardedAt: new Date(),
                }
                : {}),
        },
    });

    if (shouldCredit) {
        await creditReferralRewards(updatedReferral, tx);
    }

    return updatedReferral;
};

const formatReferralHistoryItem = (item, currentUserId = null) => {
    const isReferee = Boolean(currentUserId && item.refereeUserId === currentUserId);
    const bonusCoins = isReferee
        ? Number(item.refereeBonusCoins || 0)
        : Number(item.referrerBonusCoins || 0);

    return {
        id: item.id,
        referrer: getDisplayName(item.referrer),
        referee: getDisplayName(item.referee),
        type: item.referralType === "DRIVER" ? "Driver" : "Rider",
        role: isReferee ? "REFEREE" : "REFERRER",
        referrerBonusCoins: Number(item.referrerBonusCoins || 0),
        refereeBonusCoins: Number(item.refereeBonusCoins || 0),
        bonusCoins,
        referrerBonusAmount: Number(item.referrerBonusCoins || 0),
        refereeBonusAmount: Number(item.refereeBonusCoins || 0),
        bonus: bonusCoins,
        date: item.rewardedAt || item.createdAt,
        status: item.rewardStatus,
        completedRidesCount: item.completedRidesCount,
        requiredRides: item.minRidesForActivation,
    };
};

const referralUserInclude = {
    referrer: {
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
    referee: {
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
};

export const getReferralSummary = async ({
    referralType,
    userId,
    merchantId = null,
    query = {},
}, tx = prisma) => {
    const type = String(referralType || "").toUpperCase();
    const page = Number(query?.page) > 0 ? Number(query.page) : 1;
    const limit = Number(query?.limit) > 0 ? Number(query.limit) : 10;
    const skip = (page - 1) * limit;
    const search = query?.search?.trim() || "";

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

    const platformEnabled = await isPlatformFeatureEnabled("pricing.referral_program", true, merchantId);
    const config = await getReferralConfig(type, merchantId, tx);
    const user = await tx.user.findUnique({
        where: { uid: userId },
        select: {
            uid: true,
            fullName: true,
            referralCode: true,
            userRole: true,
            passengerProfile: {
                select: {
                    firstName: true,
                    lastName: true,
                    referralCode: true,
                },
            },
            driverProfile: {
                select: {
                    firstName: true,
                    lastName: true,
                },
            },
        },
    });

    if (!user) {
        return returnFormatter(false, "User not found.", null);
    }

    const baseConditions = [
        {
            OR: [
                { referrerUserId: userId },
                { refereeUserId: userId },
            ],
        },
        { referralType: type },
    ];

    if (merchantId) {
        baseConditions.push({ merchantId });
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
                        passengerProfile: {
                            OR: [
                                { firstName: { contains: search, mode: "insensitive" } },
                                { lastName: { contains: search, mode: "insensitive" } },
                            ],
                        },
                    },
                },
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
                        passengerProfile: {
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

    const [sentReferrals, earnedAsReferrer, earnedAsReferee, completedTripsCount, totalSent] = await Promise.all([
        tx.referral.findMany({
            where,
            skip,
            take: limit,
            include: referralUserInclude,
            orderBy: { createdAt: "desc" },
        }),
        tx.referral.aggregate({
            where: {
                referrerUserId: userId,
                referralType: type,
                ...(merchantId ? { merchantId } : {}),
                rewardStatus: "CREDITED",
            },
            _sum: { referrerBonusCoins: true },
        }),
        tx.referral.aggregate({
            where: {
                refereeUserId: userId,
                referralType: type,
                ...(merchantId ? { merchantId } : {}),
                rewardStatus: "CREDITED",
            },
            _sum: { refereeBonusCoins: true },
        }),
        tx.booking.count({
            where: type === "DRIVER"
                ? { driverId: userId, status: "COMPLETED" }
                : { passengerId: userId, status: "COMPLETED" },
        }),
        tx.referral.count({ where }),
    ]);

    const totalReferrerCoins = Number(earnedAsReferrer?._sum?.referrerBonusCoins || 0);
    const totalRefereeCoins = Number(earnedAsReferee?._sum?.refereeBonusCoins || 0);
    const totalEarnedCoins = totalReferrerCoins + totalRefereeCoins;

    let referralCode = user.referralCode || user.passengerProfile?.referralCode || null;

    if (!referralCode && user) {
        let candidateCode;
        let isUnique = false;
        const namePrefix =
            user.driverProfile?.firstName ||
            user.passengerProfile?.firstName ||
            user.fullName ||
            type;

        while (!isUnique) {
            const cleanName = String(namePrefix || "USER")
                .trim()
                .split(" ")[0]
                .toUpperCase()
                .replace(/[^A-Z]/g, "") || "USER";
            const namePart = cleanName.substring(0, 4).padEnd(4, "X");
            const randomPart = Math.floor(100 + Math.random() * 900).toString();
            candidateCode = `${namePart}${randomPart}`;

            const collision = await tx.user.findUnique({
                where: { referralCode: candidateCode },
                select: { uid: true },
            });
            if (!collision) {
                isUnique = true;
            }
        }

        await tx.user.update({
            where: { uid: userId },
            data: { referralCode: candidateCode },
        });
        referralCode = candidateCode;
    }

    const requiredTrips = Number(config?.minRidesForActivation || 0);

    return returnFormatter(true, referralSummaryFetchedMessage, {
        referralType: type,
        referralCode,
        referrerName: getDisplayName(user),
        adminConfig: formatConfig(config),
        eligibility: {
            isEnabled: Boolean(config?.isEnabled) && platformEnabled,
            completedTripsCount,
            requiredTrips,
            canUseReferralFeatures: Boolean(config?.isEnabled) && platformEnabled && completedTripsCount >= requiredTrips,
            platformEnabled,
        },
        totalEarnedCoins,
        totalEarned: totalEarnedCoins,
        history: {
            items: sentReferrals.map((item) => formatReferralHistoryItem(item, userId)),
            rows: sentReferrals.map((item) => formatReferralHistoryItem(item, userId)),
            summary: {
                page,
                limit,
                total: totalSent,
                totalPages: Math.ceil(totalSent / limit) || 1,
            },
            page,
            limit,
            total: totalSent,
            totalPages: Math.ceil(totalSent / limit) || 1,
        },
    });
};

export const getReferralUsageHistory = async (query = {}, tx = prisma) => {
    const page = Number(query?.page) > 0 ? Number(query.page) : 1;
    const limit = Number(query?.limit) > 0 ? Number(query.limit) : 10;
    const skip = (page - 1) * limit;
    const type = query?.type?.trim()?.toUpperCase() || "";
    const status = query?.status?.trim()?.toUpperCase() || "";
    const search = query?.search?.trim() || "";
    const merchantId = query?.merchantId?.trim() || "";
    const where = {};

    if (type) where.referralType = type;
    if (status) where.rewardStatus = status;
    if (merchantId) where.merchantId = merchantId;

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
        where.createdAt = {
            ...(fromDate ? { gte: fromDate } : {}),
            ...(toDate ? { lte: toDate } : {}),
        };
    }

    if (search) {
        where.OR = [
            { referralCodeUsed: { contains: search, mode: "insensitive" } },
            { referrer: { fullName: { contains: search, mode: "insensitive" } } },
            { referrer: { email: { contains: search, mode: "insensitive" } } },
            { referrer: { phoneNo: { contains: search, mode: "insensitive" } } },
            { referee: { fullName: { contains: search, mode: "insensitive" } } },
            { referee: { email: { contains: search, mode: "insensitive" } } },
            { referee: { phoneNo: { contains: search, mode: "insensitive" } } },
            {
                referrer: {
                    passengerProfile: {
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
            {
                referee: {
                    passengerProfile: {
                        OR: [
                            { firstName: { contains: search, mode: "insensitive" } },
                            { lastName: { contains: search, mode: "insensitive" } },
                        ],
                    },
                },
            },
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
        ];
    }

    const [items, total] = await Promise.all([
        tx.referral.findMany({
            where,
            skip,
            take: limit,
            include: referralUserInclude,
            orderBy: { createdAt: "desc" },
        }),
        tx.referral.count({ where }),
    ]);

    return returnFormatter(true, referralHistoryFetchedMessage, {
        items: items.map(formatReferralHistoryItem),
        pagination: {
            page,
            limit,
            total,
            totalPages: Math.ceil(total / limit),
        },
    });
};
