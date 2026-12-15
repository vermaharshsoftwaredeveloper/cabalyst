
import prisma from "../../../config/db.js";
import { returnFormatter } from "../../../formatters/common.formatter.js";
import { validateDriverContext } from "../common/driverContext.helper.js";

import {
    getAllDriverBookingRequestsFormatter,
    getDriverBookingRequestByIdFormatter,
    driverBookingRequestIncludeFormatter,
    driverBookingRequestResponseFormatter,
    driverBookingRequestListResponseFormatter,
} from "../../../formatters/driver/booking/bookingRequest.formatter.js";
import { isBookingRequestExpired } from "../../common/dispatch/driverRequestPayload.helper.js";
import { countActiveBookingRequests } from "../../common/dispatch/bookingRequestState.helper.js";
import { dispatchBookingToDrivers } from "../../common/dispatch/bookingDispatch.helper.js";
import {
    evaluateDriverBackToBackEligibility,
    getDispatchBlockingBookingsByDriverId,
    syncDriverAvailability,
} from "../../common/dispatch/driverMatcher.helper.js";
import { assertPaymentMethodEnabled, assertPlatformFeatureEnabled, isPlatformFeatureEnabled } from "../../common/platformFeature.helper.js";

import { createBookingStatusLogHelper } from "../../user/ride/rideTimeline.helper.js";
import realtimeService from "../../../services/realtime.service.js";
import { sendPushNotification } from "../../../services/pushNotification.service.js";
import { Role as roleEnum } from "@prisma/client";
import { paymentMethodDisabledMessage } from "../../../constants/userMessage.constant.js";

import {
    driverMustBeOnlineMessage,
    driverBookingRequestsFetchedSuccessMessage,
    driverBookingRequestFetchedSuccessMessage,
    driverBookingRequestAcceptedSuccessMessage,
    driverBookingRequestRejectedSuccessMessage,
    bookingRequestIdRequiredMessage,
    bookingRequestNotFoundMessage,
    bookingAlreadyAssignedMessage,
    bookingNotEligibleForAcceptMessage,
    bookingRequestAlreadyRespondedMessage,
    driverNotAvailableForBookingMessage,
    bookingRequestFetchFailedMessage,
    bookingRequestAcceptFailedMessage,
    bookingRequestRejectFailedMessage,
    driverBookingActionsDisabledMessage,
    driverCashRideWalletBalanceInsufficientMessage,
} from "../../../constants/driverMessage.constant.js";
import { getScheduledDriverActionWindowStart } from "../../common/dispatch/driverRequestPayload.helper.js";

const DRIVER_ACCEPTED_TITLE = "Driver assigned";
const DRIVER_ACCEPTED_DESCRIPTION = "A driver accepted your ride request.";
const DRIVER_REJECTED_TITLE = "Driver request declined";
const DRIVER_REJECTED_DESCRIPTION = "A driver declined the ride request. Searching for another driver.";

const assertDriverBookingActionsEnabled = () =>
    assertPlatformFeatureEnabled("driver.booking_actions", driverBookingActionsDisabledMessage, true);

const CASH_MIN_WALLET_BALANCE_SETTING_KEY = "payment.cash_min_wallet_balance";

const toFiniteNumber = (value, fallback = 0) => {
    if (value === null || value === undefined || value === "") {
        return fallback;
    }

    if (typeof value?.toNumber === "function") {
        const converted = value.toNumber();
        return Number.isFinite(converted) ? converted : fallback;
    }

    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
};

const getCashRideMinimumWalletBalance = async (client = prisma) => {
    const setting = await client.adminPlatformSetting.findUnique({
        where: { key: CASH_MIN_WALLET_BALANCE_SETTING_KEY },
        select: {
            value: true,
            isActive: true,
        },
    });

    if (!setting?.isActive) {
        return 0;
    }

    const rawValue = setting.value;

    if (typeof rawValue === "number" || typeof rawValue === "string") {
        return toFiniteNumber(rawValue, 0);
    }

    if (rawValue && typeof rawValue === "object") {
        return toFiniteNumber(
            rawValue.minWalletBalance ?? rawValue.minimumWalletBalance ?? rawValue.amount ?? rawValue.value,
            0,
        );
    }

    return 0;
};

