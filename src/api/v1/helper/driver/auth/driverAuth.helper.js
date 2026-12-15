import bcrypt from 'bcrypt';
import prisma from '../../../config/db.js';
import { returnFormatter } from '../../../formatters/common.formatter.js';
import { issueAppSession, signOutAppSession, buildSessionMetadata } from '../../auth/session.helper.js';
import { generateAppToken, verifyAppToken, expireAppToken } from '../../../utils/jwt.js';
import { driverAuthResponseFormatter, driverMeResponseFormatter } from '../../../formatters/driver/auth/driverAuth.formatter.js';
import { getAdminTrackingVehicleIcons } from '../../../utils/tracking.util.js';
import { sendOtpSms, verifyOtp as verifyMsg91Otp } from '../../../utills/sms.js';
import {
    DEFAULT_COUNTRY_CODE,
    buildPhoneLookupCandidates,
    normalizeDialCode,
    normalizePhoneWithCountryCode,
    validateTenDigitPhoneNo,
} from '../../common/contactValidation.helper.js';
import { getDriverOnboardingStateHelper } from '../driverProfile/driverOnboarding.helper.js';
import {
    driverIncludeFormatter,
    generateDriverReferralCodeFormatter,
} from '../../../formatters/driver/driverProfile/driverProfile.formatter.js';
import { daysLeftForDeletionFormatter } from '../../../formatters/user/userProfile/profile.formatter.js';
import { generateUniqueDriverDisplayId } from '../../../utils/displayId.util.js';
import crypto from 'crypto';

const getDriverEnrichedData = async (driverId) => {
    try {
        const [
            vehicleIcons,
            tripStats,
            completedOrderCount,
            canceledOrderCount,
            activeOrderCount,
            reviewStats,
            wallet,
            activeSubscription,
            driverVehicle,
        ] = await Promise.all([
            getAdminTrackingVehicleIcons().catch(() => null),
            prisma.booking.aggregate({
                where: { driverId },
                _count: { bookingId: true },
                _avg: { ratingByPassenger: true },
            }).catch(() => null),
            prisma.booking.count({
                where: { driverId, status: 'COMPLETED' },
            }).catch(() => 0),
            prisma.booking.count({
                where: { driverId, status: 'CANCELED' },
            }).catch(() => 0),
            prisma.booking.count({
                where: {
                    driverId,
                    status: { in: ['ACCEPTED', 'ARRIVED', 'IN_PROGRESS'] },
                },
            }).catch(() => 0),
            prisma.review.aggregate({
                where: {
                    targetId: driverId,
                    targetType: 'DRIVER',
                    isSkipped: false,
                    status: 'SUBMITTED',
                    rating: { gt: 0 },
                },
                _avg: { rating: true },
                _count: { rating: true },
            }).catch(() => null),
            prisma.wallet.findUnique({
                where: { userId: driverId },
                select: { balance: true },
            }).catch(() => null),
            prisma.driverSubscriptionPurchase.findFirst({
                where: {
                    driverId,
                    status: 'ACTIVE',
                    endDate: { gte: new Date() },
                },
                include: {
                    plan: {
                        include: {
                            vehicleCategory: { select: { name: true } },
                            city: { select: { name: true } },
                        },
                    },
                },
                orderBy: { endDate: 'desc' },
            }).catch(() => null),
            prisma.driverVehicle.findFirst({
                where: { driverId },
                include: { vehicleCategory: true },
                orderBy: [
                    { isDefault: 'desc' },
                    { createdAt: 'desc' },
                ],
            }).catch(() => null),
        ]);

        const totalRatings = reviewStats?._count?.rating || 0;
        const rating = totalRatings > 0
            ? Number((reviewStats._avg.rating || 0).toFixed(1))
            : Number((tripStats?._avg?.ratingByPassenger || 0).toFixed(1));

        const stats = {
            rating,
            totalRatings,
            orderCount: tripStats?._count?.bookingId || 0,
            completedOrderCount,
            canceledOrderCount,
            activeOrderCount,
        };

        return {
            vehicleIcons,
            stats,
            wallet,
            activeSubscription,
            driverVehicle,
        };
    } catch (err) {
        console.error('getDriverEnrichedData error:', err);
        return {
            vehicleIcons: null,
            stats: {
                rating: 0,
                totalRatings: 0,
                orderCount: 0,
                completedOrderCount: 0,
                canceledOrderCount: 0,
                activeOrderCount: 0,
            },
            wallet: null,
            activeSubscription: null,
            driverVehicle: null,
        };
    }
};

