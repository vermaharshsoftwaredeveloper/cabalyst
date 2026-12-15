

import { z } from 'zod';
import prisma from '../../../config/db.js';
import { sendPushNotification } from '../../../services/pushNotification.service.js';
import { returnFormatter } from '../../../formatters/common.formatter.js';
import { isPlatformFeatureEnabled } from '../../common/platformFeature.helper.js';
import { getRewardTransactionHistory } from '../../common/reward/reward.helper.js';
import {
    tenDigitPhoneInvalidMessage,
    validateTenDigitPhoneNo,
} from '../../common/contactValidation.helper.js';
import {
    createPaymentMethodSetupSession,
    deleteSavedPaymentMethodFromGateway,
    resolveSavedPaymentMethodDetails,
} from '../../../services/payment/payment.service.js';

import {
    meIncludeClauseFormatter,
    docsVerificationFormatter,
    daysLeftForDeletionFormatter,
    mergedEmployeePermissionsFormatter,
    onboardingStatusFormatter,
    meResponseFormatter,
    requestAccountDeletionUserFormatter,
    requestAccountDeletionDriverFormatter,
    requestAccountDeletionPassengerFormatter,
    recoverAccountUserFormatter,
    recoverDriverStatusFormatter,
    recoverPassengerStatusFormatter,
    createFavoriteLocationFormatter,
    updateFavoriteLocationFormatter,
    createSavedLocationFormatter,
    updateSavedLocationFormatter,
    notificationHistoryWhereFormatter,
    unreadNotificationCountFormatter,
    markNotificationsAsReadFormatter,
    markSingleNotificationAsReadFormatter,
    allowedNotificationRoleFormatter,
    sendBookingNotificationTargetFormatter,
    paymentMethodListFormatter,
    createPaymentMethodFormatter,
    paymentMethodOwnershipFormatter,
    emergencyContactListFormatter,
    createEmergencyContactFormatter,
    emergencyContactResponseFormatter,
    userSettingsSelectFormatter,
} from '../../../formatters/user/userProfile/profile.formatter.js';
import { normalizeRBACRole } from '../../../constants/rbac.constant.js';
import { buildMerchantAccessSnapshot } from '../../merchant/access/merchantAccess.helper.js';

import {
    unauthorizedUserDataNotFoundMessage,
    userProfileNotFoundMessage,
    tokenValidUserDataMessage,
    failedToFetchUserDataMessage,
    fcmTokenRequiredMessage,
    userAuthenticationInvalidMessage,
    fcmTokenUpdatedSuccessfullyMessage,
    validationFailedMessage,
    fcmTokenConflictMessage,
    failedToUpdateFcmTokenMessage,
    accountAlreadyMarkedForDeletionMessage,
    accountMarkedForDeletionSuccessMessage,
    failedToProcessAccountDeletionMessage,
    accountAlreadyActiveMessage,
    accountRecoveredSuccessfullyMessage,
    failedToProcessAccountRecoveryMessage,
    allLocationFieldsRequiredMessage,
    internalServerErrorMessage,
    locationNotFoundOrNoPermissionEditMessage,
    locationNotFoundOrNoPermissionDeleteMessage,
    locationDeletedSuccessfullyMessage,
    favoriteLocationFieldsRequiredMessage,
    favoriteLocationAddedMessage,
    favoriteLocationsFetchedMessage,
    favoriteLocationNotFoundMessage,
    favoriteLocationDeletedMessage,
    savedLocationFieldsRequiredMessage,
    savedLocationNameAlreadyExistsMessage,
    savedLocationCreatedMessage,
    savedLocationsFetchedMessage,
    savedLocationNotFoundOrNoPermissionMessage,
    savedLocationUpdatedMessage,
    savedLocationDeletedMessage,
    notificationHistoryNotAvailableMessage,
    notificationHistoryFetchedSuccessfullyMessage,
    failedToFetchNotificationHistoryMessage,
    failedToFetchUnreadCountMessage,
    cannotMarkNotificationsReadForRoleMessage,
    allNotificationsMarkedAsReadMessage,
    failedToMarkNotificationsAsReadMessage,
    invalidNotificationIdMessage,
    notificationMarkedAsReadMessage,
    notificationNotFoundOrNoPermissionMessage,
    failedToMarkNotificationAsReadMessage,
    bookingIdAndMessageRequiredMessage,
    bookingNotFoundMessage,
    driverInAppChatDisabledMessage,
    unauthorizedToSendBookingMessageMessage,
    driverNotFoundForBookingMessage,
    passengerNotFoundForBookingMessage,
    userRoleCannotSendNotificationMessage,
    notificationSentSuccessfullyMessage,
    walletNotFoundForUserMessage,
    failedToFetchWalletMessage,
    failedToFetchWalletHistoryMessage,
    paymentMethodAddedSuccessfullyMessage,
    paymentMethodsFetchedSuccessfullyMessage,
    paymentMethodDeletedSuccessfullyMessage,
    paymentMethodDefaultUpdatedSuccessfullyMessage,
    paymentMethodNotFoundMessage,
    paymentMethodValidationFailedMessage,
    failedToManagePaymentMethodMessage,
    paymentMethodDisabledMessage,
    emergencyContactAddedSuccessfullyMessage,
    emergencyContactAlreadyExistsMessage,
    emergencyContactUpdatedSuccessfullyMessage,
    emergencyContactsFetchedSuccessfullyMessage,
    emergencyContactDeletedSuccessfullyMessage,
    emergencyContactNotFoundMessage,
    emergencyContactMaxLimitReachedMessage,
    emergencyContactValidationFailedMessage,
    failedToManageEmergencyContactMessage,
    userSettingsFetchedSuccessfullyMessage,
    userSettingsUpdatedSuccessfullyMessage,
    failedToManageUserSettingsMessage,
} from '../../../constants/userMessage.constant.js';

const fcmTokenSchema = z.object({
    fcmToken: z.string().min(1, fcmTokenRequiredMessage),
});

const notificationIdSchema = z.string().uuid('Invalid notification ID.');
const paymentMethodIdSchema = z.string().uuid('Invalid payment method ID.');
const emergencyContactIdSchema = z.string().uuid('Invalid emergency contact ID.');

const paymentMethodSchema = z.object({
    merchantId: z.string().trim().optional(),
    gatewayCode: z.string().trim().optional(),
    gatewayCustomerId: z.string().trim().optional(),
    gatewayTokenId: z.string().trim().optional(),
    type: z.enum(['CARD', 'UPI', 'CASH']),
    holderName: z.string().trim().min(1).optional(),
    cardBrand: z.string().trim().min(1).optional(),
    cardLast4: z
        .string()
        .trim()
        .regex(/^\d{4}$/, 'cardLast4 must be exactly 4 digits.')
        .optional(),
    expiryMonth: z.number().int().min(1).max(12).optional(),
    expiryYear: z.number().int().min(2020).max(2099).optional(),
    upiId: z.string().trim().min(3).optional(),
    nickname: z.string().trim().optional(),
    metadata: z.record(z.any()).optional(),
    isDefault: z.boolean().optional().default(false),
}).superRefine((data, ctx) => {
    if (data.type === 'CARD' && !data.cardLast4) {
        ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['cardLast4'],
            message: 'cardLast4 is required for card payment methods.',
        });
    }

    if (data.type === 'UPI' && !data.upiId) {
        ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['upiId'],
            message: 'upiId is required for UPI payment methods.',
        });
    }
});