const assertDriverHasEnoughCashWalletBalance = async (driverId, booking, client = prisma, isMerchantOwned = false) => {
    if (!booking || String(booking.paymentMethod || "").toUpperCase() !== "CASH") {
        return returnFormatter(true, "", { enabled: true });
    }

    const cashPaymentEnabled = await assertPaymentMethodEnabled("CASH", paymentMethodDisabledMessage);
    if (!cashPaymentEnabled.status) {
        return cashPaymentEnabled;
    }

    // For Merchant-Owned fleet drivers: Check accumulated pending floating cash instead of personal wallet
    if (isMerchantOwned) {
        const cashBookings = await client.booking.findMany({
            where: {
                driverId,
                status: "COMPLETED",
                paymentMethod: "CASH",
            },
            select: {
                fare: true,
                finalFare: true,
            },
        });

        const totalCashCollected = cashBookings.reduce((sum, b) => {
            const fare = Number(b.finalFare ?? b.fare ?? 0);
            return sum + (Number.isFinite(fare) ? fare : 0);
        }, 0);

        const verifiedCollections = await client.merchantCashCollection.findMany({
            where: {
                driverId,
                status: "VERIFIED",
            },
            select: {
                amount: true,
            },
        });

        const totalCashSubmitted = verifiedCollections.reduce((sum, c) => {
            const amt = Number(c.amount || 0);
            return sum + (Number.isFinite(amt) ? amt : 0);
        }, 0);

        const pendingFloatingCash = Math.max(totalCashCollected - totalCashSubmitted, 0);
        const MAX_FLOATING_CASH_LIMIT = 1500;

        if (pendingFloatingCash >= MAX_FLOATING_CASH_LIMIT) {
            return returnFormatter(
                false,
                `Cannot accept cash ride: pending floating cash (₹${pendingFloatingCash.toFixed(2)}) has reached the overdue limit of ₹${MAX_FLOATING_CASH_LIMIT}. Please deposit collected cash at the merchant desk.`,
                {
                    isMerchantOwned: true,
                    pendingFloatingCash,
                    maxFloatingCashLimit: MAX_FLOATING_CASH_LIMIT,
                    status: "OVERDUE",
                },
            );
        }

        return returnFormatter(true, "", {
            enabled: true,
            isMerchantOwned: true,
            pendingFloatingCash,
            maxFloatingCashLimit: MAX_FLOATING_CASH_LIMIT,
        });
    }

    // For Gig / Independent drivers: Check minimum wallet balance
    const minimumWalletBalance = await getCashRideMinimumWalletBalance(client);
    if (minimumWalletBalance <= 0) {
        return returnFormatter(true, "", { enabled: true, minimumWalletBalance });
    }

    const wallet = await client.wallet.findUnique({
        where: { userId: driverId },
        select: {
            balance: true,
        },
    });

    const walletBalance = toFiniteNumber(wallet?.balance, 0);

    if (walletBalance < minimumWalletBalance) {
        return returnFormatter(false, driverCashRideWalletBalanceInsufficientMessage, {
            walletBalance,
            minimumWalletBalance,
        });
    }

    return returnFormatter(true, "", {
        enabled: true,
        walletBalance,
        minimumWalletBalance,
    });
};

export const getAllDriverBookingRequestsHelper = async (driverId, mode) => {
    try {
        const validation = await validateDriverContext(driverId);

        if (!validation.status) {
            return validation;
        }

        const bookingRequests = await prisma.bookingRequest.findMany(
            getAllDriverBookingRequestsFormatter(driverId, mode),
        );
        const normalizedBookingRequests =
            mode === "scheduled"
                ? [...bookingRequests].sort((left, right) => {
                      const leftTime = new Date(left.booking?.scheduledAt || left.createdAt).getTime();
                      const rightTime = new Date(right.booking?.scheduledAt || right.createdAt).getTime();
                      return leftTime - rightTime;
                  })
                : bookingRequests;

        return returnFormatter(
            true,
            driverBookingRequestsFetchedSuccessMessage,
            await driverBookingRequestListResponseFormatter(normalizedBookingRequests),
        );
    } catch (error) {
        console.error("getAllDriverBookingRequestsHelper error :", error);
        return returnFormatter(false, bookingRequestFetchFailedMessage, error);
    }
};