export const driverLoginHelper = async ({ displayId, email, password, metadata = {} }) => {
    try {
        const cleanDisplayId = String(displayId || '').trim().toUpperCase();
        const cleanEmail = String(email || '').trim().toLowerCase();
        const cleanPassword = String(password || '').trim();

        if (!cleanDisplayId) {
            return returnFormatter(false, 'Merchant display ID is required.', null);
        }

        if (!cleanEmail) {
            return returnFormatter(false, 'Email is required.', null);
        }

        if (!cleanPassword) {
            return returnFormatter(false, 'Password is required.', null);
        }

        const merchant = await prisma.merchant.findFirst({
            where: {
                displayId: cleanDisplayId,
                isDeleted: false,
            },
            include: {
                platformSettings: true,
                revenueSetting: true,
            },
        });

        if (!merchant) {
            return returnFormatter(false, 'Merchant not found with the provided display ID.', null);
        }

        if (merchant.status !== 'ACTIVE') {
            return returnFormatter(false, 'Merchant account is currently inactive or suspended.', null);
        }

        const user = await prisma.user.findFirst({
            where: {
                email: cleanEmail,
                merchantId: merchant.merchantId,
                userRole: 'DRIVER',
                isDeleted: false,
            },
            include: {
                driverProfile: {
                    include: {
                        vehicle: {
                            include: {
                                vehicleCategory: true,
                            },
                        },
                    },
                },
            },
        });

        if (!user) {
            return returnFormatter(false, 'Invalid email or password.', null);
        }

        if (!user.password) {
            return returnFormatter(false, 'Driver account has no password set. Please reset your password.', null);
        }

        const isPasswordMatch = await bcrypt.compare(cleanPassword, user.password);
        if (!isPasswordMatch) {
            return returnFormatter(false, 'Invalid email or password.', null);
        }

        if (user.driverProfile?.isBlockedByAdmin) {
            return returnFormatter(
                false,
                user.driverProfile.blockReason
                    ? `Driver account blocked: ${user.driverProfile.blockReason}`
                    : 'Your driver account has been blocked by admin.',
                null,
            );
        }

        const { session } = await issueAppSession(user, metadata);
        const token = generateAppToken(user, 'EMAIL', session?.id || session);

        const enrichedData = await getDriverEnrichedData(user.uid);

        const responseData = driverAuthResponseFormatter({
            token,
            user,
            merchant,
            ...enrichedData,
        });

        return returnFormatter(true, 'Driver logged in successfully.', responseData);
    } catch (error) {
        console.error('driverLoginHelper error:', error);
        return returnFormatter(false, 'An error occurred during driver sign in.', error);
    }
};

export const driverLogoutHelper = async (authorizationHeader) => {
    try {
        const token = authorizationHeader && authorizationHeader.startsWith('Bearer ')
            ? authorizationHeader.split(' ')[1]
            : authorizationHeader;

        if (!token) {
            return returnFormatter(false, 'Authorization token missing.', null);
        }

        try {
            const payload = verifyAppToken(token);
            await signOutAppSession(payload);
        } catch (error) {
            if (error.name !== 'TokenExpiredError') {
                console.warn('driverLogoutHelper token verification notice:', error.message);
            }
        }

        await expireAppToken(token);

        return returnFormatter(true, 'Driver logged out successfully.', null);
    } catch (error) {
        console.error('driverLogoutHelper error:', error);
        return returnFormatter(false, 'An error occurred during driver sign out.', error);
    }
};

export const driverMeHelper = async (driverId) => {
    try {
        if (!driverId) {
            return returnFormatter(false, 'Driver ID is required.', null);
        }

        const [user, enrichedData] = await Promise.all([
            prisma.user.findFirst({
                where: {
                    uid: driverId,
                    userRole: 'DRIVER',
                    // isDeleted: false,
                },
                include: {
                    driverProfile: {
                        include: {
                            vehicle: {
                                include: {
                                    vehicleCategory: true,
                                },
                            },
                        },
                    },
                    merchant: {
                        include: {
                            platformSettings: true,
                            revenueSetting: true,
                        },
                    },
                },
            }),
            getDriverEnrichedData(driverId),
        ]);

        if (!user) {
            return returnFormatter(false, 'Driver not found.', null);
        }

        if (!user.driverProfile) {
            user.driverProfile = await prisma.driverProfile.upsert({
                where: { driverId: user.uid },
                update: {},
                create: {
                    driverId: user.uid,
                    firstName: user.fullName || 'Driver',
                    lastName: '',
                    profilePic: user.profileImage || '',
                    dateOfBirth: new Date('2000-01-01'),
                    gender: 'OTHER',
                    status: 'INACTIVE',
                    onboardingStatus: 'PERSONAL',
                },
                include: {
                    vehicle: {
                        include: {
                            vehicleCategory: true,
                        },
                    },
                },
            });
        }

        const effectiveMerchantId = user.merchantId || user.driverProfile?.merchantId || null;
        const onboarding = await getDriverOnboardingStateHelper(driverId, effectiveMerchantId);

        const responseData = driverMeResponseFormatter({
            user,
            merchant: user.merchant,
            ...enrichedData,
            onboarding,
        });

        return returnFormatter(true, 'Driver profile fetched successfully.', responseData);
    } catch (error) {
        console.error('driverMeHelper error:', error);
        return returnFormatter(false, 'Failed to fetch driver profile.', error);
    }
};

