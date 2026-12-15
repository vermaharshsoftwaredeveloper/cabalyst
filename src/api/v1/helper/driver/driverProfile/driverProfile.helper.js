import { z } from 'zod';
import bcrypt from 'bcrypt';
import prisma from '../../../config/db.js';
import { returnFormatter } from '../../../formatters/common.formatter.js';
import { toRound2 } from '../../../utils/currency.js';
import {
    DEFAULT_COUNTRY_CODE,
    buildPhoneLookupCandidates,
    formatCombinedPhoneDisplay,
    normalizeDialCode,
    normalizePhoneWithCountryCode,
    realEmailAddressInvalidMessage,
    validateRealEmailAddress,
    validateTenDigitPhoneNo,
} from '../../common/contactValidation.helper.js';
import { buildPagination, parseListQuery } from '../../common/listQuery.helper.js';
import { resolveDriverId, validateDriverContext } from '../common/driverContext.helper.js';
import { generateUniqueDriverDisplayId } from '../../../utils/displayId.util.js';

import {
    createDriverUserFormatter,
    createDriverProfileFormatter,
    generateDriverReferralCodeFormatter,
    driverIncludeFormatter,
    updateDriverUserFormatter,
    updateDriverProfileFormatter,
    softDeleteDriverUserFormatter,
    softDeleteDriverProfileFormatter,
    recoverDriverUserFormatter,
    recoverDriverProfileFormatter,
} from '../../../formatters/driver/driverProfile/driverProfile.formatter.js';
import { daysLeftForDeletionFormatter } from '../../../formatters/user/userProfile/profile.formatter.js';
import {
    createReferralFromCode,
    validateReferralForUser,
} from '../../common/referral/referral.helper.js';
import {
    merchantAuthMerchantNotFoundMessage,
    resolveMerchantAuthMode,
} from '../../merchant/auth/merchantAuthMode.helper.js';
import { issueAppSession, buildSessionMetadata } from '../../auth/session.helper.js';
import { generateAppToken, verifyAppToken } from '../../../utils/jwt.js';
import { getDriverOnboardingStateHelper } from './driverOnboarding.helper.js';

import {
    allDriverRegistrationFieldsRequiredMessage,
    driverAlreadyExistsMessage,
    driverRegisteredSuccessfullyMessage,
    failedToRegisterDriverMessage,
    driverFetchedSuccessfullyMessage,
    driverMeFetchedSuccessfullyMessage,
    driverSummaryFetchedSuccessfullyMessage,
    allDriversFetchedSuccessfullyMessage,
    failedToFetchDriverMessage,
    failedToFetchDriverSummaryMessage,
    failedToFetchDriversMessage,
    failedToUpdateDriverMessage,
    driverUpdatedSuccessfullyMessage,
    noDriverUpdateDataMessage,
    driverValidationFailedMessage,
    driverMarkedForDeletionSuccessMessage,
    failedToMarkDriverForDeletionMessage,
    driverAccountRecoveredSuccessMessage,
    failedToRecoverDriverAccountMessage,
    driverAccountNotMarkedForDeletionMessage,
    driverAuthenticationRequiredMessage,
    driverNotFoundMessage,
} from '../../../constants/driverMessage.constant.js';

const toNumber = (value) => toRound2(value);

const formatDriverVehicle = (vehicle) => {
    if (!vehicle) return null;

    return {
        id: vehicle.vehicleId,
        plateNumber: vehicle.vehiclePlateNo,
        rcNo: vehicle.rcNo,
        verified: vehicle.verified,

        category: vehicle.vehicleCategory
            ? {
                id: vehicle.vehicleCategory.id,
                name: vehicle.vehicleCategory.name,
                superType: vehicle.vehicleCategory.superType,
            }
            : null,
    };
};