export const getDriverBookingRequestByIdHelper = async (id, driverId) => {
    try {
        const validation = await validateDriverContext(driverId);

        if (!validation.status) {
            return validation;
        }

        if (!id) {
            return returnFormatter(false, bookingRequestIdRequiredMessage, null);
        }

        const bookingRequest = await prisma.bookingRequest.findFirst(
            getDriverBookingRequestByIdFormatter(id, driverId),
        );

        if (!bookingRequest) {
            return returnFormatter(false, bookingRequestNotFoundMessage, null);
        }

        if (isBookingRequestExpired(bookingRequest)) {
            return returnFormatter(false, bookingRequestNotFoundMessage, null);
        }

        return returnFormatter(
            true,
            driverBookingRequestFetchedSuccessMessage,
            await driverBookingRequestResponseFormatter(bookingRequest),
        );
    } catch (error) {
        console.error("getDriverBookingRequestByIdHelper error :", error);
        return returnFormatter(false, bookingRequestFetchFailedMessage, error);
    }
};

export const acceptDriverBookingRequestHelper = async (id, driverId) => {
    try {
        const featureCheck = await assertDriverBookingActionsEnabled();
        if (!featureCheck.status) {
            return featureCheck;
        }

        const validation = await validateDriverContext(driverId);

        if (!validation.status) {
            return validation;
        }

        if (!id) {
            return returnFormatter(false, bookingRequestIdRequiredMessage, null);
        }

        const driver = validation.data;

        if (!driver.isOnline) {
            return returnFormatter(false, driverMustBeOnlineMessage, null);
        }

        if (!driver.vehicleId) {
            return returnFormatter(false, driverNotAvailableForBookingMessage, null);
        }

        const bookingRequest = await prisma.bookingRequest.findFirst(
            getDriverBookingRequestByIdFormatter(id, driverId),
        );

        if (!bookingRequest) {
            return returnFormatter(false, bookingRequestNotFoundMessage, null);
        }

        if (isBookingRequestExpired(bookingRequest)) {
            return returnFormatter(false, bookingRequestAlreadyRespondedMessage, null);
        }

        if (!["SENT", "PENDING"].includes(bookingRequest.status)) {
            return returnFormatter(false, bookingRequestAlreadyRespondedMessage, null);
        }

        if (!bookingRequest.booking) {
            return returnFormatter(false, bookingRequestNotFoundMessage, null);
        }

        if (!["SEARCHING", "WAITING", "SCHEDULED", "SCHEDULED_CONFIRMED"].includes(bookingRequest.booking.status)) {
            return returnFormatter(false, bookingNotEligibleForAcceptMessage, null);
        }

        if (bookingRequest.booking.driverId && bookingRequest.booking.driverId !== driverId) {
            return returnFormatter(false, bookingAlreadyAssignedMessage, null);
        }

        if (bookingRequest.booking.merchantId && bookingRequest.booking.merchantId !== driver.user?.merchantId) {
            return returnFormatter(false, "Not authorized to accept this booking due to merchant mismatch.", null);
        }

        const backToBackEnabled = await isPlatformFeatureEnabled("driver.back_to_back_trips");
        const initialBlockingMap = await getDispatchBlockingBookingsByDriverId([driverId], prisma);
        const initialAvailabilityEval = evaluateDriverBackToBackEligibility({
            driver,
            blockingBookings: initialBlockingMap.get(driverId) || [],
            now: new Date(),
            backToBackEnabled,
            targetBooking: bookingRequest.booking,
        });

        if (!initialAvailabilityEval.eligible) {
            return returnFormatter(false, driverNotAvailableForBookingMessage, null);
        }

        const cashBalanceCheck = await assertDriverHasEnoughCashWalletBalance(
            driverId,
            bookingRequest.booking,
            prisma,
            Boolean(driver.isMerchantOwned),
        );
        if (!cashBalanceCheck.status) {
            return cashBalanceCheck;
        }

        const acceptedRequestResult = await prisma.$transaction(async (tx) => {
            const freshRequest = await tx.bookingRequest.findFirst({
                where: {
                    id,
                    driverId,
                },
                include: {
                    booking: true,
                },
            });

            if (!freshRequest) {
                throw new Error(bookingRequestNotFoundMessage);
            }

            if (!["SENT", "PENDING"].includes(freshRequest.status)) {
                throw new Error(bookingRequestAlreadyRespondedMessage);
            }

            if (!freshRequest.booking) {
                throw new Error(bookingRequestNotFoundMessage);
            }

            if (!["SEARCHING", "WAITING", "SCHEDULED", "SCHEDULED_CONFIRMED"].includes(freshRequest.booking.status)) {
                throw new Error(bookingNotEligibleForAcceptMessage);
            }

            if (freshRequest.booking.driverId && freshRequest.booking.driverId !== driverId) {
                throw new Error(bookingAlreadyAssignedMessage);
            }

            if (freshRequest.booking.merchantId && freshRequest.booking.merchantId !== driver.user?.merchantId) {
                throw new Error("Not authorized to accept this booking due to merchant mismatch.");
            }

            const txDriverProfile = await tx.driverProfile.findUnique({
                where: { driverId },
                select: {
                    driverId: true,
                    isOnline: true,
                    isAvailable: true,
                    vehicleId: true,
                    setting: { select: { backToBackTrips: true } },
                },
            });
            const txBlockingMap = await getDispatchBlockingBookingsByDriverId([driverId], tx);
            const txAvailabilityEval = evaluateDriverBackToBackEligibility({
                driver: txDriverProfile,
                blockingBookings: txBlockingMap.get(driverId) || [],
                now: new Date(),
                backToBackEnabled,
                targetBooking: freshRequest.booking,
            });
            if (!txAvailabilityEval.eligible || !txDriverProfile?.isOnline || !txDriverProfile?.vehicleId) {
                throw new Error(driverNotAvailableForBookingMessage);
            }

            const freshCashBalanceCheck = await assertDriverHasEnoughCashWalletBalance(
                driverId,
                freshRequest.booking,
                tx,
                Boolean(driver.isMerchantOwned),
            );

            if (!freshCashBalanceCheck.status) {
                const error = new Error(freshCashBalanceCheck.message);
                error.details = freshCashBalanceCheck.data || null;
                throw error;
            }

            await tx.bookingRequest.update({
                where: {
                    id,
                },
                data: {
                    status: "ACCEPTED",
                },
            });

            await tx.bookingRequest.updateMany({
                where: {
                    bookingId: freshRequest.bookingId,
                    id: {
                        not: id,
                    },
                    status: {
                        in: ["SENT", "PENDING"],
                    },
                },
                data: {
                    status: "MISSED",
                },
            });

            await tx.booking.update({
                where: {
                    bookingId: freshRequest.bookingId,
                },
                data: {
                    driverId,
                    vehicleId: driver.vehicleId,
                    status: freshRequest.booking.isScheduled ? "SCHEDULED_CONFIRMED" : "ACCEPTED",
                    acceptedAt: new Date(),
                },
            });

            await syncDriverAvailability(driverId, tx);

            const finalRequest = await tx.bookingRequest.findFirst(
                getDriverBookingRequestByIdFormatter(id, driverId),
            );

            return {
                finalRequest,
                isBackToBackQueued: Boolean(txAvailabilityEval.anchorBooking),
                activeBookingId: txAvailabilityEval.anchorBooking?.bookingId || null,
            };
        });

        const isBackToBackQueued = Boolean(acceptedRequestResult.isBackToBackQueued);
        const acceptedRequest = acceptedRequestResult.finalRequest;

        await createBookingStatusLogHelper({
            bookingId: acceptedRequest.bookingId,
            status: acceptedRequest.booking?.status || "ACCEPTED",
            title: DRIVER_ACCEPTED_TITLE,
            description: DRIVER_ACCEPTED_DESCRIPTION,
            source: "DRIVER",
        });

        const acceptedPayload = await driverBookingRequestResponseFormatter(acceptedRequest);
        realtimeService.emitToDriver(driverId, "driver.request.updated", {
            ...acceptedPayload,
            isBackToBackQueued,
        });
        realtimeService.emitToPassenger(acceptedRequest.booking.passengerId, "booking.driver_assigned", {
            bookingId: acceptedRequest.bookingId,
            bookingType: acceptedRequest.booking.bookingType,
            driverId,
            requestId: acceptedRequest.id,
            status: acceptedRequest.booking?.status || "ACCEPTED",
            isBackToBackQueued,
        });
        realtimeService.emitToBooking(acceptedRequest.bookingId, "driver.request.accepted", {
            bookingId: acceptedRequest.bookingId,
            driverId,
            requestId: acceptedRequest.id,
            isBackToBackQueued,
        });

        console.log(`[NotificationTrigger: DriverAssigned] Notifying passenger ${acceptedRequest.booking.passengerId} for booking ${acceptedRequest.bookingId}`);
        await sendPushNotification(
            acceptedRequest.booking.passengerId,
            roleEnum.PASSENGER,
            "Driver Assigned",
            isBackToBackQueued
                ? "A driver has accepted your ride and will head to you right after completing their current trip."
                : "Your booking has been accepted by a driver.",
            {
                type: "booking.driver_assigned",
                bookingId: acceptedRequest.bookingId,
                driverId,
                isBackToBackQueued: String(isBackToBackQueued),
            },
        ).then((res) => {
            console.log(`[NotificationTrigger: DriverAssigned] Push dispatch for passenger ${acceptedRequest.booking.passengerId}:`, res?.sent ? 'SENT' : `NOT_SENT (${res?.reason || res?.error})`);
        }).catch((err) => {
            console.error(`[NotificationTrigger: DriverAssigned] Error sending to passenger ${acceptedRequest.booking.passengerId}:`, err?.message);
        });

        const otherRequests = await prisma.bookingRequest.findMany({
            where: {
                bookingId: acceptedRequest.bookingId,
                id: {
                    not: acceptedRequest.id,
                },
            },
            select: {
                driverId: true,
            },
        });

        otherRequests.forEach((request) => {
            realtimeService.emitToDriver(request.driverId, "driver.request.removed", {
                bookingId: acceptedRequest.bookingId,
                requestId: acceptedRequest.id,
                reason: "ACCEPTED_BY_OTHER_DRIVER",
            });
        });

        return returnFormatter(
            true,
            driverBookingRequestAcceptedSuccessMessage,
            acceptedPayload,
        );
    } catch (error) {
        console.error("acceptDriverBookingRequestHelper error :", error);

        if (
            error.message === bookingRequestNotFoundMessage ||
            error.message === bookingRequestAlreadyRespondedMessage ||
            error.message === bookingAlreadyAssignedMessage ||
            error.message === bookingNotEligibleForAcceptMessage ||
            error.message === driverNotAvailableForBookingMessage ||
            error.message === driverCashRideWalletBalanceInsufficientMessage
        ) {
            return returnFormatter(false, error.message, error.details || null);
        }

        return returnFormatter(false, bookingRequestAcceptFailedMessage, error);
    }
};

