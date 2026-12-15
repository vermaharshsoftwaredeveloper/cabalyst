import { z } from 'zod';
import prisma from '../../../config/db.js';
import { returnFormatter } from '../../../formatters/common.formatter.js';
import { toRound2 } from '../../../utils/currency.js';
import {
    generateReferralCodeFormatter, generateRideOtpFormatter, createPassengerProfileFormatter, userOnboardingStatusUpdateFormatter, userEmailUpdateFormatter, passengerProfileIncludeFormatter,
    updateUserProfileFormatter,
    updatePassengerProfileFormatter,
} from '../../../formatters/user/user/passenger.formatter.js';
import {
    createReferralFromCode,
    validateReferralForUser,
    getReferralConfig,
} from '../../common/referral/referral.helper.js';
import {
    passengerOnlyOnboardingMessage, passengerOnboardingAlreadyCompletedMessage, passengerValidationFailedMessage,
    passengerProfileCreatedSuccessMessage,
    failedToCompletePassengerOnboardingMessage,
    passengerProfileNotFoundMessage,
    passengerProfileFetchedSuccessMessage,
    failedToFetchPassengerProfileMessage,
    passengerProfileUpdatedSuccessMessage,
    emailOrPhoneAlreadyInUseMessage,
    profileNotFoundToUpdateMessage,
    failedToUpdatePassengerProfileMessage,
    rewardDashboardFetchedMessage,
    rewardHistoryFetchedMessage,
} from '../../../constants/userMessage.constant.js';
import { getRewardSettings, getRewardTransactionHistory } from '../../common/reward/reward.helper.js';



const passengerOnboardingSchema = z.object({
    firstName: z.string().min(1),
    lastName: z.string().optional(),
    gender: z.enum(['MALE', 'FEMALE', 'OTHER']).optional(),
    email: z.string().email().optional(),
    profilePic: z.string().url({ message: 'Invalid URL for profile picture' }).optional(),
    cityId: z.string().optional(),
    referredByCode: z.string().optional(),
});



const updateProfileSchema = z.object({
    email: z.string().email().optional(),
    fullName: z.string().optional(),
    firstName: z.string().optional(),
    lastName: z.string().optional(),
    gender: z.enum(['MALE', 'FEMALE', 'OTHER']).optional(),
    dateOfBirth: z.string().optional(),
    profilePic: z.string().optional(),
    cityId: z.string().optional(),
    stateId: z.string().optional(),
});



export const getUniqueReferralCode = async (firstName) => {
    let referralCode;
    let isUnique = false;

    while (!isUnique) {
        referralCode = generateReferralCodeFormatter(firstName);
        const existingProfile = await prisma.passengerProfile.findUnique({
            where: { referralCode },
        });
        const existingUser = await prisma.user.findUnique({
            where: { referralCode },
        });

        if (!existingProfile && !existingUser) {
            isUnique = true;
        }
    }

    return referralCode;
};



export const onboardHelper = async (user, body) => {
    try {
        const userId = user.uid;
        const existingProfile = await prisma.passengerProfile.findUnique({
            where: { passengerId: userId },
        });

        if (existingProfile) {
            return returnFormatter(false, passengerOnboardingAlreadyCompletedMessage, null);
        }

        const result = passengerOnboardingSchema.safeParse(body);

        if (!result.success) {
            return returnFormatter(false, passengerValidationFailedMessage, result.error.issues);
        }

        const { firstName, lastName, gender, email, profilePic, cityId, referredByCode } = result.data;

        if (referredByCode) {
            const referralValidation = await validateReferralForUser({
                referralType: 'RIDER',
                referralCode: referredByCode,
                refereeUserId: userId,
                merchantId: user.merchantId || null,
            });

            if (!referralValidation.status) {
                return referralValidation;
            }
        }

        const referralCode = await getUniqueReferralCode(firstName);
        const rideOtp = generateRideOtpFormatter();

        const newPassengerProfile = await prisma.$transaction(async (tx) => {
            const profile = await tx.passengerProfile.create({
                data: createPassengerProfileFormatter({
                    userId,
                    firstName,
                    lastName,
                    gender,
                    profilePic,
                    cityId,
                    rideOtp,
                    referralCode,
                }),
            });

            await tx.user.update({
                where: { uid: userId },
                data: {
                    ...userOnboardingStatusUpdateFormatter(),
                    referralCode,
                },
            });

            if (referredByCode) {
                const referralResult = await createReferralFromCode({
                    referralType: 'RIDER',
                    referralCode: referredByCode,
                    refereeUserId: userId,
                    merchantId: user.merchantId || null,
                }, tx);

                if (!referralResult.status) {
                    throw Object.assign(new Error(referralResult.message), {
                        referralResult,
                    });
                }
            }

            if (email) {
                await tx.user.update({
                    where: { uid: userId },
                    data: userEmailUpdateFormatter(email),
                });
            }

            return profile;
        });

        return returnFormatter(true, passengerProfileCreatedSuccessMessage, newPassengerProfile);
    } catch (error) {
        console.error('onboardHelper error :', error);
        return returnFormatter(false, failedToCompletePassengerOnboardingMessage, error);
    }
};