const syncPaymentMethodSchema = z.object({
    merchantId: z.string().trim().optional(),
    gatewayCode: z.string().trim().min(1, 'gatewayCode is required.'),
    gatewayCustomerId: z.string().trim().min(1, 'gatewayCustomerId is required.'),
    gatewayTokenId: z.string().trim().optional(),
    orderId: z.string().trim().optional(),
    gatewayOrderId: z.string().trim().optional(),
    type: z.enum(['CARD', 'UPI']).optional(),
    holderName: z.string().trim().optional(),
    cardBrand: z.string().trim().optional(),
    cardLast4: z.string().trim().regex(/^\d{4}$/, 'cardLast4 must be exactly 4 digits.').optional(),
    expiryMonth: z.number().int().min(1).max(12).optional(),
    expiryYear: z.number().int().min(2020).max(2099).optional(),
    upiId: z.string().trim().optional(),
    nickname: z.string().trim().optional(),
    isDefault: z.boolean().optional().default(false),
    metadata: z.record(z.any()).optional(),
}).refine(data => Boolean(data.gatewayTokenId || data.orderId || data.gatewayOrderId), {
    message: 'Either gatewayTokenId or orderId is required.',
    path: ['gatewayTokenId'],
});

export const MAX_EMERGENCY_CONTACTS = 10;

const emergencyContactSchema = z.object({
    name: z.string().trim().min(1, 'Name is required'),
    phoneNo: z
        .string()
        .trim()
        .min(1, 'Phone number is required')
        .max(15, 'Phone number must not exceed 15 characters.')
        .refine((value) => validateTenDigitPhoneNo(value).ok, tenDigitPhoneInvalidMessage),
    countryCode: z.string().trim().min(1).optional(),
    relationship: z.string().trim().min(1).optional(),
    email: z.union([z.string().trim().email('Invalid email address'), z.literal(''), z.null()]).optional(),
    isPrimary: z.boolean().optional(),
});

const updateEmergencyContactSchema = z
    .object({
        name: z.string().trim().min(1).optional(),
        phoneNo: z
            .string()
            .trim()
            .min(1)
            .max(15, 'Phone number must not exceed 15 characters.')
            .refine((value) => validateTenDigitPhoneNo(value).ok, tenDigitPhoneInvalidMessage)
            .optional(),
        countryCode: z.union([z.string().trim().min(1), z.null()]).optional(),
        relationship: z.union([z.string().trim().min(1), z.null()]).optional(),
        email: z.union([z.string().trim().email('Invalid email address'), z.literal(''), z.null()]).optional(),
        isPrimary: z.boolean().optional(),
    })
    .refine((value) => Object.keys(value).length > 0, {
        message: 'At least one field is required.',
    });

const normalizeEmergencyContactPhoneNo = (phoneNo) =>
    validateTenDigitPhoneNo(phoneNo).value || '';

const normalizeEmergencyContactCountryCode = (countryCode) => {
    if (typeof countryCode !== 'string') {
        return null;
    }

    const normalized = countryCode.trim();
    if (!normalized) {
        return null;
    }

    return normalized.startsWith('+') ? normalized : `+${normalized}`;
};

const userSettingsSchema = z.object({
    pushNotifications: z.boolean().optional(),
    rideStatusAlerts: z.boolean().optional(),
    promotionalNotifications: z.boolean().optional(),
    darkMode: z.boolean().optional(),
    language: z.enum(['ENGLISH', 'HINDI']).optional(),
    isAccountActive: z.boolean().optional(),
});

export const meHelper = async (user, authType) => {
    try {
        if (!user) {
            return returnFormatter(false, unauthorizedUserDataNotFoundMessage, null);
        }

        const { uid: userId, userRole } = user;

        const profileData = await prisma.user.findUnique({
            where: { uid: userId },
            include: meIncludeClauseFormatter(userRole),
        });

        if (!profileData) {
            return returnFormatter(false, userProfileNotFoundMessage, null);
        }

        let docsVerification = null;
        if (userRole === 'DRIVER') {
            const docs = await prisma.driverDocs.findUnique({
                where: { driverDocId: userId },
                select: { verified: true },
            });
            docsVerification = docsVerificationFormatter(docs);
        }

        let onboardingStatus = onboardingStatusFormatter(profileData, userRole);

        if (['ADMIN', 'STAFF', 'SUPER_ADMIN'].includes(normalizeRBACRole(userRole)) && profileData.employeeProfile) {
            profileData.employeeProfile.permissions = mergedEmployeePermissionsFormatter(
                profileData.employeeProfile.permissions,
            );
        }

        const responseData = meResponseFormatter({
            profileData,
            onboardingStatus,
            docsVerification,
            authType,
            daysLeftForDeletion: daysLeftForDeletionFormatter(profileData),
        });

        return returnFormatter(true, tokenValidUserDataMessage, responseData);
    } catch (error) {
        console.error('meHelper error :', error);
        return returnFormatter(false, failedToFetchUserDataMessage, error);
    }
};

export const updateFcmTokenHelper = async (user, body) => {
    try {
        const { fcmToken } = fcmTokenSchema.parse(body);
        const { uid: userId, userRole } = user;

        if (!userId || !userRole) {
            return returnFormatter(false, userAuthenticationInvalidMessage, null);
        }

        await prisma.$transaction(async (tx) => {
            // Nullify this token on other accounts to avoid cross-user token leaks
            await tx.user.updateMany({
                where: {
                    deviceToken: fcmToken,
                    NOT: { uid: userId },
                },
                data: { deviceToken: null },
            });

            await tx.driverProfile.updateMany({
                where: {
                    fcmToken,
                    NOT: { driverId: userId },
                },
                data: { fcmToken: null },
            });

            await tx.passengerProfile.updateMany({
                where: {
                    fcmToken,
                    NOT: { passengerId: userId },
                },
                data: { fcmToken: null },
            });

            await tx.userSession.updateMany({
                where: {
                    fcmToken,
                    NOT: { userId },
                },
                data: { fcmToken: null },
            });

            // Always update User.deviceToken regardless of role (PASSENGER, DRIVER, MERCHANT_*, ADMIN_*)
            await tx.user.update({
                where: { uid: userId },
                data: { deviceToken: fcmToken },
            });

            // Update role-specific profile tables
            if (userRole === 'DRIVER') {
                await tx.driverProfile.updateMany({
                    where: { driverId: userId },
                    data: { fcmToken },
                });
            } else if (userRole === 'PASSENGER') {
                await tx.passengerProfile.updateMany({
                    where: { passengerId: userId },
                    data: { fcmToken },
                });
            }

            // Sync with active session(s)
            await tx.userSession.updateMany({
                where: {
                    userId,
                    status: 'ACTIVE',
                },
                data: { fcmToken },
            });
        });

        return returnFormatter(true, fcmTokenUpdatedSuccessfullyMessage, null);
    } catch (error) {
        if (error instanceof z.ZodError) {
            return returnFormatter(false, validationFailedMessage, error.issues);
        }

        if (error.code === 'P2002') {
            return returnFormatter(false, fcmTokenConflictMessage, null);
        }

        console.error('updateFcmTokenHelper error :', error);
        return returnFormatter(false, failedToUpdateFcmTokenMessage, error);
    }
};

