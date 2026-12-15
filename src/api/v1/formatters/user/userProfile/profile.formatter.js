
import { Role as roleEnum } from '@prisma/client';
import { normalizeRBACRole } from '../../../constants/rbac.constant.js';

export const meIncludeClauseFormatter = (userRole) => {
    const includeClause = {};
    const normalizedRole = normalizeRBACRole(userRole);

    if (normalizedRole === 'PASSENGER') {
        includeClause.passengerProfile = true;
    } else if (normalizedRole === 'DRIVER') {
        includeClause.driverProfile = true;
    } else if (['ADMIN', 'STAFF', 'SUPER_ADMIN'].includes(normalizedRole)) {
        includeClause.employeeProfile = {
            include: {
                permissions: {
                    include: {
                        permissionGroup: true,
                    },
                },
            },
        };
    }

    return includeClause;
};

export const docsVerificationFormatter = (docs) => {
    return docs ? docs.verified : false;
};

export const daysLeftForDeletionFormatter = (profileData) => {
    if (!profileData?.isDeleted || !profileData?.deletedAt) {
        return null;
    }

    const deletionDate = new Date(profileData.deletedAt);
    const currentDate = new Date();
    const thirtyDaysInMs = 30 * 24 * 60 * 60 * 1000;
    const deadlineDate = new Date(deletionDate.getTime() + thirtyDaysInMs);
    const timeDiff = deadlineDate - currentDate;
    const daysRemaining = Math.ceil(timeDiff / (1000 * 60 * 60 * 24));

    return daysRemaining > 0 ? daysRemaining : 0;
};

export const mergedEmployeePermissionsFormatter = (permissions = []) => {
    const mergedPermissions = {};

    permissions.forEach((permissionItem) => {
        const groupPermissions = permissionItem.permissionGroup?.config || {};

        Object.keys(groupPermissions).forEach((permissionName) => {
            const permissionAccess = groupPermissions[permissionName];

            if (!mergedPermissions[permissionName]) {
                mergedPermissions[permissionName] = { ...permissionAccess };
            } else {
                Object.keys(permissionAccess).forEach((key) => {
                    mergedPermissions[permissionName][key] =
                        mergedPermissions[permissionName][key] || permissionAccess[key];
                });
            }
        });
    });

    return mergedPermissions;
};

export const onboardingStatusFormatter = (profileData, userRole) => {
    const normalizedRole = normalizeRBACRole(userRole);

    if (normalizedRole === 'PASSENGER') {
        return profileData.passengerProfile?.onboardingStatus ?? null;
    }

    if (normalizedRole === 'DRIVER') {
        return profileData.driverProfile?.onboardingStatus ?? null;
    }

    if (['ADMIN', 'STAFF', 'SUPER_ADMIN'].includes(normalizedRole)) {
        return profileData.employeeProfile?.onboardingStatus ?? null;
    }

    return null;
};

export const buildPassengerAccessFormatter = () => ({
    permissions: {
        WEB_ACCESS: true,
        DASHBOARD: true,
        BOOK_RIDE: true,
        TRIP_HISTORY: true,
        WALLET: true,
        SUPPORT: true,
        PROFILE: true,
    },
    features: {
        WEB_ACCESS: {
            enabled: true,
            operations: ['read', 'create', 'update', 'delete'],
        },
        DASHBOARD: {
            enabled: true,
            operations: ['read'],
        },
        BOOK_RIDE: {
            enabled: true,
            operations: ['read', 'create', 'update', 'delete'],
        },
        TRIP_HISTORY: {
            enabled: true,
            operations: ['read'],
        },
        WALLET: {
            enabled: true,
            operations: ['read', 'create', 'update'],
        },
        SUPPORT: {
            enabled: true,
            operations: ['read', 'create'],
        },
        PROFILE: {
            enabled: true,
            operations: ['read', 'update'],
        },
    },
});

export const resolveIsNewUser = (user) =>
    !user || !user.fullName || !String(user.fullName).trim();

export const meResponseFormatter = ({
    profileData,
    onboardingStatus,
    docsVerification,
    authType,
    daysLeftForDeletion,
}) => {
    const normalizedRole = normalizeRBACRole(profileData?.userRole);
    const access = normalizedRole === 'PASSENGER' ? buildPassengerAccessFormatter() : null;

    return {
        user: profileData,
        isNewUser: resolveIsNewUser(profileData),
        ...(access ? { access } : {}),
        onboardingStatus,
        onboardingDraft: null,
        docsVerification,
        authType,
        daysLeftForDeletion,
    };
};

export const updateFcmTokenTransactionFormatter = ({ uid: userId, userRole, fcmToken }) => ({
    uid: userId,
    userRole,
    fcmToken,
});

export const requestAccountDeletionUserFormatter = () => ({
    isDeleted: true,
    deletedAt: new Date(),
});

export const requestAccountDeletionDriverFormatter = () => ({
    status: 'SUSPENDED',
    availibility: false,
    isOnline: false,
    isAvailable: false,
});

export const requestAccountDeletionPassengerFormatter = () => ({
    status: 'SUSPENDED',
});

export const recoverAccountUserFormatter = () => ({
    isDeleted: false,
    deletedAt: null,
});

export const recoverDriverStatusFormatter = (driver) => ({
    status: driver?.onboardingStatus === 'COMPLETED' ? 'ACTIVE' : 'INACTIVE',
});