const formatDriverProfileDetail = async (driver) => {
    const [tripStats, recentTrips, wallet] = await Promise.all([
        prisma.booking.aggregate({
            where: {
                driverId: driver.driverId,
            },
            _count: {
                bookingId: true,
            },
            _avg: {
                ratingByPassenger: true,
            },
            _sum: {
                finalFare: true,
            },
        }),
        prisma.booking.findMany({
            where: {
                driverId: driver.driverId,
            },
            orderBy: {
                createdAt: 'desc',
            },
            take: 5,
            select: {
                bookingId: true,
                displayId: true,
                bookingType: true,
                pickupAddress: true,
                dropAddress: true,
                finalFare: true,
                status: true,
                createdAt: true,
            },
        }),
        prisma.wallet.findUnique({
            where: {
                userId: driver.driverId,
            },
            select: {
                balance: true,
            },
        }),
    ]);

    const totalTrips = tripStats._count?.bookingId || 0;
    const avgRating = toRound2(tripStats._avg?.ratingByPassenger || 0);

    return {
        driverId: driver.driverId,
        displayId: driver.user?.displayId || driver.driverId,
        name: driver.user?.fullName || [driver.firstName, driver.lastName].filter(Boolean).join(' '),
        firstName: driver.firstName,
        lastName: driver.lastName,
        email: driver.user?.email || null,
        phone: formatCombinedPhoneDisplay(driver.user?.countryCode, driver.user?.phoneNo),
        profilePic: driver.user?.profileImage || driver.profilePic || null,
        city: driver.city?.name || null,
        status: driver.status,
        onboardingStatus: driver.onboardingStatus,
        isOnline: Boolean(driver.isOnline),
        isAvailable: Boolean(driver.isAvailable),
        isBlockedByAdmin: Boolean(driver.isBlockedByAdmin),
        blockReason: driver.blockReason || null,
        isMerchantOwned: Boolean(driver.isMerchantOwned),
        approvedAt: driver.approvedAt || null,
        approvedBy: driver.approvedBy || null,
        joinedAt: driver.createdAt,
        vehicle: formatDriverVehicle(driver.vehicle),
        walletBalance: toNumber(wallet?.balance),
        stats: {
            totalTrips,
            completedTrips: await prisma.booking.count({
                where: {
                    driverId: driver.driverId,
                    status: 'COMPLETED',
                },
            }),
            cancelledTrips: await prisma.booking.count({
                where: {
                    driverId: driver.driverId,
                    status: 'CANCELED',
                },
            }),
            avgRating,
            ratingLabel: `${avgRating.toFixed(1)} / 5`,
            earnings: toNumber(tripStats._sum?.finalFare),
            walletBalance: toNumber(wallet?.balance),
        },
        recentTrips: recentTrips.map((trip) => ({
            bookingId: trip.bookingId,
            displayId: trip.displayId || trip.bookingId,
            route: [trip.pickupAddress, trip.dropAddress].filter(Boolean).join(' -> ') || null,
            type: String(trip.bookingType || '').toLowerCase(),
            fare: toNumber(trip.finalFare),
            status: String(trip.status || '').toLowerCase(),
            createdAt: trip.createdAt,
        })),
    };
};

const getUniqueDriverReferralCode = async (name = '') => {
    let referralCode;
    let isUnique = false;

    while (!isUnique) {
        referralCode = generateDriverReferralCodeFormatter(name || 'DRIVER');
        const existingUser = await prisma.user.findUnique({
            where: { referralCode },
        });

        if (!existingUser) {
            isUnique = true;
        }
    }

    return referralCode;
};

const registerDriverSchema = z.object({
    firstName: z.string().min(1, 'First name is required'),
    lastName: z.string().min(1, 'Last name is required'),
    profilePic: z.string().min(1, 'Profile picture is required'),
    dateOfBirth: z.coerce.date({ invalid_type_error: 'Invalid date of birth' }),
    gender: z.enum(['MALE', 'FEMALE', 'OTHER']),
    phoneNo: z.union([z.string().min(1), z.literal('')]).optional(),
    countryCode: z.union([z.string().min(1), z.literal('')]).optional(),
    email: z.union([z.string().email(), z.literal('')]).optional(),
    password: z.union([z.string().min(6, 'Password must be at least 6 characters long'), z.literal('')]).optional(),
    merchantId: z.string().optional(),
    merchantCode: z.string().optional(),
    cityId: z.string().optional(),
    referredByCode: z.string().optional(),
    referralCode: z.string().optional(),
});