export const requestAccountDeletionHelper = async (user) => {
    try {
        const { uid: userId, userRole } = user;

        const userRecord = await prisma.user.findUnique({
            where: { uid: userId },
            select: { isDeleted: true, deletedAt: true },
        });

        if (userRecord?.isDeleted) {
            return returnFormatter(false, accountAlreadyMarkedForDeletionMessage, null);
        }

        const deletionDate = new Date();

        await prisma.$transaction(async (tx) => {
            await tx.user.update({
                where: { uid: userId },
                data: {
                    isDeleted: true,
                    deletedAt: deletionDate,
                },
            });

            if (userRole === 'DRIVER') {
                await tx.driverProfile.update({
                    where: { driverId: userId },
                    data: requestAccountDeletionDriverFormatter(),
                });
            } else if (userRole === 'PASSENGER') {
                await tx.passengerProfile.update({
                    where: { passengerId: userId },
                    data: requestAccountDeletionPassengerFormatter(),
                });
            }
        });

        return returnFormatter(true, accountMarkedForDeletionSuccessMessage, {
            isDeleted: true,
            deletedAt: deletionDate,
            daysLeftForDeletion: 30,
        });
    } catch (error) {
        console.error('requestAccountDeletionHelper error :', error);
        return returnFormatter(false, failedToProcessAccountDeletionMessage, error);
    }
};

export const recoverAccountHelper = async (user) => {
    try {
        const { uid: userId, userRole } = user;

        const userRecord = await prisma.user.findUnique({
            where: { uid: userId },
            select: { isDeleted: true, deletedAt: true },
        });

        if (!userRecord?.isDeleted) {
            return returnFormatter(false, accountAlreadyActiveMessage, null);
        }

        const daysRemaining = daysLeftForDeletionFormatter(userRecord);

        if (daysRemaining === 0) {
            return returnFormatter(
                false,
                'Your account deletion grace period of 30 days has expired. Account cannot be recovered.',
                null,
            );
        }

        await prisma.$transaction(async (tx) => {
            await tx.user.update({
                where: { uid: userId },
                data: recoverAccountUserFormatter(),
            });

            if (userRole === 'DRIVER') {
                const driver = await tx.driverProfile.findUnique({
                    where: { driverId: userId },
                    select: { onboardingStatus: true },
                });

                await tx.driverProfile.update({
                    where: { driverId: userId },
                    data: recoverDriverStatusFormatter(driver),
                });
            } else if (userRole === 'PASSENGER') {
                await tx.passengerProfile.update({
                    where: { passengerId: userId },
                    data: recoverPassengerStatusFormatter(),
                });
            }
        });

        return returnFormatter(true, accountRecoveredSuccessfullyMessage, {
            isDeleted: false,
            status: 'ACTIVE',
        });
    } catch (error) {
        console.error('recoverAccountHelper error :', error);
        return returnFormatter(false, failedToProcessAccountRecoveryMessage, error);
    }
};

export const createFavoriteLocationHelper = async (user, body) => {
    try {
        const { uid: userId } = user;
        const { address, latitude, longitude } = body;

        if (!address || latitude === undefined || longitude === undefined || latitude === null || longitude === null) {
            return returnFormatter(false, favoriteLocationFieldsRequiredMessage, null);
        }

        const newLocation = await prisma.favoriteLocation.create({
            data: createFavoriteLocationFormatter({
                uid: userId,
                address,
                latitude: Number(latitude),
                longitude: Number(longitude),
            }),
        });

        return returnFormatter(true, favoriteLocationAddedMessage, newLocation);
    } catch (error) {
        console.error('createFavoriteLocationHelper error :', error);
        return returnFormatter(false, internalServerErrorMessage, error);
    }
};

export const getFavoriteLocationsHelper = async (user) => {
    try {
        const { uid: userId } = user;

        const locations = await prisma.favoriteLocation.findMany({
            where: { userId: userId },
            orderBy: { createdAt: 'desc' },
        });

        return returnFormatter(true, favoriteLocationsFetchedMessage, locations);
    } catch (error) {
        console.error('getFavoriteLocationsHelper error :', error);
        return returnFormatter(false, internalServerErrorMessage, error);
    }
};

export const updateFavoriteLocationHelper = async (user, locationId, body) => {
    try {
        const { uid: userId } = user;
        const { address, latitude, longitude } = body;

        const location = await prisma.favoriteLocation.findFirst({
            where: { id: locationId, userId: userId },
        });

        if (!location) {
            return returnFormatter(false, favoriteLocationNotFoundMessage, null);
        }

        const updatedLocation = await prisma.favoriteLocation.update({
            where: { id: locationId },
            data: {
                ...(address !== undefined && { address }),
                ...(latitude !== undefined && { latitude: Number(latitude) }),
                ...(longitude !== undefined && { longitude: Number(longitude) }),
            },
        });

        return returnFormatter(true, null, updatedLocation);
    } catch (error) {
        console.error('updateFavoriteLocationHelper error :', error);
        return returnFormatter(false, internalServerErrorMessage, error);
    }
};

export const deleteFavoriteLocationHelper = async (user, locationId) => {
    try {
        const { uid: userId } = user;

        const location = await prisma.favoriteLocation.findFirst({
            where: { id: locationId, userId: userId },
        });

        if (!location) {
            return returnFormatter(false, favoriteLocationNotFoundMessage, null);
        }

        await prisma.favoriteLocation.delete({
            where: { id: locationId },
        });

        return returnFormatter(true, favoriteLocationDeletedMessage, null);
    } catch (error) {
        console.error('deleteFavoriteLocationHelper error :', error);
        return returnFormatter(false, internalServerErrorMessage, error);
    }
};

// ======================== SAVED LOCATIONS HELPERS ========================

export const createSavedLocationHelper = async (user, body) => {
    try {
        const { uid: userId } = user;
        const { name, address, latitude, longitude, mobileNumber } = body;

        if (!name || !address || latitude === undefined || longitude === undefined || latitude === null || longitude === null) {
            return returnFormatter(false, savedLocationFieldsRequiredMessage, null);
        }

        const trimmedName = String(name).trim();

        // Case-sensitive duplicate check for this user
        const duplicate = await prisma.savedLocation.findFirst({
            where: {
                userId,
                name: trimmedName,
            },
        });

        if (duplicate) {
            return returnFormatter(false, savedLocationNameAlreadyExistsMessage, null);
        }

        const newSavedLocation = await prisma.savedLocation.create({
            data: createSavedLocationFormatter({
                uid: userId,
                name: trimmedName,
                address: String(address).trim(),
                latitude: Number(latitude),
                longitude: Number(longitude),
                mobileNumber: mobileNumber ? String(mobileNumber).trim() : null,
            }),
        });

        return returnFormatter(true, savedLocationCreatedMessage, newSavedLocation);
    } catch (error) {
        if (error.code === 'P2002') {
            return returnFormatter(false, savedLocationNameAlreadyExistsMessage, null);
        }
        console.error('createSavedLocationHelper error :', error);
        return returnFormatter(false, internalServerErrorMessage, error);
    }
};

export const getSavedLocationsHelper = async (user) => {
    try {
        const { uid: userId } = user;

        const savedLocations = await prisma.savedLocation.findMany({
            where: { userId: userId },
            orderBy: { createdAt: 'desc' },
        });

        return returnFormatter(true, savedLocationsFetchedMessage, savedLocations);
    } catch (error) {
        console.error('getSavedLocationsHelper error :', error);
        return returnFormatter(false, internalServerErrorMessage, error);
    }
};