export const recoverPassengerStatusFormatter = () => ({
    status: 'ACTIVE',
});

export const createFavoriteLocationFormatter = ({ uid: userId, address, latitude, longitude }) => ({
    userId,
    address,
    latitude,
    longitude,
});

export const updateFavoriteLocationFormatter = ({ name, address, latitude, longitude }) => ({
    name,
    address,
    latitude,
    longitude,
});

export const createSavedLocationFormatter = ({ uid: userId, name, address, latitude, longitude, mobileNumber }) => ({
    userId,
    name,
    address,
    latitude,
    longitude,
    mobileNumber: mobileNumber || null,
});

export const updateSavedLocationFormatter = ({ name, address, latitude, longitude, mobileNumber }) => {
    const data = {};
    if (name !== undefined) data.name = name;
    if (address !== undefined) data.address = address;
    if (latitude !== undefined) data.latitude = Number(latitude);
    if (longitude !== undefined) data.longitude = Number(longitude);
    if (mobileNumber !== undefined) data.mobileNumber = mobileNumber || null;
    return data;
};

export const notificationHistoryWhereFormatter = ({ uid: userId, userRole }) => ({
    where: {
        userId,
        userRole,
    },
    orderBy: {
        createdAt: 'desc',
    },
    take: 50,
});

export const unreadNotificationCountFormatter = ({ uid: userId, userRole }) => ({
    where: {
        userId,
        userRole,
        isRead: false,
    },
});

export const markNotificationsAsReadFormatter = ({ uid: userId, userRole }) => ({
    where: {
        userId,
        userRole,
        isRead: false,
    },
    data: {
        isRead: true,
    },
});

export const markSingleNotificationAsReadFormatter = ({ notificationId, uid: userId, userRole }) => ({
    where: {
        id: notificationId,
        userId,
        userRole,
    },
    data: {
        isRead: true,
    },
});

export const allowedNotificationRoleFormatter = (userRole) => {
    return Boolean(userRole && Object.values(roleEnum).includes(userRole));
};

export const sendBookingNotificationTargetFormatter = ({ booking, senderId, senderRole }) => {
    if (senderId !== booking.passenger?.passengerId && senderId !== booking.driver?.driverId) {
        return { error: 'UNAUTHORIZED' };
    }

    if (senderRole === roleEnum.PASSENGER) {
        if (!booking.driver) {
            return { error: 'DRIVER_NOT_FOUND' };
        }

        return {
            targetId: booking.driver.driverId,
            targetRole: roleEnum.DRIVER,
            title: 'New message from passenger',
            screen: 'DriverChatScreen',
        };
    }

    if (senderRole === roleEnum.DRIVER) {
        if (!booking.passenger) {
            return { error: 'PASSENGER_NOT_FOUND' };
        }

        return {
            targetId: booking.passenger.passengerId,
            targetRole: roleEnum.PASSENGER,
            title: 'New message from your driver',
            screen: 'PassengerChatScreen',
        };
    }

    return { error: 'INVALID_ROLE' };
};

export const paymentMethodListFormatter = (userId) => ({
    where: {
        userId,
        isActive: true,
    },
    orderBy: [
        { isDefault: 'desc' },
        { createdAt: 'desc' },
    ],
});

export const createPaymentMethodFormatter = (userId, payload) => ({
    userId,
    merchantId: payload.merchantId || null,
    gatewayCode: payload.gatewayCode ? String(payload.gatewayCode).toUpperCase() : null,
    gatewayCustomerId: payload.gatewayCustomerId || null,
    gatewayTokenId: payload.gatewayTokenId || null,
    type: payload.type,
    holderName: payload.holderName || null,
    cardBrand: payload.cardBrand || null,
    cardLast4: payload.cardLast4 || null,
    expiryMonth: payload.expiryMonth ? Number(payload.expiryMonth) : null,
    expiryYear: payload.expiryYear ? Number(payload.expiryYear) : null,
    upiId: payload.upiId || null,
    nickname: payload.nickname || null,
    metadata: payload.metadata || undefined,
    isDefault: Boolean(payload.isDefault),
});

export const paymentMethodOwnershipFormatter = (userId, paymentMethodId) => ({
    id: paymentMethodId,
    userId,
    isActive: true,
});

export const emergencyContactListFormatter = (userId) => ({
    where: {
        userId,
    },
    orderBy: {
        createdAt: 'asc',
    },
});

export const emergencyContactResponseFormatter = (contact) => {
    if (!contact) {
        return contact;
    }

    return {
        id: contact.id,
        userId: contact.userId,
        name: contact.name,
        countryCode: contact.countryCode || null,
        relationship: contact.relationship || null,
        phoneNo: contact.phoneNo,
        email: contact.email || null,
        isPrimary: Boolean(contact.isPrimary),
        createdAt: contact.createdAt,
        updatedAt: contact.updatedAt,
    };
};

export const createEmergencyContactFormatter = (userId, payload) => ({
    userId,
    name: payload.name,
    countryCode: payload.countryCode || null,
    relationship: payload.relationship || null,
    phoneNo: payload.phoneNo,
    email: payload.email || null,
    isPrimary: Boolean(payload.isPrimary),
});

export const userSettingsSelectFormatter = () => ({
    pushNotifications: true,
    rideStatusAlerts: true,
    promotionalNotifications: true,
    darkMode: true,
    language: true,
    createdAt: true,
    updatedAt: true,
});
