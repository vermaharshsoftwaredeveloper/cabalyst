
import prisma from "../../../config/db.js";
import { returnFormatter } from "../../../formatters/common.formatter.js";
import { validateDriverContext } from "../common/driverContext.helper.js";
import { ensureVehicleRecordForDriverVehicle } from "../vehicle/driverVehicle.helper.js";
import { syncDriverAvailability } from "../../common/dispatch/driverMatcher.helper.js";
import { getMerchantMinimumWalletBalance } from "../wallet/driverNegativeWallet.helper.js";

import {
    driverStatusSelectFormatter,
    driverActivityLogSelectFormatter,
    toggleDriverStatusFormatter,
    createDriverActivityLogFormatter,
    closeDriverActivityLogFormatter,
} from "../../../formatters/driver/driverProfile/driverStatus.formatter.js";

import {
    driverStatusFetchedSuccessMessage,
    driverStatusActivityFetchedSuccessMessage,
    driverOnlineSuccessMessage,
    driverOfflineSuccessMessage,
    invalidToggleStatusMessage,
    driverBlockedMessage,
    driverInactiveMessage,
    driverOnboardingIncompleteMessage,
    driverVehicleMissingMessage,
    driverStatusUpdateFailedMessage,
    driverStatusFetchFailedMessage,
} from "../../../constants/driverMessage.constant.js";

const getOpenDriverActivityLog = async (driverId, tx = prisma) => {
    return tx.driverActivityLog.findFirst({
        where: {
            driverId,
            offlineAt: null,
        },
        orderBy: {
            createdAt: "desc",
        },
    });
};

export const getDriverStatusHelper = async (driverId) => {
    try {
        const validation = await validateDriverContext(driverId);

        if (!validation.status) {
            return validation;
        }

        const driver = validation.data;

        const lastActivity = await prisma.driverActivityLog.findFirst({
            where: {
                driverId: driver.driverId,
            },
            orderBy: {
                createdAt: "desc",
            },
            select: driverActivityLogSelectFormatter(),
        });

        return returnFormatter(true, driverStatusFetchedSuccessMessage, {
            driverId: driver.driverId,
            firstName: driver.firstName,
            lastName: driver.lastName,
            accountStatus: driver.status,
            onboardingStatus: driver.onboardingStatus,
            isBlockedByAdmin: driver.isBlockedByAdmin,
            blockReason: driver.blockReason,
            isOnline: driver.isOnline,
            isAvailable: driver.isAvailable,
            isMerchantOwned: Boolean(driver.isMerchantOwned),
            vehicleId: driver.vehicleId,
            location: {
                lat: driver.locationLat,
                lng: driver.locationLong,
            },
            lastActivity,
            updatedAt: driver.updatedAt,
            createdAt: driver.createdAt,
        });
    } catch (error) {
        console.log("getDriverStatusHelper error =>", error);
        return returnFormatter(false, driverStatusFetchFailedMessage, error);
    }
};