export const sendDriverMsg91PhoneOtpHelper = async ({ phone, dialCode = '+91', countryCode = null }, req = null) => {
    try {
        if (!phone) {
            return returnFormatter(false, 'Phone number is required.', null);
        }

        const effectiveDialCode = countryCode || dialCode || DEFAULT_COUNTRY_CODE;
        const phoneNormalized = normalizePhoneWithCountryCode(phone, effectiveDialCode, DEFAULT_COUNTRY_CODE);
        const resolvedCountryCode = phoneNormalized.countryCode || normalizeDialCode(effectiveDialCode, DEFAULT_COUNTRY_CODE);
        const cleanDialCode = resolvedCountryCode.replace('+', '');
        const cleanPhone = phoneNormalized.ok ? phoneNormalized.localPhoneNo : String(phone).replace(/\D/g, '');
        const fullNumber = `${cleanDialCode}${cleanPhone}`;
        const phoneCandidates = buildPhoneLookupCandidates(phone, resolvedCountryCode, DEFAULT_COUNTRY_CODE);

        const tenantMerchantId = req?.tenantMerchantId || req?.headers?.['x-merchant-id'] || req?.body?.merchantId || null;

        const existingDriver = await prisma.user.findFirst({
            where: {
                phoneNo: { in: phoneCandidates },
                userRole: 'DRIVER',
                ...(tenantMerchantId ? { merchantId: tenantMerchantId } : {}),
                isDeleted: false,
            },
            select: {
                uid: true,
                userRole: true,
                merchantId: true,
            },
        });

        const response = await sendOtpSms(fullNumber, null, tenantMerchantId || null);

        if (response?.type === 'error') {
            return returnFormatter(false, response.message || 'Failed to send OTP via MSG91', response.error);
        }

        return returnFormatter(true, 'OTP sent successfully to phone', {
            ...response,
            isNewUser: !existingDriver,
        });
    } catch (error) {
        console.error('sendDriverMsg91PhoneOtpHelper error:', error);
        return returnFormatter(false, 'Failed to send OTP', error);
    }
};

const getUniqueDriverReferralCode = async (name = '', tx = prisma) => {
    let referralCode;
    let isUnique = false;

    while (!isUnique) {
        referralCode = generateDriverReferralCodeFormatter(name || 'DRIVER');
        const existingUser = await tx.user.findUnique({
            where: { referralCode },
            select: { uid: true },
        });

        if (!existingUser) {
            isUnique = true;
        }
    }

    return referralCode;
};