const updateDriverSchema = z.object({
    firstName: z.string().min(1).optional(),
    lastName: z.string().min(1).optional(),
    profilePic: z.string().min(1).optional(),
    dateOfBirth: z.coerce.date().optional(),
    gender: z.enum(['MALE', 'FEMALE', 'OTHER']).optional(),
    phoneNo: z.string().min(1).optional(),
    countryCode: z.string().min(1).optional(),
    email: z.union([z.string().email(), z.literal('')]).optional(),
    cityId: z.union([z.string(), z.literal('')]).optional(),
    status: z.enum(['ACTIVE', 'INACTIVE', 'SUSPENDED']).optional(),
    onboardingStatus: z.enum(['PERSONAL', 'VEHICLE', 'PENDING', 'COMPLETED', 'REJECTED']).optional(),
    isOnline: z.boolean().optional(),
    isAvailable: z.boolean().optional(),
});

export const registerDriverHelper = async (body, req = null) => {
    try {
        const validation = registerDriverSchema.safeParse(body);

        if (!validation.success) {
            return returnFormatter(false, allDriverRegistrationFieldsRequiredMessage, validation.error.issues);
        }

        const { email, phoneNo, countryCode, password } = validation.data;
        const authMode = await resolveMerchantAuthMode(validation.data, req);
        if (!authMode.status) return authMode;

        if (!authMode.data.merchantId) {
            return returnFormatter(false, merchantAuthMerchantNotFoundMessage, null);
        }

        let authenticatedUser = req?.user || null;
        if (!authenticatedUser && req?.headers?.authorization) {
            try {
                const authHeader = req.headers.authorization;
                const token = authHeader.startsWith('Bearer ') ? authHeader.split(' ')[1] : authHeader;
                if (token) {
                    const decoded = verifyAppToken(token);
                    if (decoded?.uid) {
                        authenticatedUser = await prisma.user.findUnique({
                            where: { uid: decoded.uid },
                            include: { driverProfile: true },
                        });
                    }
                }
            } catch (err) {
                // ignore invalid token
            }
        }

        const authUid = authenticatedUser?.uid || req?.user?.uid || null;
        let existingDriver = null;
        if (authUid) {
            existingDriver = await prisma.user.findUnique({
                where: { uid: authUid },
                include: { driverProfile: true },
            });
        }

        const rawCountryCode = normalizeDialCode(
            (countryCode && countryCode.trim()) || existingDriver?.countryCode || authenticatedUser?.countryCode,
            DEFAULT_COUNTRY_CODE
        );
        const rawPhone = (phoneNo && phoneNo.trim()) || existingDriver?.phoneNo || authenticatedUser?.phoneNo || null;
        let validatedPhone = null;
        let phoneCandidates = [];
        if (rawPhone) {
            const phoneValidation = normalizePhoneWithCountryCode(rawPhone, rawCountryCode, DEFAULT_COUNTRY_CODE);
            if (!phoneValidation.ok) {
                return returnFormatter(false, phoneValidation.message, null);
            }
            validatedPhone = phoneValidation.phoneNo;
            phoneCandidates = buildPhoneLookupCandidates(rawPhone, phoneValidation.countryCode, DEFAULT_COUNTRY_CODE);
        }

        const rawPassword = (password && password.trim()) || null;
        const hashedPassword = rawPassword ? await bcrypt.hash(rawPassword, 10) : null;

        const emailTrimmed = email && email.trim();
        const emailValidation = emailTrimmed
            ? validateRealEmailAddress(emailTrimmed)
            : { ok: true, value: null };

        if (emailTrimmed && !emailValidation.ok) {
            return returnFormatter(false, emailValidation.message || realEmailAddressInvalidMessage, null);
        }

        if (!existingDriver && (validatedPhone || emailValidation.value)) {
            existingDriver = await prisma.user.findFirst({
                where: {
                    OR: [
                        ...(phoneCandidates.length ? [{ phoneNo: { in: phoneCandidates } }] : []),
                        ...(emailValidation.value ? [{ email: emailValidation.value }] : []),
                    ],
                },
                include: {
                    driverProfile: true,
                },
            });
        }

        const normalizedExistingRole = String(existingDriver?.userRole || '').toUpperCase();
        const normalizedExistingOnboarding = String(existingDriver?.driverProfile?.onboardingStatus || '').toUpperCase();

        const isSameDriverInOnboarding = Boolean(
            existingDriver &&
            (
                (authUid && existingDriver.uid === authUid) ||
                (normalizedExistingRole === 'DRIVER' && normalizedExistingOnboarding === 'PERSONAL')
            )
        );

        if (
            existingDriver &&
            !isSameDriverInOnboarding &&
            (
                normalizedExistingRole !== 'DRIVER' ||
                existingDriver.driverProfile ||
                (existingDriver.merchantId && existingDriver.merchantId !== authMode.data.merchantId)
            )
        ) {
            return returnFormatter(false, driverAlreadyExistsMessage, null);
        }

        const driverDisplayId = existingDriver ? existingDriver.displayId : await generateUniqueDriverDisplayId(prisma);

        const userData = {
            ...createDriverUserFormatter({
                ...validation.data,
                phoneNo: validatedPhone,
                countryCode: rawCountryCode,
                hashedPassword,
            }),
            displayId: driverDisplayId,
            merchantId: authMode.data.merchantId,
            phoneNo: validatedPhone,
            countryCode: rawCountryCode,
            password: hashedPassword,
            provider: hashedPassword ? 'EMAIL' : (existingDriver?.provider || 'MOBILE'),
            ...(emailValidation.value ? { email: emailValidation.value } : {}),
            referralCode: await getUniqueDriverReferralCode(validation.data.firstName),
        };
        const createdDriverId = existingDriver?.uid || userData.uid;
        const referredByCode = validation.data.referredByCode || validation.data.referralCode || null;

        if (referredByCode) {
            const referralValidation = await validateReferralForUser({
                referralType: 'DRIVER',
                referralCode: referredByCode,
                refereeUserId: createdDriverId,
                merchantId: authMode.data.merchantId,
            });

            if (!referralValidation.status) {
                return referralValidation;
            }
        }

        const createdDriver = await prisma.$transaction(async (tx) => {
            const userUpdateData = {
                merchantId: authMode.data.merchantId,
                fullName: [validation.data.firstName, validation.data.lastName].filter(Boolean).join(' ').trim() || userData.fullName,
                profileImage: validation.data.profilePic || userData.profileImage,
                ...(validatedPhone ? { phoneNo: validatedPhone } : {}),
                ...(rawCountryCode ? { countryCode: rawCountryCode } : {}),
                ...(emailValidation.value ? { email: emailValidation.value } : {}),
                ...(hashedPassword ? { password: hashedPassword, provider: 'EMAIL' } : {}),
            };

            const user = existingDriver
                ? await tx.user.update({
                    where: { uid: existingDriver.uid },
                    data: {
                        ...userUpdateData,
                        referralCode: existingDriver.referralCode || userData.referralCode,
                    },
                })
                : await tx.user.create({
                    data: {
                        ...userData,
                        countryCode: rawCountryCode,
                        password: hashedPassword,
                        provider: hashedPassword ? 'EMAIL' : 'MOBILE',
                    },
                });

            if (existingDriver?.driverProfile) {
                await tx.driverProfile.update({
                    where: { driverId: createdDriverId },
                    data: {
                        firstName: validation.data.firstName,
                        lastName: validation.data.lastName,
                        profilePic: validation.data.profilePic,
                        dateOfBirth: new Date(validation.data.dateOfBirth),
                        gender: validation.data.gender,
                        cityId: validation.data.cityId || existingDriver.driverProfile.cityId || null,
                    },
                });
            } else {
                await tx.driverProfile.create({
                    data: createDriverProfileFormatter({
                        uid: createdDriverId,
                        ...validation.data,
                    }),
                });
            }

            if (referredByCode) {
                const referralResult = await createReferralFromCode({
                    referralType: 'DRIVER',
                    referralCode: referredByCode,
                    refereeUserId: createdDriverId,
                    merchantId: authMode.data.merchantId,
                }, tx);

                if (!referralResult.status) {
                    throw Object.assign(new Error(referralResult.message), {
                        referralResult,
                    });
                }
            }

            return tx.user.findUnique({
                where: { uid: createdDriverId },
                include: {
                    driverProfile: {
                        include: driverIncludeFormatter(),
                    },
                },
            });
        });

        // Token and session creation commented out as requested:
        // const metadata = buildSessionMetadata(req, validation.data);
        // const { session } = await issueAppSession(createdDriver, metadata);
        // const token = generateAppToken(createdDriver, 'EMAIL', session?.id || session);

        const onboarding = await getDriverOnboardingStateHelper(
            createdDriver.uid,
            authMode.data.merchantId
        );

        const { password: _pwd, ...sanitizedDriver } = createdDriver;

        return returnFormatter(true, driverRegisteredSuccessfullyMessage, {
            ...sanitizedDriver,
            driverProfile: {
                ...sanitizedDriver.driverProfile,
                onboarding,
            },
            onboarding,
        });
    } catch (error) {
        console.error('registerDriverHelper error :', error);
        return returnFormatter(false, failedToRegisterDriverMessage, error);
    }
};