import { buildPassengerAccessFormatter, daysLeftForDeletionFormatter, resolveIsNewUser } from '../../../formatters/user/userProfile/profile.formatter.js';

export const getProfileHelper = async (user) => {
    try {
        const userId = user.uid;
        const [fullUser, tripStats] = await Promise.all([
            prisma.user.findUnique({
                where: { uid: userId },
                include: {
                    passengerProfile: {
                        include: {
                            city: {
                                include: {
                                    state: true,
                                },
                            },
                        },
                    },
                    merchant: true,
                    wallet: true,
                },
            }),
            prisma.booking.aggregate({
                where: { passengerId: userId },
                _count: { bookingId: true },
                _avg: { ratingByDriver: true },
            }),
        ]);

        if (!fullUser) {
            return returnFormatter(false, passengerProfileNotFoundMessage, null);
        }

        const passProfile = fullUser.passengerProfile || {};
        const firstName = passProfile.firstName || (fullUser.fullName ? fullUser.fullName.split(' ')[0] : null);
        const lastName = passProfile.lastName || (fullUser.fullName ? fullUser.fullName.split(' ').slice(1).join(' ') || null : null);
        const fullName = fullUser.fullName || [firstName, lastName].filter(Boolean).join(' ') || null;
        const profilePic = passProfile.profilePic || fullUser.profileImage || null;
        const access = buildPassengerAccessFormatter();
        const currentWalletBalance = fullUser.wallet?.balance ? Number(fullUser.wallet.balance) : 0;
        const tripCount = tripStats?._count?.bookingId || 0;
        const avgRating = Number((tripStats?._avg?.ratingByDriver || 0).toFixed(1));

        const formattedMerchant = fullUser.merchant ? {
            merchantId: fullUser.merchant.merchantId,
            code: fullUser.merchant.code,
            name: fullUser.merchant.name,
            legalName: fullUser.merchant.legalName,
            contactName: fullUser.merchant.contactName,
        } : null;

        const formattedProfile = {
            uid: fullUser.uid,
            displayId: fullUser.displayId || null,
            firstName,
            lastName,
            fullName,
            email: fullUser.email || null,
            phoneNo: fullUser.phoneNo || null,
            countryCode: fullUser.countryCode || null,
            profilePic,
            gender: passProfile.gender || null,
            dateOfBirth: passProfile.dateOfBirth || null,
            userRole: fullUser.userRole,
            isNewUser: resolveIsNewUser(fullUser),
            onboardingStatus: Boolean(fullUser.passengerProfile) || Boolean(fullUser.onboardingStatus),
            status: passProfile.status || 'ACTIVE',
            isPhoneVerified: Boolean(fullUser.isPhoneVerified),
            isEmailVerified: Boolean(fullUser.isEmailVerified),
            isDeleted: Boolean(fullUser.isDeleted),
            deletedAt: fullUser.deletedAt || null,
            remainingRecoveryDays: daysLeftForDeletionFormatter(fullUser),
            referralCode: passProfile.referralCode || fullUser.referralCode || null,
            rewardCoins: fullUser.rewardCoins || 0,
            // walletBalance: currentWalletBalance,
            walletBallence: currentWalletBalance,
            rating: avgRating,
            tripCount,
            cityId: passProfile.cityId || null,
            city: passProfile.city || null,
            merchantId: fullUser.merchantId || null,
            merchant: formattedMerchant,
            createdAt: fullUser.createdAt,
            updatedAt: fullUser.updatedAt,
            access,
        };

        return returnFormatter(true, passengerProfileFetchedSuccessMessage, formattedProfile);
    } catch (error) {
        console.error('getPassengerProfileHelper error :', error);
        return returnFormatter(false, failedToFetchPassengerProfileMessage, error);
    }
};