export const driverMsg91PhoneSignInHelper = async ({ phone, dialCode = '+91', countryCode = null, otp, ...sessionBody }, req = null) => {
    try {
        if (!phone || !otp) {
            return returnFormatter(false, 'Phone number and OTP are required.', null);
        }

        const effectiveDialCode = countryCode || dialCode || DEFAULT_COUNTRY_CODE;
        const phoneValidation = normalizePhoneWithCountryCode(phone, effectiveDialCode, DEFAULT_COUNTRY_CODE);
        const resolvedCountryCode = phoneValidation.countryCode || normalizeDialCode(effectiveDialCode, DEFAULT_COUNTRY_CODE);
        const cleanDialCode = resolvedCountryCode.replace('+', '');
        const cleanPhone = phoneValidation.ok ? phoneValidation.localPhoneNo : String(phone).replace(/\D/g, '');
        const fullNumber = `${cleanDialCode}${cleanPhone}`;
        const resolvedPhoneNo = phoneValidation.ok ? phoneValidation.phoneNo : `+${fullNumber}`;
        const phoneCandidates = buildPhoneLookupCandidates(phone, resolvedCountryCode, DEFAULT_COUNTRY_CODE);

        const verifyResponse = await verifyMsg91Otp(fullNumber, otp);
        if (verifyResponse?.type === 'error') {
            return returnFormatter(false, verifyResponse.message || 'Invalid OTP', verifyResponse.error);
        }

        const tenantMerchantId = req?.tenantMerchantId || req?.headers?.['x-merchant-id'] || req?.body?.merchantId || null;

        let resolvedMerchantId = tenantMerchantId;
        if (!resolvedMerchantId) {
            const defaultMerchant = await prisma.merchant.findFirst({
                where: { status: 'ACTIVE', isDeleted: false },
                select: { merchantId: true },
            });
            resolvedMerchantId = defaultMerchant?.merchantId || null;
        }

        if (!resolvedMerchantId) {
            return returnFormatter(false, 'Merchant identifier is required to register or sign in as a driver.', null);
        }

        let user = await prisma.user.findFirst({
            where: {
                phoneNo: { in: phoneCandidates },
                merchantId: resolvedMerchantId,
                userRole: 'DRIVER',
                isDeleted: false,
            },
            include: {
                merchant: true,
                driverProfile: {
                    include: driverIncludeFormatter(),
                },
            },
        });

        if (user) {
            if (user.userRole === 'ADMIN' || user.userRole === 'SUPER_ADMIN') {
                return returnFormatter(
                    false,
                    'This phone number is registered as an Administrator account. Please use the Admin Portal.',
                    null
                );
            }
            if (user.phoneNo !== resolvedPhoneNo || !user.countryCode) {
                user = await prisma.user.update({
                    where: { uid: user.uid },
                    data: {
                        phoneNo: resolvedPhoneNo,
                        countryCode: user.countryCode || resolvedCountryCode,
                    },
                    include: {
                        merchant: true,
                        driverProfile: {
                            include: driverIncludeFormatter(),
                        },
                    },
                });
            }
        }

        let isNewUser = false;

        // Auto-create new driver if user does not exist under this merchant
        if (!user) {
            isNewUser = true;

            const newUid = crypto.randomUUID();
            const displayId = await generateUniqueDriverDisplayId(prisma);
            const referralCode = await getUniqueDriverReferralCode('DRIVER');

            user = await prisma.$transaction(async (tx) => {
                const createdUser = await tx.user.create({
                    data: {
                        uid: newUid,
                        displayId,
                        phoneNo: resolvedPhoneNo,
                        countryCode: resolvedCountryCode,
                        provider: 'MOBILE',
                        userRole: 'DRIVER',
                        merchantId: resolvedMerchantId,
                        isPhoneVerified: true,
                        referralCode,
                    },
                    include: {
                        merchant: true,
                    },
                });

                await tx.driverProfile.create({
                    data: {
                        driverId: newUid,
                        firstName: 'Driver',
                        lastName: '',
                        profilePic: '',
                        dateOfBirth: new Date('2000-01-01'),
                        gender: 'OTHER',
                        status: 'INACTIVE',
                        onboardingStatus: 'PERSONAL',
                    },
                });

                return createdUser;
            });
        }

        // Ensure driverProfile exists if user exists but profile was missing
        let driver = await prisma.driverProfile.findUnique({
            where: { driverId: user.uid },
            include: driverIncludeFormatter(),
        });

        if (!driver) {
            driver = await prisma.driverProfile.create({
                data: {
                    driverId: user.uid,
                    firstName: user.fullName || 'Driver',
                    lastName: '',
                    profilePic: user.profileImage || '',
                    dateOfBirth: new Date('2000-01-01'),
                    gender: 'OTHER',
                    status: 'INACTIVE',
                    onboardingStatus: 'PERSONAL',
                },
                include: driverIncludeFormatter(),
            });
        }

        if (driver.isBlockedByAdmin) {
            return returnFormatter(
                false,
                driver.blockReason
                    ? `Driver account blocked: ${driver.blockReason}`
                    : 'Your driver account has been blocked by admin.',
                null
            );
        }

        const metadata = buildSessionMetadata(req, sessionBody);
        const { session } = await issueAppSession(user, metadata);
        const token = generateAppToken(user, 'MOBILE', session?.id || session);

        const effectiveMerchantId = driver.user?.merchantId || user.merchantId || tenantMerchantId;
        const onboarding = await getDriverOnboardingStateHelper(user.uid, effectiveMerchantId);

        const { password: _pwd, ...sanitizedUser } = driver.user || user;
        const isDeleted = Boolean(sanitizedUser.isDeleted);
        const deletedAt = sanitizedUser.deletedAt || null;
        const remainingRecoveryDays = daysLeftForDeletionFormatter(sanitizedUser);

        return returnFormatter(true, isNewUser ? 'Driver registered and logged in successfully.' : 'Driver logged in successfully.', {
            token,
            isNewUser,
            ...driver,
            isDeleted,
            deletedAt,
            remainingRecoveryDays,
            user: {
                ...sanitizedUser,
                isDeleted,
                deletedAt,
                remainingRecoveryDays,
            },
            onboarding,
        });
    } catch (error) {
        console.error('driverMsg91PhoneSignInHelper error:', error);
        return returnFormatter(false, 'Failed to sign in with phone', error);
    }
};