export const updateSavedLocationHelper = async (user, savedLocationId, body) => {
    try {
        const { uid: userId } = user;
        const { name, address, latitude, longitude, mobileNumber } = body;

        const existingLocation = await prisma.savedLocation.findFirst({
            where: { id: savedLocationId, userId: userId },
        });

        if (!existingLocation) {
            return returnFormatter(false, savedLocationNotFoundOrNoPermissionMessage, null);
        }

        const trimmedName = name !== undefined ? String(name).trim() : undefined;

        // If name is being changed, check for case-sensitive duplicate on other records of this user
        if (trimmedName && trimmedName !== existingLocation.name) {
            const duplicate = await prisma.savedLocation.findFirst({
                where: {
                    userId,
                    name: trimmedName,
                    NOT: { id: savedLocationId },
                },
            });

            if (duplicate) {
                return returnFormatter(false, savedLocationNameAlreadyExistsMessage, null);
            }
        }

        const updatedSavedLocation = await prisma.savedLocation.update({
            where: { id: savedLocationId },
            data: updateSavedLocationFormatter({
                name: trimmedName,
                address: address !== undefined ? String(address).trim() : undefined,
                latitude: latitude !== undefined ? Number(latitude) : undefined,
                longitude: longitude !== undefined ? Number(longitude) : undefined,
                mobileNumber: mobileNumber !== undefined ? (mobileNumber ? String(mobileNumber).trim() : null) : undefined,
            }),
        });

        return returnFormatter(true, savedLocationUpdatedMessage, updatedSavedLocation);
    } catch (error) {
        if (error.code === 'P2002') {
            return returnFormatter(false, savedLocationNameAlreadyExistsMessage, null);
        }
        console.error('updateSavedLocationHelper error :', error);
        return returnFormatter(false, internalServerErrorMessage, error);
    }
};

export const deleteSavedLocationHelper = async (user, savedLocationId) => {
    try {
        const { uid: userId } = user;

        const existingLocation = await prisma.savedLocation.findFirst({
            where: { id: savedLocationId, userId: userId },
        });

        if (!existingLocation) {
            return returnFormatter(false, savedLocationNotFoundOrNoPermissionMessage, null);
        }

        await prisma.savedLocation.delete({
            where: { id: savedLocationId },
        });

        return returnFormatter(true, savedLocationDeletedMessage, null);
    } catch (error) {
        console.error('deleteSavedLocationHelper error :', error);
        return returnFormatter(false, internalServerErrorMessage, error);
    }
};

export const getNotificationHistoryHelper = async (user) => {
    try {
        const { uid: userId, userRole } = user;

        if (!allowedNotificationRoleFormatter(userRole)) {
            return returnFormatter(false, notificationHistoryNotAvailableMessage, null);
        }

        const notifications = await prisma.notificationHistory.findMany(
            notificationHistoryWhereFormatter({ uid: userId, userRole }),
        );

        return returnFormatter(true, notificationHistoryFetchedSuccessfullyMessage, notifications);
    } catch (error) {
        console.error('getNotificationHistoryHelper error :', error);
        return returnFormatter(false, failedToFetchNotificationHistoryMessage, error);
    }
};

export const getUnreadCountHelper = async (user) => {
    try {
        const { uid: userId, userRole } = user;

        if (!allowedNotificationRoleFormatter(userRole)) {
            return returnFormatter(true, null, { count: 0 });
        }

        const count = await prisma.notificationHistory.count(
            unreadNotificationCountFormatter({ uid: userId, userRole }),
        );

        return returnFormatter(true, null, { count });
    } catch (error) {
        console.error('getUnreadCountHelper error :', error);
        return returnFormatter(false, failedToFetchUnreadCountMessage, error);
    }
};

export const markNotificationsAsReadHelper = async (user) => {
    try {
        const { uid: userId, userRole } = user;

        if (!allowedNotificationRoleFormatter(userRole)) {
            return returnFormatter(false, cannotMarkNotificationsReadForRoleMessage, null);
        }

        await prisma.notificationHistory.updateMany(
            markNotificationsAsReadFormatter({ uid: userId, userRole }),
        );

        return returnFormatter(true, allNotificationsMarkedAsReadMessage, null);
    } catch (error) {
        console.error('markNotificationsAsReadHelper error :', error);
        return returnFormatter(false, failedToMarkNotificationsAsReadMessage, error);
    }
};

export const markNotificationAsReadHelper = async (user, notificationId) => {
    try {
        const validation = notificationIdSchema.safeParse(notificationId);

        if (!validation.success) {
            return returnFormatter(false, invalidNotificationIdMessage, validation.error.issues);
        }

        const { uid: userId, userRole } = user;

        if (!allowedNotificationRoleFormatter(userRole)) {
            return returnFormatter(false, cannotMarkNotificationsReadForRoleMessage, null);
        }

        const result = await prisma.notificationHistory.updateMany(
            markSingleNotificationAsReadFormatter({ notificationId, uid: userId, userRole }),
        );

        if (result.count === 0) {
            return returnFormatter(false, notificationNotFoundOrNoPermissionMessage, null);
        }

        return returnFormatter(true, notificationMarkedAsReadMessage, null);
    } catch (error) {
        console.error('markNotificationAsReadHelper error :', error);
        return returnFormatter(false, failedToMarkNotificationAsReadMessage, error);
    }
};

export const sendBookingNotificationHelper = async (user, body) => {
    try {
        const { uid: senderId, userRole: senderRole } = user;
        const { bookingId, message } = body;

        if (!bookingId || !message) {
            return returnFormatter(false, bookingIdAndMessageRequiredMessage, null);
        }

        const chatEnabled = await isPlatformFeatureEnabled('driver.in_app_chat', true);
        if (!chatEnabled) {
            return returnFormatter(false, driverInAppChatDisabledMessage, null);
        }

        const booking = await prisma.booking.findUnique({
            where: { bookingId: bookingId },
            include: {
                passenger: { select: { passengerId: true } },
                driver: { select: { driverId: true } },
            },
        });

        if (!booking) {
            return returnFormatter(false, bookingNotFoundMessage, null);
        }

        const targetData = sendBookingNotificationTargetFormatter({
            booking,
            senderId,
            senderRole,
        });

        if (targetData.error === 'UNAUTHORIZED') {
            return returnFormatter(false, unauthorizedToSendBookingMessageMessage, null);
        }

        if (targetData.error === 'DRIVER_NOT_FOUND') {
            return returnFormatter(false, driverNotFoundForBookingMessage, null);
        }

        if (targetData.error === 'PASSENGER_NOT_FOUND') {
            return returnFormatter(false, passengerNotFoundForBookingMessage, null);
        }

        if (targetData.error === 'INVALID_ROLE') {
            return returnFormatter(false, userRoleCannotSendNotificationMessage, null);
        }

        await sendPushNotification(
            targetData.targetId,
            targetData.targetRole,
            targetData.title,
            message,
            {
                bookingId,
                screen: targetData.screen,
            },
        );

        return returnFormatter(true, notificationSentSuccessfullyMessage, null);
    } catch (error) {
        console.error('sendBookingNotificationHelper error :', error);
        return returnFormatter(false, internalServerErrorMessage, error);
    }
};

export const getWalletHelper = async (user) => {
    try {
        const userId = user.uid;

        const wallet = await prisma.wallet.findUnique({
            where: { userId },
        });

        if (!wallet) {
            return returnFormatter(false, walletNotFoundForUserMessage, null);
        }

        return returnFormatter(true, null, wallet);
    } catch (error) {
        console.error('getWalletHelper error :', error);
        return returnFormatter(false, failedToFetchWalletMessage, error);
    }
};