export const getDriverByIdHelper = async (driverId) => {
    try {
        const validation = await validateDriverContext(driverId);

        if (!validation.status) {
            return validation;
        }

        const driver = await prisma.driverProfile.findUnique({
            where: { driverId },
            include: {
                user: {
                    select: {
                        displayId: true,
                        fullName: true,
                        email: true,
                        phoneNo: true,
                        countryCode: true,
                        profileImage: true,
                    },
                },
                city: {
                    select: {
                        id: true,
                        name: true,
                    },
                },
                vehicle: {
                    select: {
                        vehicleId: true,
                        vehiclePlateNo: true,
                        rcNo: true,
                        verified: true,

                        vehicleCategory: {
                            select: {
                                id: true,
                                name: true,
                                superType: true,
                            },
                        },
                    },
                },
            },
        });

        return returnFormatter(true, driverFetchedSuccessfullyMessage, await formatDriverProfileDetail(driver));
    } catch (error) {
        console.error('getDriverByIdHelper error :', error);
        return returnFormatter(false, failedToFetchDriverMessage, error);
    }
};

export const getDriverMeHelper = async (user) => {
    try {
        const userId = resolveDriverId(user);

        if (!userId) {
            return returnFormatter(false, driverAuthenticationRequiredMessage, null);
        }

        const validation = await validateDriverContext(userId);

        if (!validation.status) {
            return validation;
        }

        const driver = await prisma.driverProfile.findUnique({
            where: { driverId: userId },
            include: driverIncludeFormatter(),
        });

        if (!driver) {
            return returnFormatter(false, driverNotFoundMessage, null);
        }

        const merchantId = driver.user?.merchantId || user?.merchantId || null;
        const onboarding = await getDriverOnboardingStateHelper(userId, merchantId);

        const userRecord = driver.user || user;
        const isDeleted = Boolean(userRecord?.isDeleted);
        const deletedAt = userRecord?.deletedAt || null;
        const remainingRecoveryDays = daysLeftForDeletionFormatter(userRecord);

        return returnFormatter(true, driverMeFetchedSuccessfullyMessage, {
            ...driver,
            isMerchantOwned: Boolean(driver.isMerchantOwned),
            isDeleted,
            deletedAt,
            remainingRecoveryDays,
            user: driver.user ? {
                ...driver.user,
                isDeleted,
                deletedAt,
                remainingRecoveryDays,
            } : undefined,
            onboarding,
        });
    } catch (error) {
        console.error('getDriverMeHelper error :', error);
        return returnFormatter(false, failedToFetchDriverMessage, error);
    }
};