export const updateProfileHelper = async (user, body) => {
    try {
        const userId = user.uid;
        const validatedBody = updateProfileSchema.parse(body);
        const { email, profilePic, fullName, firstName: inputFirstName, lastName: inputLastName, gender, dateOfBirth, cityId, stateId } = validatedBody;

        const computedFullName = fullName || [inputFirstName, inputLastName].filter(Boolean).join(' ') || undefined;
        const computedFirstName = inputFirstName || (fullName ? fullName.split(' ')[0] : undefined);
        const computedLastName = inputLastName || (fullName ? fullName.split(' ').slice(1).join(' ') || undefined : undefined);

        let targetCityId = cityId;
        if (!targetCityId && stateId) {
            const cityInState = await prisma.city.findFirst({
                where: { stateId, isActive: true },
            });
            if (cityInState) {
                targetCityId = cityInState.id;
            }
        }

        await prisma.$transaction(async (tx) => {
            const userUpdateData = updateUserProfileFormatter({ email, fullName: computedFullName, profilePic });
            const passengerUpdateData = updatePassengerProfileFormatter({ firstName: computedFirstName, lastName: computedLastName, profilePic, gender, dateOfBirth, cityId: targetCityId });

            if (Object.keys(userUpdateData).length) {
                await tx.user.update({
                    where: { uid: userId },
                    data: userUpdateData,
                });
            }

            const existingPassengerProfile = await tx.passengerProfile.findUnique({
                where: { passengerId: userId },
            });

            if (existingPassengerProfile && Object.keys(passengerUpdateData).length) {
                await tx.passengerProfile.update({
                    where: { passengerId: userId },
                    data: passengerUpdateData,
                });
            }
        });

        const updatedProfile = await getProfileHelper(user);
        return returnFormatter(true, passengerProfileUpdatedSuccessMessage, updatedProfile.data);
    } catch (error) {
        console.error('updatePassengerProfileHelper error :', error);

        if (error instanceof z.ZodError) {
            return returnFormatter(false, passengerValidationFailedMessage, error.issues);
        }

        if (error.code === 'P2002') {
            return returnFormatter(false, emailOrPhoneAlreadyInUseMessage, null);
        }

        if (error.code === 'P2025') {
            return returnFormatter(false, profileNotFoundToUpdateMessage, null);
        }

        return returnFormatter(false, failedToUpdatePassengerProfileMessage, error);
    }
};

