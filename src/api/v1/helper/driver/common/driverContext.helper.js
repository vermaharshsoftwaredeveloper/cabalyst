import prisma from "../../../config/db.js";
import { returnFormatter } from "../../../formatters/common.formatter.js";
import {
    driverIdRequiredMessage,
    driverNotFoundMessage,
} from "../../../constants/driverMessage.constant.js";

export const resolveDriverId = (user) => user?.uid || user?.id || null;

export const getDriverIdFromRequest = (req) =>
    resolveDriverId(req?.user);

export const getDriverProfileById = async (driverId, tx = prisma) => {
    if (!driverId) return null;

    let driver = await tx.driverProfile.findUnique({
        where: {
            driverId: driverId,
        },
        select: {
            driverId: true,
            firstName: true,
            lastName: true,
            isOnline: true,
            isAvailable: true,
            vehicleId: true,
            status: true,
            onboardingStatus: true,
            isBlockedByAdmin: true,
            blockReason: true,
            locationLat: true,
            locationLong: true,
            subscriptionExpiresAt: true,
            isMerchantOwned: true,
            approvedAt: true,
            updatedAt: true,
            createdAt: true,
            setting: {
                select: {
                    backToBackTrips: true,
                },
            },
            user: {
                select: {
                    merchantId: true,
                },
            },
        },
    });

    if (!driver) {
        const user = await tx.user.findFirst({
            where: {
                uid: driverId,
                userRole: 'DRIVER',
                isDeleted: false,
            },
            select: {
                uid: true,
                fullName: true,
                profileImage: true,
            },
        });

        if (user) {
            await tx.driverProfile.upsert({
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
            });

            driver = await tx.driverProfile.findUnique({
                where: {
                    driverId: driverId,
                },
                select: {
                    driverId: true,
                    firstName: true,
                    lastName: true,
                    isOnline: true,
                    isAvailable: true,
                    vehicleId: true,
                    status: true,
                    onboardingStatus: true,
                    isBlockedByAdmin: true,
                    blockReason: true,
                    locationLat: true,
                    locationLong: true,
                    subscriptionExpiresAt: true,
                    isMerchantOwned: true,
                    approvedAt: true,
                    updatedAt: true,
                    createdAt: true,
                    setting: {
                        select: {
                            backToBackTrips: true,
                        },
                    },
                    user: {
                        select: {
                            merchantId: true,
                        },
                    },
                },
            });
        }
    }

    return driver;
};

export const validateDriverContext = async (driverId, tx = prisma) => {
    if (!driverId) {
        return returnFormatter(false, driverIdRequiredMessage, null);
    }

    const driver = await getDriverProfileById(driverId, tx);

    if (!driver) {
        return returnFormatter(false, driverNotFoundMessage, null);
    }

    return returnFormatter(true, "Driver validated successfully.", driver);
};