export const getDriverSummaryHelper = async (user) => {
    try {
        const userId = resolveDriverId(user);

        if (!userId) {
            return returnFormatter(false, driverAuthenticationRequiredMessage, null);
        }

        const validation = await validateDriverContext(userId);

        if (!validation.status) {
            return validation;
        }

        const [
            totalTrips,
            completedTrips,
            activeTrips,
            canceledTrips,
            pendingRequests,
            recentTrips,
        ] = await Promise.all([
            prisma.booking.count({
                where: { driverId: userId },
            }),
            prisma.booking.count({
                where: { driverId: userId, status: 'COMPLETED' },
            }),
            prisma.booking.count({
                where: {
                    driverId: userId,
                    status: {
                        in: ['ACCEPTED', 'ARRIVED', 'IN_PROGRESS'],
                    },
                },
            }),
            prisma.booking.count({
                where: { driverId: userId, status: 'CANCELED' },
            }),
            prisma.bookingRequest.count({
                where: {
                    driverId: userId,
                    status: {
                        in: ['SENT', 'PENDING'],
                    },
                },
            }),
            prisma.booking.findMany({
                where: { driverId: userId },
                orderBy: { createdAt: 'desc' },
                take: 5,
                select: {
                    bookingId: true,
                    displayId: true,
                    status: true,
                    bookingType: true,
                    fare: true,
                    pickupAddress: true,
                    dropAddress: true,
                    createdAt: true,
                    acceptedAt: true,
                    completedAt: true,
                    cancelledAt: true,
                },
            }),
        ]);

        return returnFormatter(true, driverSummaryFetchedSuccessfullyMessage, {
            driver: {
                ...validation.data,
                isMerchantOwned: Boolean(validation.data?.isMerchantOwned),
            },
            isMerchantOwned: Boolean(validation.data?.isMerchantOwned),
            stats: {
                totalTrips,
                completedTrips,
                activeTrips,
                canceledTrips,
                pendingRequests,
            },
            recentTrips,
        });
    } catch (error) {
        console.error('getDriverSummaryHelper error :', error);
        return returnFormatter(false, failedToFetchDriverSummaryMessage, error);
    }
};