export const getPassengerRewardsDashboardHelper = async (user, merchantId = null) => {
    try {
        if (!user || !user.uid) {
            return returnFormatter(false, 'Unauthorized user.', null);
        }

        const effectiveMerchantId = merchantId || user.merchantId || null;

        const [userRecord, rewardSettings, referralConfig] = await Promise.all([
            prisma.user.findUnique({
                where: { uid: user.uid },
                select: {
                    uid: true,
                    rewardCoins: true,
                    merchantId: true,
                    passengerProfile: {
                        select: {
                            referralCode: true,
                            firstName: true,
                            lastName: true,
                        },
                    },
                },
            }),
            effectiveMerchantId ? getRewardSettings(effectiveMerchantId) : null,
            effectiveMerchantId ? getReferralConfig('RIDER', effectiveMerchantId) : null,
        ]);

        if (!userRecord) {
            return returnFormatter(false, 'Passenger not found.', null);
        }

        const coinsPerRupee = rewardSettings?.coinsPerRupee || 100;
        const rewardCoins = userRecord.rewardCoins || 0;
        const coinValueInCurrency = coinsPerRupee > 0 ? toRound2(rewardCoins / coinsPerRupee) : 0;
        const referralCode = userRecord.passengerProfile?.referralCode || '';
        const referrerBonusCoins = Number(referralConfig?.referrerBonusCoins || 100);
        const refereeBonusCoins = Number(referralConfig?.refereeBonusCoins || 0);
        const shareText = `Share your friends and earn ${referrerBonusCoins} coins for each friend who joins!`;
        const shareMessage = `Use my referral code ${referralCode} to sign up and get bonus coins! ${shareText}`;

        const milestoneRules = effectiveMerchantId
            ? await prisma.adminMilestoneRule.findMany({
                where: {
                    merchantId: effectiveMerchantId,
                    ownerType: 'USER',
                    isActive: true,
                },
                orderBy: { threshold: 'asc' },
            })
            : [];

        const completedRidesCount = await prisma.booking.count({
            where: {
                passengerId: user.uid,
                status: 'COMPLETED',
            },
        });

        const achievements = milestoneRules.length > 0
            ? await prisma.milestoneAchievement.findMany({
                where: {
                    userId: user.uid,
                    milestoneRuleId: { in: milestoneRules.map((r) => r.id) },
                },
            })
            : [];
        const achievementMap = new Map(achievements.map((a) => [a.milestoneRuleId, a]));

        const milestones = milestoneRules.map((rule) => {
            const isCompleted = achievementMap.has(rule.id) || completedRidesCount >= rule.threshold;
            const progress = Math.min(completedRidesCount, rule.threshold);
            const progressPercentage = rule.threshold > 0 ? Math.min(100, Math.round((progress / rule.threshold) * 100)) : 0;

            return {
                id: rule.id,
                name: rule.name,
                metricType: rule.metricType,
                threshold: rule.threshold,
                coins: rule.coins,
                duration: rule.duration,
                currentProgress: progress,
                progressPercentage,
                isCompleted,
                achievedAt: achievementMap.get(rule.id)?.awardedAt || null,
            };
        });

        const recentHistory = await getRewardTransactionHistory({
            userId: user.uid,
            userRole: 'PASSENGER',
            page: 1,
            limit: 5,
        });

        const dashboardData = {
            rewardCoins,
            coinValueInCurrency,
            coinsPerRupee,
            referralCode,
            shareText,
            referral: {
                referralCode,
                referrerBonusCoins,
                refereeBonusCoins,
                shareText,
                shareMessage,
                minRidesForActivation: Number(referralConfig?.minRidesForActivation || 1),
                isEnabled: Boolean(referralConfig?.isEnabled ?? true),
            },
            redemptionRules: {
                isRedemptionEnabled: rewardSettings?.isRedemptionEnabled ?? true,
                coinsPerRupee,
                maxCoinsPerApply: rewardSettings?.maxCoinsPerApply || 0,
                maxCoinsPerDay: rewardSettings?.maxCoinsPerDay ?? null,
                maxDiscountPercentPerApply: rewardSettings?.maxDiscountPercentPerApply ? Number(rewardSettings.maxDiscountPercentPerApply) : null,
            },
            earnMoreMilestones: milestones,
            history: recentHistory.items || [],
            recentTransactions: recentHistory.items || [],
        };

        return returnFormatter(true, rewardDashboardFetchedMessage, dashboardData);
    } catch (error) {
        console.error('getPassengerRewardsDashboardHelper error:', error);
        return returnFormatter(false, error.message || 'Failed to fetch reward dashboard.', null);
    }
};

export const getPassengerRewardsHistoryHelper = async (user, query = {}) => {
    try {
        if (!user || !user.uid) {
            return returnFormatter(false, 'Unauthorized user.', null);
        }

        const rawCategory = String(query.sourceType || query.category || '').trim().toUpperCase();
        let targetSourceType;

        if (['MILESTONE', 'REFERRAL', 'REDEMPTION'].includes(rawCategory)) {
            targetSourceType = rawCategory;
        }

        const historyResult = await getRewardTransactionHistory({
            userId: user.uid,
            userRole: 'PASSENGER',
            page: query.page,
            limit: query.limit,
            sourceType: targetSourceType,
            sourceTypeIn: targetSourceType ? undefined : ['MILESTONE', 'REFERRAL', 'REDEMPTION'],
            transactionType: query.type,
            fromDate: query.fromDate,
            toDate: query.toDate,
            search: query.search,
        });

        const availableCategories = ['ALL', 'MILESTONE', 'REFERRAL', 'REDEMPTION'];

        return returnFormatter(true, rewardHistoryFetchedMessage, {
            categories: availableCategories,
            currentCategory: targetSourceType || 'ALL',
            ...historyResult,
        });
    } catch (error) {
        console.error('getPassengerRewardsHistoryHelper error:', error);
        return returnFormatter(false, error.message || 'Failed to fetch reward history.', null);
    }
};