export const toggleDriverStatusHelper = async (driverId, body) => {
    try {
        const validation = await validateDriverContext(driverId);

        if (!validation.status) {
            return validation;
        }

        const driver = validation.data;
        const { isOnline } = body || {};
        const lat = body?.lat !== undefined ? body.lat : (body?.locationLat !== undefined ? body.locationLat : undefined);
        const lng = body?.lng !== undefined ? body.lng : (body?.locationLong !== undefined ? body.locationLong : undefined);

        if (typeof isOnline !== "boolean") {
            return returnFormatter(false, invalidToggleStatusMessage, null);
        }

        if (isOnline) {
            if (driver.isBlockedByAdmin) {
                return returnFormatter(false, driverBlockedMessage, null);
            }

            const normalizedStatus = String(driver.status || "").trim().toUpperCase();
            if (normalizedStatus !== "ACTIVE") {
                return returnFormatter(false, driverInactiveMessage, null);
            }

            const normalizedOnboardingStatus = String(driver.onboardingStatus || "").trim().toUpperCase();
            if (normalizedOnboardingStatus !== "COMPLETED") {
                return returnFormatter(false, driverOnboardingIncompleteMessage, null);
            }

            let activeVehicleId = driver.vehicleId;
            if (!activeVehicleId) {
                const activeDV = await prisma.driverVehicle.findFirst({
                    where: {
                        driverId: driver.driverId,
                        OR: [{ isActiveForRide: true }, { isDefault: true }],
                    },
                    orderBy: [{ isActiveForRide: "desc" }, { isDefault: "desc" }],
                });
                if (activeDV) {
                    const synced = await ensureVehicleRecordForDriverVehicle(activeDV, driver.user?.merchantId, prisma);
                    if (synced?.vehicleId) {
                        activeVehicleId = synced.vehicleId;
                        await prisma.driverProfile.update({
                            where: { driverId: driver.driverId },
                            data: { vehicleId: activeVehicleId },
                        });
                        driver.vehicleId = activeVehicleId;
                    }
                }
            }

            if (!activeVehicleId) {
                return returnFormatter(false, driverVehicleMissingMessage, null);
            }

            const merchantId = driver.user?.merchantId;
            if (merchantId) {
                const merchant = await prisma.merchant.findUnique({
                    where: { merchantId },
                    include: { currentPlan: true }
                });

                // isMerchantOwned drivers are company fleet drivers and exempt from subscription plans
                const revenueModel = String(merchant?.revenueModel || "").trim().toUpperCase();
                if (!driver.isMerchantOwned && merchant && revenueModel === 'SUBSCRIPTION') {
                    if (!driver.subscriptionExpiresAt || new Date(driver.subscriptionExpiresAt) < new Date()) {
                        return returnFormatter(false, 'Please purchase a subscription plan to go online.', {
                            errorCode: 'SUBSCRIPTION_REQUIRED',
                            isOnline: false,
                            hasActiveSubscription: false,
                            subscriptionExpiresAt: driver.subscriptionExpiresAt || null,
                            availablePlansUrl: '/v1/driverSubscription/available'
                        });
                    }
                }
            }

            // Minimum / Negative wallet balance check (for independent / gig drivers)
            if (!driver.isMerchantOwned) {
                const [driverWallet, minimumWalletBalance] = await Promise.all([
                    prisma.wallet.findUnique({
                        where: { userId: driver.driverId },
                        select: { balance: true },
                    }),
                    getMerchantMinimumWalletBalance(driver.merchantId || driver.user?.merchantId),
                ]);
                const walletBalance = Number(driverWallet?.balance || 0);
                if (walletBalance < minimumWalletBalance) {
                    const msg = minimumWalletBalance > 0
                        ? `Cannot go online. Your wallet balance (₹${walletBalance.toFixed(2)}) is below the required minimum balance of ₹${minimumWalletBalance.toFixed(2)}. Please recharge your wallet to start accepting rides.`
                        : `Cannot go online. Your wallet balance is negative (₹${walletBalance.toFixed(2)}). Please recharge your wallet to start accepting rides.`;
                    return returnFormatter(
                        false,
                        msg,
                        {
                            errorCode: 'NEGATIVE_WALLET_BALANCE',
                            isOnline: false,
                            walletBalance,
                            minimumWalletBalance,
                            rechargeRequired: true,
                        }
                    );
                }
            }
        }

        const updatedDriver = await prisma.$transaction(async (tx) => {
            const updatedDriverProfile = await tx.driverProfile.update({
                where: {
                    driverId: driver.driverId,
                },
                data: toggleDriverStatusFormatter({ isOnline, lat, lng }),
                select: driverStatusSelectFormatter(),
            });

            const openLog = await getOpenDriverActivityLog(driver.driverId, tx);

            if (isOnline) {
                if (!openLog) {
                    await tx.driverActivityLog.create({
                        data: createDriverActivityLogFormatter(driver.driverId),
                    });
                }
            } else {
                if (openLog) {
                    await tx.driverActivityLog.update({
                        where: {
                            id: openLog.id,
                        },
                        data: closeDriverActivityLogFormatter(),
                    });
                }
            }

            const synced = await syncDriverAvailability(driver.driverId, tx);
            if (synced && typeof synced.isAvailable === "boolean") {
                updatedDriverProfile.isAvailable = synced.isAvailable;
            }

            return updatedDriverProfile;
        });

        return returnFormatter(
            true,
            isOnline ? driverOnlineSuccessMessage : driverOfflineSuccessMessage,
            {
                driverId: updatedDriver.driverId,
                isOnline: updatedDriver.isOnline,
                isAvailable: updatedDriver.isAvailable,
                isMerchantOwned: Boolean(updatedDriver.isMerchantOwned),
                updatedAt: updatedDriver.updatedAt,
                location: {
                    lat: updatedDriver.locationLat,
                    lng: updatedDriver.locationLong,
                },
            }
        );
    } catch (error) {
        console.log("toggleDriverStatusHelper error =>", error);
        return returnFormatter(false, driverStatusUpdateFailedMessage, error);
    }
};

export const getDriverStatusActivityHelper = async (driverId) => {
    try {
        const validation = await validateDriverContext(driverId);

        if (!validation.status) {
            return validation;
        }

        const driver = validation.data;

        const activity = await prisma.driverActivityLog.findMany({
            where: {
                driverId: driver.driverId,
            },
            orderBy: {
                createdAt: "desc",
            },
            take: 20,
            select: driverActivityLogSelectFormatter(),
        });

        return returnFormatter(true, driverStatusActivityFetchedSuccessMessage, activity);
    } catch (error) {
        console.log("getDriverStatusActivityHelper error =>", error);
        return returnFormatter(false, driverStatusFetchFailedMessage, error);
    }
};