export const getAllDriversHelper = async (query = {}) => {
    try {
        const { page, limit, search, skip } = parseListQuery(query);
        const where = search
            ? {
                OR: [
                    { driverId: { contains: search, mode: 'insensitive' } },
                    { firstName: { contains: search, mode: 'insensitive' } },
                    { lastName: { contains: search, mode: 'insensitive' } },
                    { user: { is: { displayId: { contains: search, mode: 'insensitive' } } } },
                    { user: { is: { fullName: { contains: search, mode: 'insensitive' } } } },
                    { user: { is: { email: { contains: search, mode: 'insensitive' } } } },
                    { user: { is: { phoneNo: { contains: search, mode: 'insensitive' } } } },
                    { city: { is: { name: { contains: search, mode: 'insensitive' } } } },
                ],
            }
            : {};

        const [total, drivers] = await Promise.all([
            prisma.driverProfile.count({ where }),
            prisma.driverProfile.findMany({
                where,
                include: driverIncludeFormatter(),
                skip,
                take: limit,
                orderBy: {
                    createdAt: 'desc',
                },
            }),
        ]);

        return returnFormatter(true, allDriversFetchedSuccessfullyMessage, {
            items: drivers,
            pagination: buildPagination({ page, limit, total }),
        });
    } catch (error) {
        console.error('getAllDriversHelper error :', error);
        return returnFormatter(false, failedToFetchDriversMessage, error);
    }
};