export const getWalletHistoryHelper = async (user, query = {}) => {
    try {
        if (!user || !user.uid) {
            return returnFormatter(false, 'Unauthorized user.', null);
        }

        const userId = user.uid;

        const wallet = await prisma.wallet.findUnique({
            where: { userId },
            select: { id: true },
        });

        if (!wallet) {
            return returnFormatter(true, null, {
                transactions: [],
                pagination: {
                    page: 1,
                    limit: 10,
                    total: 0,
                    totalPages: 1,
                },
            });
        }

        const page = Number(query.page) > 0 ? Number(query.page) : 1;
        const limit = Number(query.limit) > 0 ? Math.min(Number(query.limit), 50) : 10;
        const skip = (page - 1) * limit;

        const type = query.type ? String(query.type).trim().toUpperCase() : undefined;
        const status = query.status ? String(query.status).trim().toUpperCase() : undefined;
        const referenceType = (query.referenceType || query.category)
            ? String(query.referenceType || query.category).trim().toUpperCase()
            : undefined;

        let fromDate = undefined;
        let toDate = undefined;
        if (query.fromDate) {
            const parsed = new Date(query.fromDate);
            if (!Number.isNaN(parsed.getTime())) {
                fromDate = parsed;
            }
        }
        if (query.toDate) {
            const parsed = new Date(query.toDate);
            if (!Number.isNaN(parsed.getTime())) {
                const toDateEnd = new Date(parsed);
                toDateEnd.setHours(23, 59, 59, 999);
                toDate = toDateEnd;
            }
        }

        const minAmount = Number(query.minAmount) > 0 ? Number(query.minAmount) : undefined;
        const maxAmount = Number(query.maxAmount) > 0 ? Number(query.maxAmount) : undefined;
        const search = query.search ? String(query.search).trim() : undefined;

        const where = {
            walletId: wallet.id,
            ...(type && ['CREDIT', 'DEBIT'].includes(type) ? { type } : {}),
            ...(status && ['PENDING', 'COMPLETED', 'FAILED', 'SUCCESS'].includes(status) ? { status } : {}),
            ...(referenceType && ['BOOKING', 'REFERRAL', 'MANUAL', 'PROMO', 'DRIVER_SUBSCRIPTION'].includes(referenceType) ? { referenceType } : {}),
            ...(fromDate || toDate
                ? {
                    createdAt: {
                        ...(fromDate ? { gte: fromDate } : {}),
                        ...(toDate ? { lte: toDate } : {}),
                    },
                }
                : {}),
            ...(minAmount || maxAmount
                ? {
                    amount: {
                        ...(minAmount ? { gte: minAmount } : {}),
                        ...(maxAmount ? { lte: maxAmount } : {}),
                    },
                }
                : {}),
            ...(search
                ? {
                    OR: [
                        { description: { contains: search, mode: 'insensitive' } },
                        { referenceId: { contains: search, mode: 'insensitive' } },
                        { booking: { displayId: { contains: search, mode: 'insensitive' } } },
                    ],
                }
                : {}),
        };

        const [total, transactions] = await Promise.all([
            prisma.walletTransaction.count({ where }),
            prisma.walletTransaction.findMany({
                where,
                orderBy: { createdAt: 'desc' },
                skip,
                take: limit,
                include: {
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

        return returnFormatter(true, null, {
            transactions,
            pagination: {
                page,
                limit,
                total,
                totalPages: Math.max(1, Math.ceil(total / limit)),
            },
        });
    } catch (error) {
        console.error('getWalletHistoryHelper error :', error);
        return returnFormatter(false, failedToFetchWalletHistoryMessage, error);
    }
};

export const getRewardHistoryHelper = async (user, query = {}) => {
    try {
        const userId = user.uid;
        const rewardUser = await prisma.user.findUnique({
            where: { uid: userId },
            select: {
                uid: true,
                rewardCoins: true,
            },
        });

        if (!rewardUser) {
            return returnFormatter(false, walletNotFoundForUserMessage, null);
        }

        const history = await getRewardTransactionHistory({
            userId,
            page: query?.page,
            limit: query?.limit,
            sourceType: query?.sourceType,
        });

        return returnFormatter(true, null, {
            rewardCoins: Number(rewardUser.rewardCoins || 0),
            ...history,
        });
    } catch (error) {
        console.error('getRewardHistoryHelper error :', error);
        return returnFormatter(false, failedToFetchWalletHistoryMessage, error);
    }
};

export const getPaymentMethodsHelper = async (user, merchantId = null) => {
    try {
        const { uid: userId } = user;
        const where = {
            userId,
            isActive: true,
        };

        if (merchantId) {
            where.OR = [
                { merchantId },
                { merchantId: null },
            ];
        }

        const methods = await prisma.savedPaymentMethod.findMany({
            where,
            orderBy: [
                { isDefault: 'desc' },
                { createdAt: 'desc' },
            ],
        });

        return returnFormatter(true, paymentMethodsFetchedSuccessfullyMessage, methods);
    } catch (error) {
        console.error('getPaymentMethodsHelper error :', error);
        return returnFormatter(false, failedToManagePaymentMethodMessage, error);
    }
};

export const createPaymentMethodSetupIntentHelper = async (user, merchantId = null) => {
    try {
        const { uid: userId } = user;
        const targetMerchantId = merchantId || user.merchantId || null;

        if (!targetMerchantId) {
            return returnFormatter(false, 'Merchant context is required to initialize payment method setup.', null);
        }

        const fullUser = await prisma.user.findUnique({
            where: { uid: userId },
        });

        const setupResult = await createPaymentMethodSetupSession(targetMerchantId, fullUser || user);
        return setupResult;
    } catch (error) {
        console.error('createPaymentMethodSetupIntentHelper error :', error);
        return returnFormatter(false, `Failed to create setup intent: ${error.message}`, error);
    }
};

export const syncSavedPaymentMethodHelper = async (user, merchantId = null, body = {}) => {
    try {
        const { uid: userId } = user;
        const validation = syncPaymentMethodSchema.safeParse(body);

        if (!validation.success) {
            return returnFormatter(false, paymentMethodValidationFailedMessage, validation.error.issues);
        }

        const payload = validation.data;
        const targetMerchantId = payload.merchantId || merchantId || user.merchantId || null;

        // Auto-detect payment method type (CARD vs UPI) and metadata if missing
        if (!payload.type || (payload.type === 'CARD' && !payload.cardLast4) || (payload.type === 'UPI' && !payload.upiId)) {
            try {
                const resolved = await resolveSavedPaymentMethodDetails(
                    targetMerchantId,
                    payload.gatewayCode,
                    payload.gatewayCustomerId,
                    payload.gatewayTokenId,
                    { orderId: payload.orderId || payload.gatewayOrderId }
                );

                if (resolved) {
                    if (!payload.type && resolved.type) payload.type = resolved.type;
                    if (!payload.cardBrand && resolved.cardBrand) payload.cardBrand = resolved.cardBrand;
                    if (!payload.cardLast4 && resolved.cardLast4) payload.cardLast4 = resolved.cardLast4;
                    if (!payload.expiryMonth && resolved.expiryMonth) payload.expiryMonth = resolved.expiryMonth;
                    if (!payload.expiryYear && resolved.expiryYear) payload.expiryYear = resolved.expiryYear;
                    if (!payload.holderName && resolved.holderName) payload.holderName = resolved.holderName;
                    if (!payload.upiId && resolved.upiId) payload.upiId = resolved.upiId;

                    if (resolved.resolvedTokenId && (!payload.gatewayTokenId || payload.gatewayTokenId.startsWith('session_'))) {
                        payload.gatewayTokenId = resolved.resolvedTokenId;
                    }

                    if (resolved.rawData) {
                        payload.metadata = { ...(payload.metadata || {}), gatewayData: resolved.rawData };
                    }
                }
            } catch (resolveErr) {
                console.warn('[syncSavedPaymentMethodHelper] Could not auto-resolve payment method details:', resolveErr?.message || resolveErr);
            }
        }

        // Ensure gatewayTokenId is populated
        if (!payload.gatewayTokenId) {
            payload.gatewayTokenId = payload.orderId || payload.gatewayOrderId || `token_${Date.now()}`;
        }

        if (!payload.type) {
            return returnFormatter(
                false,
                'Unable to detect payment method from gateway. Please verify that the payment was completed or provide a valid orderId / gatewayTokenId.',
                null
            );
        }

        const featureKey = payload.type === 'CARD' ? 'payment.card_payments' : 'payment.upi_payments';
        if (!(await isPlatformFeatureEnabled(featureKey, true))) {
            return returnFormatter(false, paymentMethodDisabledMessage, null);
        }

        // Avoid duplicate gatewayTokenId for the same user
        const existing = await prisma.savedPaymentMethod.findFirst({
            where: {
                userId,
                gatewayTokenId: payload.gatewayTokenId,
                isActive: true,
            },
        });

        if (existing) {
            return returnFormatter(true, 'Payment method already registered.', existing);
        }

        const createdMethod = await prisma.$transaction(async (tx) => {
            if (payload.isDefault) {
                await tx.savedPaymentMethod.updateMany({
                    where: {
                        userId,
                        isActive: true,
                        isDefault: true,
                    },
                    data: {
                        isDefault: false,
                    },
                });
            }

            return tx.savedPaymentMethod.create({
                data: {
                    userId,
                    merchantId: targetMerchantId,
                    gatewayCode: payload.gatewayCode.toUpperCase(),
                    gatewayCustomerId: payload.gatewayCustomerId,
                    gatewayTokenId: payload.gatewayTokenId,
                    type: payload.type,
                    holderName: payload.holderName || null,
                    cardBrand: payload.cardBrand || null,
                    cardLast4: payload.cardLast4 || null,
                    expiryMonth: payload.expiryMonth || null,
                    expiryYear: payload.expiryYear || null,
                    upiId: payload.upiId || null,
                    nickname: payload.nickname || null,
                    metadata: payload.metadata || undefined,
                    isDefault: Boolean(payload.isDefault),
                },
            });
        }, { maxWait: 10000, timeout: 15000 });

        return returnFormatter(true, paymentMethodAddedSuccessfullyMessage, createdMethod);
    } catch (error) {
        console.error('syncSavedPaymentMethodHelper error :', error);
        return returnFormatter(false, failedToManagePaymentMethodMessage, error);
    }
};

export const createPaymentMethodHelper = async (user, body, merchantId = null) => {
    try {
        const { uid: userId } = user;
        const validation = paymentMethodSchema.safeParse(body);

        if (!validation.success) {
            return returnFormatter(false, paymentMethodValidationFailedMessage, validation.error.issues);
        }

        const payload = validation.data;
        const targetMerchantId = payload.merchantId || merchantId || user.merchantId || null;

        const paymentFeatureMap = {
            CARD: 'payment.card_payments',
            UPI: 'payment.upi_payments',
            CASH: 'payment.cash_payments',
        };

        const featureKey = paymentFeatureMap[payload.type] || null;

        if (featureKey && !(await isPlatformFeatureEnabled(featureKey, true))) {
            return returnFormatter(false, paymentMethodDisabledMessage, null);
        }

        const createdMethod = await prisma.$transaction(async (tx) => {
            if (payload.isDefault) {
                await tx.savedPaymentMethod.updateMany({
                    where: {
                        userId,
                        isActive: true,
                        isDefault: true,
                    },
                    data: {
                        isDefault: false,
                    },
                });
            }

            return tx.savedPaymentMethod.create({
                data: createPaymentMethodFormatter(userId, {
                    ...payload,
                    merchantId: targetMerchantId,
                }),
            });
        });

        return returnFormatter(true, paymentMethodAddedSuccessfullyMessage, createdMethod);
    } catch (error) {
        console.error('createPaymentMethodHelper error :', error);
        return returnFormatter(false, failedToManagePaymentMethodMessage, error);
    }
};

export const deletePaymentMethodHelper = async (user, paymentMethodId, merchantId = null) => {
    try {
        const { uid: userId } = user;
        const validation = paymentMethodIdSchema.safeParse(paymentMethodId);

        if (!validation.success) {
            return returnFormatter(false, paymentMethodValidationFailedMessage, validation.error.issues);
        }

        const paymentMethod = await prisma.savedPaymentMethod.findFirst({
            where: paymentMethodOwnershipFormatter(userId, paymentMethodId),
        });

        if (!paymentMethod) {
            return returnFormatter(false, paymentMethodNotFoundMessage, null);
        }

        // Trigger gateway deletion if registered on gateway
        const targetMerchantId = merchantId || paymentMethod.merchantId || user.merchantId || null;
        if (targetMerchantId && paymentMethod.gatewayCode && paymentMethod.gatewayTokenId) {
            try {
                await deleteSavedPaymentMethodFromGateway(
                    targetMerchantId,
                    paymentMethod.gatewayCode,
                    paymentMethod.gatewayCustomerId,
                    paymentMethod.gatewayTokenId
                );
            } catch (gwErr) {
                console.warn('Gateway deletion warning:', gwErr.message);
            }
        }

        await prisma.$transaction(async (tx) => {
            await tx.savedPaymentMethod.update({
                where: { id: paymentMethodId },
                data: {
                    isActive: false,
                    isDefault: false,
                },
            });

            if (paymentMethod.isDefault) {
                const latestActiveMethod = await tx.savedPaymentMethod.findFirst({
                    where: {
                        userId,
                        isActive: true,
                        id: {
                            not: paymentMethodId,
                        },
                    },
                    orderBy: {
                        createdAt: 'desc',
                    },
                });

                if (latestActiveMethod) {
                    await tx.savedPaymentMethod.update({
                        where: { id: latestActiveMethod.id },
                        data: { isDefault: true },
                    });
                }
            }
        });

        return returnFormatter(true, paymentMethodDeletedSuccessfullyMessage, null);
    } catch (error) {
        console.error('deletePaymentMethodHelper error :', error);
        return returnFormatter(false, failedToManagePaymentMethodMessage, error);
    }
};

export const setDefaultPaymentMethodHelper = async (user, paymentMethodId) => {
    try {
        const { uid: userId } = user;
        const validation = paymentMethodIdSchema.safeParse(paymentMethodId);

        if (!validation.success) {
            return returnFormatter(false, paymentMethodValidationFailedMessage, validation.error.issues);
        }

        const paymentMethod = await prisma.savedPaymentMethod.findFirst({
            where: paymentMethodOwnershipFormatter(userId, paymentMethodId),
        });

        if (!paymentMethod) {
            return returnFormatter(false, paymentMethodNotFoundMessage, null);
        }

        await prisma.$transaction(async (tx) => {
            await tx.savedPaymentMethod.updateMany({
                where: {
                    userId,
                    isActive: true,
                    isDefault: true,
                },
                data: {
                    isDefault: false,
                },
            });

            await tx.savedPaymentMethod.update({
                where: { id: paymentMethodId },
                data: { isDefault: true },
            });
        });

        return returnFormatter(true, paymentMethodDefaultUpdatedSuccessfullyMessage, null);
    } catch (error) {
        console.error('setDefaultPaymentMethodHelper error :', error);
        return returnFormatter(false, failedToManagePaymentMethodMessage, error);
    }
};

export const getEmergencyContactsHelper = async (userIdInput) => {
    try {
        const userId = typeof userIdInput === 'string' ? userIdInput.trim() : userIdInput?.uid;

        if (!userId) {
            return returnFormatter(false, emergencyContactValidationFailedMessage, [
                { message: 'userId is required' },
            ]);
        }

        const contacts = await prisma.emergencyContact.findMany(
            emergencyContactListFormatter(userId),
        );

        return returnFormatter(true, emergencyContactsFetchedSuccessfullyMessage, {
            rows: contacts.map(emergencyContactResponseFormatter),
            summary: {
                totalRows: contacts.length,
            },
        });
    } catch (error) {
        console.error('getEmergencyContactsHelper error :', error);
        return returnFormatter(false, failedToManageEmergencyContactMessage, error);
    }
};

export const createEmergencyContactHelper = async (user, body) => {
    try {
        const { uid: userId } = user;
        const validation = emergencyContactSchema.safeParse(body);

        if (!validation.success) {
            return returnFormatter(false, emergencyContactValidationFailedMessage, validation.error.issues);
        }

        const normalizedPhoneNo = normalizeEmergencyContactPhoneNo(validation.data.phoneNo);
        const normalizedCountryCode = normalizeEmergencyContactCountryCode(validation.data.countryCode);
        const normalizedRelationship = typeof validation.data.relationship === 'string'
            ? validation.data.relationship.trim()
            : null;
        if (!normalizedPhoneNo) {
            return returnFormatter(false, emergencyContactValidationFailedMessage, [
                { message: 'phoneNo is required' },
            ]);
        }

        const duplicateContact = await prisma.emergencyContact.findFirst({
            where: {
                userId,
                phoneNo: normalizedPhoneNo,
            },
        });

        if (duplicateContact) {
            return returnFormatter(false, emergencyContactAlreadyExistsMessage, null);
        }

        const existingContacts = await prisma.emergencyContact.count({
            where: { userId },
        });

        if (existingContacts >= MAX_EMERGENCY_CONTACTS) {
            return returnFormatter(
                false,
                emergencyContactMaxLimitReachedMessage,
                null
            );
        }

        const shouldBePrimary = validation.data.isPrimary === true || existingContacts === 0;

        const contact = await prisma.emergencyContact.create({
            data: createEmergencyContactFormatter(userId, {
                ...validation.data,
                phoneNo: normalizedPhoneNo,
                countryCode: normalizedCountryCode,
                relationship: normalizedRelationship,
                isPrimary: shouldBePrimary,
            }),
        });

        if (shouldBePrimary) {
            await prisma.emergencyContact.updateMany({
                where: {
                    userId,
                    id: {
                        not: contact.id,
                    },
                },
                data: {
                    isPrimary: false,
                },
            });
        }

        return returnFormatter(true, emergencyContactAddedSuccessfullyMessage, emergencyContactResponseFormatter(contact));
    } catch (error) {
        if (error?.code === 'P2002') {
            return returnFormatter(false, emergencyContactAlreadyExistsMessage, null);
        }

        console.error('createEmergencyContactHelper error :', error);
        return returnFormatter(false, failedToManageEmergencyContactMessage, error);
    }
};

export const updateEmergencyContactHelper = async (user, contactId, body) => {
    try {
        const { uid: userId } = user;
        const contactIdValidation = emergencyContactIdSchema.safeParse(contactId);

        if (!contactIdValidation.success) {
            return returnFormatter(false, emergencyContactValidationFailedMessage, contactIdValidation.error.issues);
        }

        const validation = updateEmergencyContactSchema.safeParse(body);

        if (!validation.success) {
            return returnFormatter(false, emergencyContactValidationFailedMessage, validation.error.issues);
        }

        const existingContact = await prisma.emergencyContact.findFirst({
            where: {
                id: contactId,
                userId,
            },
        });

        if (!existingContact) {
            return returnFormatter(false, emergencyContactNotFoundMessage, null);
        }

        const normalizedPhoneNo = validation.data.phoneNo !== undefined
            ? normalizeEmergencyContactPhoneNo(validation.data.phoneNo)
            : existingContact.phoneNo;
        const normalizedCountryCode = validation.data.countryCode !== undefined
            ? normalizeEmergencyContactCountryCode(validation.data.countryCode)
            : existingContact.countryCode || null;
        const normalizedRelationship = validation.data.relationship !== undefined
            ? (validation.data.relationship === null ? null : validation.data.relationship.trim())
            : existingContact.relationship || null;

        if (validation.data.phoneNo !== undefined && !normalizedPhoneNo) {
            return returnFormatter(false, emergencyContactValidationFailedMessage, [
                { message: 'phoneNo is required' },
            ]);
        }

        const duplicateContact = await prisma.emergencyContact.findFirst({
            where: {
                userId,
                phoneNo: normalizedPhoneNo,
                id: {
                    not: contactId,
                },
            },
        });

        if (duplicateContact) {
            return returnFormatter(false, emergencyContactAlreadyExistsMessage, null);
        }

        const shouldBePrimary =
            validation.data.isPrimary === true ||
            (validation.data.isPrimary === undefined && existingContact.isPrimary);

        const updatedContact = await prisma.emergencyContact.update({
            where: { id: contactId },
            data: {
                ...(validation.data.name !== undefined ? { name: validation.data.name } : {}),
                ...(validation.data.phoneNo !== undefined ? { phoneNo: normalizedPhoneNo } : {}),
                ...(validation.data.countryCode !== undefined ? { countryCode: normalizedCountryCode } : {}),
                ...(validation.data.relationship !== undefined ? { relationship: normalizedRelationship } : {}),
                ...(validation.data.email !== undefined ? { email: validation.data.email || null } : {}),
                ...(validation.data.isPrimary !== undefined ? { isPrimary: validation.data.isPrimary } : {}),
            },
        });

        if (shouldBePrimary) {
            await prisma.emergencyContact.updateMany({
                where: {
                    userId,
                    id: {
                        not: updatedContact.id,
                    },
                },
                data: {
                    isPrimary: false,
                },
            });
        }

        return returnFormatter(true, emergencyContactUpdatedSuccessfullyMessage, emergencyContactResponseFormatter(updatedContact));
    } catch (error) {
        if (error?.code === 'P2002') {
            return returnFormatter(false, emergencyContactAlreadyExistsMessage, null);
        }

        console.error('updateEmergencyContactHelper error :', error);
        return returnFormatter(false, failedToManageEmergencyContactMessage, error);
    }
};

export const deleteEmergencyContactHelper = async (user, contactId) => {
    try {
        const { uid: userId } = user;
        const validation = emergencyContactIdSchema.safeParse(contactId);

        if (!validation.success) {
            return returnFormatter(false, emergencyContactValidationFailedMessage, validation.error.issues);
        }

        const contact = await prisma.emergencyContact.findFirst({
            where: {
                id: contactId,
                userId,
            },
        });

        if (!contact) {
            return returnFormatter(false, emergencyContactNotFoundMessage, null);
        }

        await prisma.emergencyContact.delete({
            where: { id: contactId },
        });

        return returnFormatter(true, emergencyContactDeletedSuccessfullyMessage, null);
    } catch (error) {
        console.error('deleteEmergencyContactHelper error :', error);
        return returnFormatter(false, failedToManageEmergencyContactMessage, error);
    }
};

export const getUserSettingsHelper = async (user) => {
    try {
        const { uid: userId, merchantId } = user;
        const [settings, userRecord] = await Promise.all([
            prisma.userSetting.upsert({
                where: {
                    userId,
                },
                update: {},
                create: {
                    userId,
                },
                select: userSettingsSelectFormatter(),
            }),
            prisma.user.findUnique({
                where: { uid: userId },
                select: {
                    merchantId: true,
                    isDeleted: true,
                    passengerProfile: {
                        select: { status: true },
                    },
                },
            }),
        ]);

        const effectiveMerchantId = merchantId || userRecord?.merchantId || null;
        let merchantSetting = null;
        let merchantServices = {
            availableServices: ['LOCAL_RIDE', 'RENTAL', 'OUTSTATION', 'AIRPORT', 'PARCEL'],
            services: {
                localRide: true,
                rental: true,
                outstation: true,
                airport: true,
                parcel: true,
            },
        };

        if (effectiveMerchantId) {
            const [merchantSettingRecord, merchantRecord] = await Promise.all([
                prisma.merchantSetting.findUnique({
                    where: { merchantId: effectiveMerchantId },
                    select: {
                        merchantId: true,
                        companyName: true,
                        supportEmail: true,
                        supportNumber: true,
                        companyAddress: true,
                        companyPincode: true,
                        companyIcon: true,
                    },
                }),
                prisma.merchant.findUnique({
                    where: { merchantId: effectiveMerchantId },
                    include: {
                        currentPlan: true,
                        featureAccesses: true,
                    },
                }),
            ]);

            merchantSetting = merchantSettingRecord;

            if (merchantRecord) {
                const snapshot = buildMerchantAccessSnapshot({ merchant: merchantRecord });
                const features = snapshot?.features || {};

                const localRide = Boolean(features['LOCAL_RIDE']?.enabled);
                const rental = Boolean(features['RENTAL']?.enabled);
                const outstation = Boolean(features['OUTSTATION']?.enabled);
                const airport = Boolean(features['AIRPORT']?.enabled);
                const parcel = Boolean(features['PARCEL']?.enabled);

                const availableServices = [
                    ...(localRide ? ['LOCAL_RIDE'] : []),
                    ...(rental ? ['RENTAL'] : []),
                    ...(outstation ? ['OUTSTATION'] : []),
                    ...(airport ? ['AIRPORT'] : []),
                    ...(parcel ? ['PARCEL'] : []),
                ];

                merchantServices = {
                    availableServices,
                    services: {
                        localRide,
                        rental,
                        outstation,
                        airport,
                        parcel,
                    },
                };
            }
        }

        const isAccountActive = !userRecord?.isDeleted && userRecord?.passengerProfile?.status !== 'INACTIVE' && userRecord?.passengerProfile?.status !== 'SUSPENDED';

        const support = merchantSetting ? {
            merchantId: merchantSetting.merchantId,
            companyName: merchantSetting.companyName || null,
            supportEmail: merchantSetting.supportEmail || null,
            supportNumber: merchantSetting.supportNumber || null,
            companyAddress: merchantSetting.companyAddress || null,
            companyPincode: merchantSetting.companyPincode || null,
            companyIcon: merchantSetting.companyIcon || null,
        } : null;

        return returnFormatter(true, userSettingsFetchedSuccessfullyMessage, {
            ...settings,
            isAccountActive: isAccountActive ?? true,
            support,
            merchantServices,
        });
    } catch (error) {
        console.error('getUserSettingsHelper error :', error);
        return returnFormatter(false, failedToManageUserSettingsMessage, error);
    }
};

export const updateUserSettingsHelper = async (user, body) => {
    try {
        const { uid: userId, userRole, merchantId } = user;
        const validation = userSettingsSchema.safeParse(body);

        if (!validation.success) {
            return returnFormatter(false, validationFailedMessage, validation.error.issues);
        }

        const { isAccountActive, ...settingsData } = validation.data;

        let accountActiveState = null;

        if (typeof isAccountActive === 'boolean') {
            await prisma.$transaction(async (tx) => {
                if (!isAccountActive) {
                    await tx.user.update({
                        where: { uid: userId },
                        data: {
                            isDeleted: true,
                            deletedAt: new Date(),
                        },
                    });
                    if (userRole === 'PASSENGER') {
                        await tx.passengerProfile.update({
                            where: { passengerId: userId },
                            data: { status: 'SUSPENDED' },
                        });
                    } else if (userRole === 'DRIVER') {
                        await tx.driverProfile.update({
                            where: { driverId: userId },
                            data: { status: 'SUSPENDED', availibility: false },
                        });
                    }
                } else {
                    await tx.user.update({
                        where: { uid: userId },
                        data: {
                            isDeleted: false,
                            deletedAt: null,
                        },
                    });
                    if (userRole === 'PASSENGER') {
                        await tx.passengerProfile.update({
                            where: { passengerId: userId },
                            data: { status: 'ACTIVE' },
                        });
                    } else if (userRole === 'DRIVER') {
                        await tx.driverProfile.update({
                            where: { driverId: userId },
                            data: { status: 'ACTIVE' },
                        });
                    }
                }
            });
            accountActiveState = isAccountActive;
        }

        const settings = await prisma.userSetting.upsert({
            where: {
                userId,
            },
            update: settingsData,
            create: {
                userId,
                ...settingsData,
            },
            select: userSettingsSelectFormatter(),
        });

        if (accountActiveState === null) {
            const userRecord = await prisma.user.findUnique({
                where: { uid: userId },
                select: {
                    isDeleted: true,
                    passengerProfile: {
                        select: { status: true },
                    },
                },
            });
            accountActiveState = !userRecord?.isDeleted && userRecord?.passengerProfile?.status !== 'INACTIVE' && userRecord?.passengerProfile?.status !== 'SUSPENDED';
        }

        const effectiveMerchantId = merchantId || user?.merchant?.merchantId || null;
        let merchantSetting = null;

        if (effectiveMerchantId) {
            merchantSetting = await prisma.merchantSetting.findUnique({
                where: { merchantId: effectiveMerchantId },
                select: {
                    merchantId: true,
                    companyName: true,
                    supportEmail: true,
                    supportNumber: true,
                    companyAddress: true,
                    companyPincode: true,
                    companyIcon: true,
                },
            });
        }

        const support = merchantSetting ? {
            merchantId: merchantSetting.merchantId,
            companyName: merchantSetting.companyName || null,
            supportEmail: merchantSetting.supportEmail || null,
            supportNumber: merchantSetting.supportNumber || null,
            companyAddress: merchantSetting.companyAddress || null,
            companyPincode: merchantSetting.companyPincode || null,
            companyIcon: merchantSetting.companyIcon || null,
        } : null;

        return returnFormatter(true, userSettingsUpdatedSuccessfullyMessage, {
            ...settings,
            isAccountActive: accountActiveState ?? true,
            support,
        });
    } catch (error) {
        console.error('updateUserSettingsHelper error :', error);
        return returnFormatter(false, failedToManageUserSettingsMessage, error);
    }
};