export const rejectDriverBookingRequestHelper = async (id, driverId) => {
    try {
        const featureCheck = await assertDriverBookingActionsEnabled();
        if (!featureCheck.status) {
            return featureCheck;
        }

        const validation = await validateDriverContext(driverId);

        if (!validation.status) {
            return validation;
        }

        if (!id) {
            return returnFormatter(false, bookingRequestIdRequiredMessage, null);
        }

        const bookingRequest = await prisma.bookingRequest.findFirst(
            getDriverBookingRequestByIdFormatter(id, driverId),
        );

        if (!bookingRequest) {
            return returnFormatter(false, bookingRequestNotFoundMessage, null);
        }

        if (isBookingRequestExpired(bookingRequest)) {
            return returnFormatter(false, bookingRequestAlreadyRespondedMessage, null);
        }

        if (!["SENT", "PENDING"].includes(bookingRequest.status)) {
            return returnFormatter(false, bookingRequestAlreadyRespondedMessage, null);
        }

        const driver = validation.data;
        if (bookingRequest.booking.merchantId && bookingRequest.booking.merchantId !== driver.user?.merchantId) {
            return returnFormatter(false, "Not authorized to reject this booking due to merchant mismatch.", null);
        }

        const updatedRequest = await prisma.bookingRequest.update({
            where: {
                id,
            },
            data: {
                status: "DECLINED",
            },
            include: driverBookingRequestIncludeFormatter(),
        });

        await createBookingStatusLogHelper({
            bookingId: updatedRequest.bookingId,
            status: updatedRequest.booking?.status || "SEARCHING",
            title: DRIVER_REJECTED_TITLE,
            description: DRIVER_REJECTED_DESCRIPTION,
            source: "DRIVER",
        });

        realtimeService.emitToDriver(driverId, "driver.request.removed", {
            bookingId: updatedRequest.bookingId,
            requestId: updatedRequest.id,
            reason: "DECLINED",
        });

        const activeRequestsLeft = await countActiveBookingRequests(updatedRequest.bookingId);

        if (!activeRequestsLeft && !updatedRequest.booking?.driverId) {
            await dispatchBookingToDrivers(updatedRequest.bookingId, {
                force: Boolean(updatedRequest.booking?.isScheduled),
            });
        }

        return returnFormatter(
            true,
            driverBookingRequestRejectedSuccessMessage,
            await driverBookingRequestResponseFormatter(updatedRequest),
        );
    } catch (error) {
        console.error("rejectDriverBookingRequestHelper error :", error);
        return returnFormatter(false, bookingRequestRejectFailedMessage, error);
    }
};