export const updateDriverHelper = async (driverId, body) => {
    try {
        const validation = updateDriverSchema.safeParse(body);

        if (!validation.success) {
            return returnFormatter(false, driverValidationFailedMessage, validation.error.issues);
        }

        const driverValidation = await validateDriverContext(driverId);

        if (!driverValidation.status) {
            return driverValidation;
        }

        const payload = { ...validation.data };

        if (payload.countryCode !== undefined) {
            payload.countryCode = normalizeDialCode(payload.countryCode, DEFAULT_COUNTRY_CODE);
        }

        let phoneCandidates = [];
        if (payload.phoneNo !== undefined) {
            const targetDialCode = payload.countryCode || driverValidation.data?.user?.countryCode || DEFAULT_COUNTRY_CODE;
            const phoneValidation = normalizePhoneWithCountryCode(payload.phoneNo, targetDialCode, DEFAULT_COUNTRY_CODE);
            if (!phoneValidation.ok) {
                return returnFormatter(false, phoneValidation.message, null);
            }
            payload.phoneNo = phoneValidation.phoneNo;
            if (payload.countryCode === undefined) {
                payload.countryCode = phoneValidation.countryCode;
            }
            phoneCandidates = buildPhoneLookupCandidates(payload.phoneNo, payload.countryCode, DEFAULT_COUNTRY_CODE);
        }

        const userUpdateData = updateDriverUserFormatter(payload);
        const profileUpdateData = updateDriverProfileFormatter(payload);

        if (Object.keys(userUpdateData).length === 0 && Object.keys(profileUpdateData).length === 0) {
            return returnFormatter(false, noDriverUpdateDataMessage, null);
        }

        if (payload.phoneNo || payload.email) {
            const existingDriver = await prisma.user.findFirst({
                where: {
                    uid: { not: driverId },
                    OR: [
                        ...(phoneCandidates.length ? [{ phoneNo: { in: phoneCandidates } }] : []),
                        ...(payload.email ? [{ email: payload.email }] : []),
                    ],
                },
            });

            if (existingDriver) {
                return returnFormatter(false, driverAlreadyExistsMessage, null);
            }
        }

        const updatedDriver = await prisma.$transaction(async (tx) => {
            if (Object.keys(userUpdateData).length > 0) {
                await tx.user.update({
                    where: { uid: driverId },
                    data: userUpdateData,
                });
            }

            if (Object.keys(profileUpdateData).length > 0) {
                await tx.driverProfile.update({
                    where: { driverId },
                    data: profileUpdateData,
                });
            }

            return tx.driverProfile.findUnique({
                where: { driverId },
                include: driverIncludeFormatter(),
            });
        });

        const userRecord = updatedDriver.user;
        const isDeleted = Boolean(userRecord?.isDeleted);
        const deletedAt = userRecord?.deletedAt || null;
        const remainingRecoveryDays = daysLeftForDeletionFormatter(userRecord);

        return returnFormatter(true, driverUpdatedSuccessfullyMessage, {
            ...updatedDriver,
            isMerchantOwned: Boolean(updatedDriver.isMerchantOwned),
            isDeleted,
            deletedAt,
            remainingRecoveryDays,
            user: updatedDriver.user ? {
                ...updatedDriver.user,
                isDeleted,
                deletedAt,
                remainingRecoveryDays,
            } : undefined,
        });
    } catch (error) {
        console.error('updateDriverHelper error :', error);
        return returnFormatter(false, failedToUpdateDriverMessage, error);
    }
};

export const softDeleteDriverHelper = async (driverId) => {
    try {
        const validation = await validateDriverContext(driverId);

        if (!validation.status) {
            return validation;
        }

        await prisma.$transaction(async (tx) => {
            await tx.user.update({
                where: { uid: driverId },
                data: softDeleteDriverUserFormatter(),
            });

            await tx.driverProfile.update({
                where: { driverId },
                data: softDeleteDriverProfileFormatter(),
            });
        });

        return returnFormatter(true, driverMarkedForDeletionSuccessMessage, null);
    } catch (error) {
        console.error('softDeleteDriverHelper error :', error);
        return returnFormatter(false, failedToMarkDriverForDeletionMessage, error);
    }
};

export const recoverDriverHelper = async (driverId) => {
    try {
        const validation = await validateDriverContext(driverId);

        if (!validation.status) {
            return validation;
        }

        const driver = await prisma.driverProfile.findUnique({
            where: { driverId },
            include: { user: true },
        });

        if (!driver?.user?.deletedAt && !driver?.user?.isDeleted) {
            return returnFormatter(false, driverAccountNotMarkedForDeletionMessage, null);
        }

        await prisma.$transaction(async (tx) => {
            await tx.user.update({
                where: { uid: driverId },
                data: recoverDriverUserFormatter(),
            });

            await tx.driverProfile.update({
                where: { driverId },
                data: recoverDriverProfileFormatter(driver),
            });
        });

        return returnFormatter(true, driverAccountRecoveredSuccessMessage, null);
    } catch (error) {
        console.error('recoverDriverHelper error :', error);
        return returnFormatter(false, failedToRecoverDriverAccountMessage, error);
    }
};
