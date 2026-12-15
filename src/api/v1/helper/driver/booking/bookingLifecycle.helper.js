
import prisma from "../../../config/db.js";
import { toRound2 } from "../../../utils/currency.js";
import { returnFormatter } from "../../../formatters/common.formatter.js";
import { validateDriverContext } from "../common/driverContext.helper.js";
import realtimeService from "../../../services/realtime.service.js";
import { sendPushNotification } from "../../../services/pushNotification.service.js";
import { Role as roleEnum } from "@prisma/client";
import {
    initTripTracking,
    getTripTrackingMetadata,
    clearTripTracking,
} from "../../../services/tripDistanceTracker.service.js";
import {
    getReverseGeocode,
    getGoogleDrivingDistanceAndDuration,
    haversineDistance,
} from "../../../utils/geospatial.js";

import {
    getDriverBookingLifecycleByIdFormatter,
    driverBookingLifecycleResponseFormatter,
    driverBookingLifecycleIncludeFormatter,
} from "../../../formatters/driver/booking/bookingLifecycle.formatter.js";

import { createBookingStatusLogHelper } from "../../user/ride/rideTimeline.helper.js";
import { recordDriverReferralProgressHelper } from "../referral/driverReferral.helper.js";
import { recordReferralProgress } from "../../common/referral/referral.helper.js";
import { awardMilestoneRewards } from "../../common/milestone/milestone.helper.js";
import { markRewardRedemptionAppliedForBooking } from "../../common/reward/reward.helper.js";
import { dispatchBookingToDrivers } from "../../common/dispatch/bookingDispatch.helper.js";
import { syncDriverAvailability } from "../../common/dispatch/driverMatcher.helper.js";
import { buildBookingCancellationPayload } from "../../common/bookingCancellation.helper.js";
import { settleBookingCommission } from "../../common/settlement/platformSettlement.helper.js";
import { ensureRideInvoiceForBooking } from "../../common/invoice/rideInvoice.helper.js";
import { assertPlatformFeatureEnabled } from "../../common/platformFeature.helper.js";
import { settlePassengerPendingCancellationFees } from "../../user/booking/unifiedBooking.helper.js";

import {
    bookingIdRequiredMessage,
    driverBookingNotFoundMessage,

    driverBookingArrivedSuccessMessage,
    driverBookingStartedSuccessMessage,
    driverBookingReturnStartedSuccessMessage,
    driverBookingCompletedSuccessMessage,
    driverBookingCancelledSuccessMessage,
    driverBookingNoShowSuccessMessage,
    driverCashRideCollectionSuccessMessage,
    driverCashRideCollectionFailedMessage,
    driverCashRideCollectionOnlyMessage,
    driverCashRideCollectionAfterCompleteMessage,
    driverCashRideCollectionInProgressMessage,

    rideOtpRequiredMessage,
    invalidRideOtpMessage,

    bookingNotEligibleForArrivedMessage,
    bookingNotEligibleForStartMessage,
    bookingNotEligibleForReturnStartMessage,
    bookingNotEligibleForCompleteMessage,
    bookingNotEligibleForCancelMessage,
    bookingNotEligibleForNoShowMessage,
    cancelReasonRequiredMessage,
    cancelNoteRequiredMessage,
    driverBookingActionsDisabledMessage,

    driverBookingArrivedFailedMessage,
    driverBookingStartFailedMessage,
    driverBookingReturnStartFailedMessage,
    driverBookingCompleteFailedMessage,
    driverBookingCancelFailedMessage,
    driverBookingNoShowFailedMessage,
    bookingArrivedTooEarlyForScheduledRideMessage,

    parcelPickupPaymentPendingMessage,
    driverParcelPayAtSwitchedSuccessMessage,
    driverParcelPayAtAlreadyDropMessage,
    driverParcelPayAtSwitchOnlyParcelMessage,
    driverParcelPayAtSwitchOnlyCashMessage,
    driverParcelPayAtSwitchAlreadyPaidMessage,
    driverParcelPayAtSwitchInvalidStatusMessage,
    driverParcelPayAtSwitchFailedMessage,
} from "../../../constants/driverMessage.constant.js";
import { driverCancellationReasons } from "../../../constants/driverCancellationReason.constant.js";
import { getScheduledDriverActionWindowStart } from "../../common/dispatch/driverRequestPayload.helper.js";

const DRIVER_ARRIVED_TITLE = "Driver arrived";
const DRIVER_ARRIVED_DESCRIPTION = "Your driver has arrived at the pickup location.";
const TRIP_STARTED_TITLE = "Trip started";
const TRIP_STARTED_DESCRIPTION = "Your trip has started.";
const RETURN_TRIP_STARTED_TITLE = "Return trip started";
const RETURN_TRIP_STARTED_DESCRIPTION = "Your return trip has started.";
const TRIP_COMPLETED_TITLE = "Trip completed";
const TRIP_COMPLETED_DESCRIPTION = "Your trip has been completed successfully.";
const DRIVER_CANCELLED_TITLE = "Driver cancelled ride";
const buildDriverCancelledDescription = (cancellationReason) =>
    `Driver cancelled before trip start. Reason: ${cancellationReason}`;
const PASSENGER_NO_SHOW_TITLE = "Passenger no-show";
const PASSENGER_NO_SHOW_DESCRIPTION = "Driver marked the passenger as no-show after arriving at pickup.";
const CASH_PAYMENT_COLLECTED_TITLE = "Cash payment collected";
const CASH_PAYMENT_COLLECTED_DESCRIPTION = "Cash payment for this ride has been collected.";
const getBookingRideOtp = (booking) => booking?.startOtp || booking?.passenger?.rideOtp || null;
const assertDriverBookingActionsEnabled = () =>
    assertPlatformFeatureEnabled("driver.booking_actions", driverBookingActionsDisabledMessage, true);
const isScheduledArrivalWindowOpen = (booking, now = new Date()) => {
    if (!booking?.isScheduled || !booking?.scheduledAt) {
        return true;
    }

    const actionWindowStart = getScheduledDriverActionWindowStart(booking.scheduledAt);
    if (!actionWindowStart) {
        return true;
    }

    return now.getTime() >= actionWindowStart.getTime();
};

const getDriverBookingById = async (bookingId, driverId, tx = prisma) => {
    return tx.booking.findFirst(
        getDriverBookingLifecycleByIdFormatter(bookingId, driverId),
    );
};

const isCashPaymentBooking = (booking) => String(booking?.paymentMethod || "").toUpperCase() === "CASH";

const hasOtherOngoingDriverTrip = async (driverId, currentBookingId, tx = prisma) => {
    if (!driverId || !currentBookingId) return false;
    const conflict = await tx.booking.findFirst({
        where: {
            driverId,
            bookingId: { not: currentBookingId },
            status: { in: ["ARRIVED", "IN_PROGRESS"] },
        },
        select: { bookingId: true },
    });
    return Boolean(conflict);
};

const emitQueuedBookingPromotionIfAny = async (driverId) => {
    if (!driverId) return null;
    try {
        const queuedBooking = await prisma.booking.findFirst({
            where: {
                driverId,
                status: "ACCEPTED",
                isScheduled: false,
            },
            orderBy: { acceptedAt: "asc" },
            include: driverBookingLifecycleIncludeFormatter(),
        });
        if (!queuedBooking) return null;

        const formatted = driverBookingLifecycleResponseFormatter(queuedBooking);
        realtimeService.emitToDriver(driverId, "driver.booking.queued_activated", formatted);
        if (queuedBooking.passengerId) {
            realtimeService.emitToPassenger(queuedBooking.passengerId, "booking.driver_heading_to_pickup", {
                bookingId: queuedBooking.bookingId,
                bookingType: queuedBooking.bookingType,
                driverId,
                status: queuedBooking.status,
            });
        }
        return formatted;
    } catch (err) {
        console.error("emitQueuedBookingPromotionIfAny error:", err?.message || err);
        return null;
    }
};

const DRIVER_CANCELLATION_REASON_CODES = new Set(
    driverCancellationReasons.map((reason) => reason.code),
);

const normalizeDriverCancelPayload = (payload) => {
    if (typeof payload === "string") {
        return {
            reason: payload.trim(),
            note: null,
        };
    }

    return {
        reason: String(payload?.reason || payload?.cancelReason || payload?.cancellationReason || "").trim(),
        note: payload?.note ? String(payload.note).trim() : null,
    };
};

export const markDriverBookingArrivedHelper = async (bookingId, driverId) => {
    try {
        if (!bookingId) {
            return returnFormatter(false, bookingIdRequiredMessage, null);
        }

        const featureCheck = await assertDriverBookingActionsEnabled();
        if (!featureCheck.status) {
            return featureCheck;
        }

        const validation = await validateDriverContext(driverId);
        if (!validation.status) {
            return validation;
        }

        const booking = await getDriverBookingById(bookingId, driverId);

        if (!booking) {
            return returnFormatter(false, driverBookingNotFoundMessage, null);
        }

        if (!["ACCEPTED", "SCHEDULED_CONFIRMED"].includes(booking.status)) {
            return returnFormatter(false, bookingNotEligibleForArrivedMessage, null);
        }

        if (!isScheduledArrivalWindowOpen(booking)) {
            return returnFormatter(false, bookingArrivedTooEarlyForScheduledRideMessage, null);
        }

        if (await hasOtherOngoingDriverTrip(driverId, bookingId)) {
            return returnFormatter(false, "Please complete your current ongoing trip before arriving at the next pickup.", null);
        }

        const updatedBooking = await prisma.booking.update({
            where: {
                bookingId: bookingId,
            },
            data: {
                status: "ARRIVED",
            },
            include: driverBookingLifecycleIncludeFormatter(),
        });

        await createBookingStatusLogHelper({
            bookingId,
            status: "ARRIVED",
            title: DRIVER_ARRIVED_TITLE,
            description: DRIVER_ARRIVED_DESCRIPTION,
            source: "DRIVER",
        });

        realtimeService.emitToDriver(driverId, "driver.booking.updated", {
            bookingId,
            status: "ARRIVED",
        });
        realtimeService.emitToPassenger(updatedBooking.passengerId, "booking.driver_arrived", {
            bookingId,
            bookingType: updatedBooking.bookingType,
            status: "ARRIVED",
        });
        realtimeService.emitToBooking(bookingId, "booking.driver_arrived", {
            bookingId,
            status: "ARRIVED",
        });

        console.log(`[NotificationTrigger: DriverArrived] Notifying passenger ${updatedBooking.passengerId} for booking ${bookingId}`);
        await sendPushNotification(
            updatedBooking.passengerId,
            roleEnum.PASSENGER,
            "Driver Arrived",
            "Your driver has arrived at the pickup point.",
            {
                type: "booking.driver_arrived",
                bookingId,
            },
        ).then((res) => {
            console.log(`[NotificationTrigger: DriverArrived] Push dispatch for passenger ${updatedBooking.passengerId}:`, res?.sent ? 'SENT' : `NOT_SENT (${res?.reason || res?.error})`);
        }).catch((err) => {
            console.error(`[NotificationTrigger: DriverArrived] Error sending to passenger ${updatedBooking.passengerId}:`, err?.message);
        });

        return returnFormatter(
            true,
            driverBookingArrivedSuccessMessage,
            driverBookingLifecycleResponseFormatter(updatedBooking),
        );
    } catch (error) {
        console.error("markDriverBookingArrivedHelper error :", error);
        return returnFormatter(false, driverBookingArrivedFailedMessage, error);
    }
};

export const startDriverBookingHelper = async (bookingId, driverId, rideOtp) => {
    try {
        if (!bookingId) {
            return returnFormatter(false, bookingIdRequiredMessage, null);
        }

        const featureCheck = await assertDriverBookingActionsEnabled();
        if (!featureCheck.status) {
            return featureCheck;
        }

        const validation = await validateDriverContext(driverId);
        if (!validation.status) {
            return validation;
        }

        const booking = await getDriverBookingById(bookingId, driverId);

        if (!booking) {
            return returnFormatter(false, driverBookingNotFoundMessage, null);
        }

        if (booking.status !== "ARRIVED") {
            return returnFormatter(false, bookingNotEligibleForStartMessage, null);
        }

        if (await hasOtherOngoingDriverTrip(driverId, bookingId)) {
            return returnFormatter(false, "Please complete your current ongoing trip before starting the next ride.", null);
        }

        const isParcel = booking.bookingType === "PARCEL";
        const isParcelPickupUnpaid =
            isParcel &&
            String(booking.parcelDetail?.payAt || "").toUpperCase() === "PICKUP" &&
            booking.paymentStatus !== "PAID" &&
            booking.cashCollectionStatus !== "SETTLED";

        if (isParcelPickupUnpaid) {
            return returnFormatter(false, parcelPickupPaymentPendingMessage, null);
        }

        const bookingRideOtp = getBookingRideOtp(booking);

        if (bookingRideOtp) {
            if (!rideOtp) {
                return returnFormatter(false, rideOtpRequiredMessage, null);
            }
            if (String(bookingRideOtp).trim() !== String(rideOtp).trim()) {
                return returnFormatter(false, invalidRideOtpMessage, null);
            }
        }

        const updatedBooking = await prisma.booking.update({
            where: {
                bookingId: bookingId,
            },
            data: {
                status: "IN_PROGRESS",
                startedAt: new Date(),
            },
            include: driverBookingLifecycleIncludeFormatter(),
        });

        await createBookingStatusLogHelper({
            bookingId,
            status: "IN_PROGRESS",
            title: TRIP_STARTED_TITLE,
            description: TRIP_STARTED_DESCRIPTION,
            source: "DRIVER",
        });

        initializeBookingTripTracking(bookingId, updatedBooking || booking, driverId).catch((err) =>
            console.error("[StartBooking:InitTrackingError]:", err.message)
        );

        realtimeService.emitToDriver(driverId, "driver.booking.updated", {
            bookingId,
            status: "IN_PROGRESS",
        });
        realtimeService.emitToPassenger(updatedBooking.passengerId, "booking.trip_started", {
            bookingId,
            bookingType: updatedBooking.bookingType,
            status: "IN_PROGRESS",
        });
        realtimeService.emitToBooking(bookingId, "booking.trip_started", {
            bookingId,
            status: "IN_PROGRESS",
        });

        if (updatedBooking.passengerId) {
            console.log(`[NotificationTrigger: TripStarted] Notifying passenger ${updatedBooking.passengerId} for booking ${bookingId}`);
            sendPushNotification(
                updatedBooking.passengerId,
                roleEnum.PASSENGER,
                "Trip Started",
                "Your trip has started.",
                {
                    type: "booking.trip_started",
                    bookingId,
                },
            ).then((res) => {
                console.log(`[NotificationTrigger: TripStarted] Push dispatch for passenger ${updatedBooking.passengerId}:`, res?.sent ? 'SENT' : `NOT_SENT (${res?.reason || res?.error})`);
            }).catch((err) => console.error(`[NotificationTrigger: TripStarted] Error sending to passenger ${updatedBooking.passengerId}:`, err?.message));
        }

        return returnFormatter(
            true,
            driverBookingStartedSuccessMessage,
            driverBookingLifecycleResponseFormatter(updatedBooking),
        );
    } catch (error) {
        console.error("startDriverBookingHelper error :", error);
        return returnFormatter(false, driverBookingStartFailedMessage, error);
    }
};

export const startDriverReturnTripHelper = async (bookingId, driverId) => {
    try {
        if (!bookingId) {
            return returnFormatter(false, bookingIdRequiredMessage, null);
        }

        const featureCheck = await assertDriverBookingActionsEnabled();
        if (!featureCheck.status) {
            return featureCheck;
        }

        const validation = await validateDriverContext(driverId);
        if (!validation.status) {
            return validation;
        }

        const booking = await getDriverBookingById(bookingId, driverId);

        if (!booking) {
            return returnFormatter(false, driverBookingNotFoundMessage, null);
        }

        if (booking.bookingType !== "OUTSTATION" || !booking.isRoundTrip || booking.status !== "IN_PROGRESS") {
            return returnFormatter(false, bookingNotEligibleForReturnStartMessage, null);
        }

        if (booking.outstationRideDetail?.isPaused) {
            return returnFormatter(
                false,
                "Cannot start return trip while the ride is paused by the passenger. Please wait for the ride to be resumed.",
                null
            );
        }

        const updatedBooking = await prisma.$transaction(async (tx) => {
            const bookingUpdate = await tx.booking.update({
                where: {
                    bookingId: bookingId,
                },
                data: {
                    status: "IN_PROGRESS",
                },
                include: {
                    passenger: true,
                    vehicleCategory: true,
                    promoCode: true,
                    vehicle: true,
                    outstationRideDetail: true,
                },
            });

            await tx.outstationRideDetail.update({
                where: {
                    bookingId,
                },
                data: {
                    currentStage: "RETURN_IN_PROGRESS",
                },
            });

            return bookingUpdate;
        });

        await createBookingStatusLogHelper({
            bookingId,
            status: "RETURN_IN_PROGRESS",
            title: RETURN_TRIP_STARTED_TITLE,
            description: RETURN_TRIP_STARTED_DESCRIPTION,
            source: "DRIVER",
        });

        realtimeService.emitToDriver(driverId, "driver.booking.updated", {
            bookingId,
            status: "RETURN_IN_PROGRESS",
        });
        realtimeService.emitToPassenger(updatedBooking.passengerId, "booking.return_trip_started", {
            bookingId,
            bookingType: updatedBooking.bookingType,
            status: "RETURN_IN_PROGRESS",
        });
        realtimeService.emitToBooking(bookingId, "booking.return_trip_started", {
            bookingId,
            status: "RETURN_IN_PROGRESS",
        });

        if (updatedBooking.passengerId) {
            console.log(`[NotificationTrigger: ReturnTripStarted] Notifying passenger ${updatedBooking.passengerId} for booking ${bookingId}`);
            sendPushNotification(
                updatedBooking.passengerId,
                roleEnum.PASSENGER,
                "Return Trip Started",
                "Your return trip has started.",
                {
                    type: "booking.return_trip_started",
                    bookingId,
                },
            ).then((res) => {
                console.log(`[NotificationTrigger: ReturnTripStarted] Push dispatch for passenger ${updatedBooking.passengerId}:`, res?.sent ? 'SENT' : `NOT_SENT (${res?.reason || res?.error})`);
            }).catch((err) => console.error(`[NotificationTrigger: ReturnTripStarted] Error sending to passenger ${updatedBooking.passengerId}:`, err?.message));
        }

        return returnFormatter(
            true,
            driverBookingReturnStartedSuccessMessage,
            driverBookingLifecycleResponseFormatter(updatedBooking),
        );
    } catch (error) {
        console.error("startDriverReturnTripHelper error :", error);
        return returnFormatter(false, driverBookingReturnStartFailedMessage, error);
    }
};

/**
 * Initializes server distance tracking at trip start using the driver's current coordinates
 * (or booking pickup coordinates as fallback) so stationary rides report 0 km accurately.
 */
export const initializeBookingTripTracking = async (bookingId, booking, driverId = null) => {
    let startLat = null;
    let startLng = null;

    if (driverId) {
        const driverProfile = await prisma.driverProfile.findUnique({
            where: { driverId },
            select: { locationLat: true, locationLong: true },
        }).catch(() => null);

        if (driverProfile?.locationLat !== null && driverProfile?.locationLat !== undefined &&
            driverProfile?.locationLong !== null && driverProfile?.locationLong !== undefined) {
            const parsedLat = Number(driverProfile.locationLat);
            const parsedLng = Number(driverProfile.locationLong);
            if (Number.isFinite(parsedLat) && Number.isFinite(parsedLng)) {
                startLat = parsedLat;
                startLng = parsedLng;
            }
        }
    }

    if (startLat === null || startLng === null) {
        const pickupLat = Number(booking?.pickupLat);
        const pickupLng = Number(booking?.pickupLong);
        if (Number.isFinite(pickupLat) && Number.isFinite(pickupLng)) {
            startLat = pickupLat;
            startLng = pickupLng;
        }
    }

    await initTripTracking(bookingId, {
        latitude: startLat,
        longitude: startLng,
    });
};

export const resolveCompletionDistanceAndDuration = async ({
    booking,
    payload = {},
    completedAt = new Date(),
    dropLat = null,
    dropLong = null,
}) => {
    const tripStartTime = booking.startedAt
        ? new Date(booking.startedAt)
        : (booking.acceptedAt ? new Date(booking.acceptedAt) : completedAt);
    const elapsedMinutes = Math.max(1, Math.round((completedAt.getTime() - tripStartTime.getTime()) / 60000));
    const isRental = String(booking.bookingType || '').toUpperCase() === 'RENTAL';

    const trackingMeta = await getTripTrackingMetadata(booking.bookingId);
    const serverTrackedDistance = trackingMeta ? trackingMeta.totalDistanceKm : null;

    const hasClientDistance =
        payload?.actualDistance !== undefined &&
        payload?.actualDistance !== null &&
        payload?.actualDistance !== "" &&
        !isNaN(Number(payload.actualDistance)) &&
        Number(payload.actualDistance) >= 0;
    const parsedClientDistance = hasClientDistance ? Number(payload.actualDistance) : null;

    let actualDistance = 0;
    let resolved = false;

    if (serverTrackedDistance !== null && serverTrackedDistance !== undefined && Number(serverTrackedDistance) > 0) {
        actualDistance = Number(serverTrackedDistance);
        resolved = true;
        console.log(`[CompleteDriverBooking:Distance] bookingId=${booking.bookingId} used serverTrackedDistance=${actualDistance}km`);
    } else if (hasClientDistance) {
        actualDistance = parsedClientDistance;
        resolved = true;
        console.log(`[CompleteDriverBooking:Distance] bookingId=${booking.bookingId} used client payload.actualDistance=${actualDistance}km`);
    } else if (serverTrackedDistance === 0) {
        actualDistance = 0;
        resolved = true;
        console.log(`[CompleteDriverBooking:Distance] bookingId=${booking.bookingId} used serverTrackedDistance=0km`);
    } else if (Number(booking.actualDistance || 0) > 0) {
        actualDistance = Number(booking.actualDistance);
        resolved = true;
    }

    if (!resolved) {
        if (isRental) {
            const originLat = trackingMeta?.startLat ?? booking.pickupLat;
            const originLng = trackingMeta?.startLng ?? booking.pickupLong;
            if (originLat !== null && originLat !== undefined && originLng !== null && originLng !== undefined &&
                dropLat !== null && dropLong !== null && !isNaN(dropLat) && !isNaN(dropLong)) {
                const directKm = haversineDistance(
                    { latitude: Number(originLat), longitude: Number(originLng) },
                    { latitude: dropLat, longitude: dropLong }
                );
                if (directKm < 0.02) {
                    actualDistance = 0;
                } else {
                    try {
                        const routeData = await getGoogleDrivingDistanceAndDuration(
                            { latitude: Number(originLat), longitude: Number(originLng) },
                            { latitude: dropLat, longitude: dropLong },
                            booking.merchantId || null
                        );
                        actualDistance = Number(routeData?.distance || 0);
                    } catch (e) {
                        actualDistance = directKm;
                    }
                }
            }
        } else {
            const fallbackEstimated = Number(
                booking.estimatedDistance ||
                booking.fareBreakdownSnapshot?.estimatedDistanceKm ||
                booking.fareBreakdownSnapshot?.distanceKm ||
                booking.outstationRideDetail?.estimatedDistanceKm ||
                0
            );
            if (fallbackEstimated > 0) {
                actualDistance = fallbackEstimated;
            } else if (booking.pickupLat && booking.pickupLong && booking.dropLat && booking.dropLong) {
                try {
                    const routeData = await getGoogleDrivingDistanceAndDuration(
                        { latitude: Number(booking.pickupLat), longitude: Number(booking.pickupLong) },
                        { latitude: Number(booking.dropLat), longitude: Number(booking.dropLong) },
                        booking.merchantId || null
                    );
                    actualDistance = Number(routeData?.distance || 0);
                } catch (e) {
                    actualDistance = haversineDistance(
                        { latitude: Number(booking.pickupLat), longitude: Number(booking.pickupLong) },
                        { latitude: Number(booking.dropLat), longitude: Number(booking.dropLong) }
                    );
                }
            }
        }
    }

    return {
        elapsedMinutes,
        actualDistance: toRound2(actualDistance),
    };
};

export const buildCompletedFareBreakdownSnapshot = (baseSnapInput, booking, { actualDistance, elapsedMinutes }) => {
    const snap = typeof baseSnapInput === "object" && baseSnapInput !== null
        ? { ...baseSnapInput }
        : {};

    const preEstDist = Number(
        snap.estimatedDistanceKm
        ?? booking.estimatedDistance
        ?? snap.distanceKm
        ?? booking.outstationRideDetail?.estimatedDistanceKm
        ?? 0
    );
    if (preEstDist > 0) {
        snap.estimatedDistanceKm = toRound2(preEstDist);
    }

    const preEstDur = snap.estimatedDuration
        ?? snap.estimatedDurationMin
        ?? snap.durationMin
        ?? (booking.bookingDuration !== null && booking.bookingDuration !== undefined ? Number(booking.bookingDuration) : null);
    if (preEstDur !== null && preEstDur !== undefined && Number(preEstDur) > 0) {
        const roundedEstDur = Math.round(Number(preEstDur));
        snap.estimatedDuration = roundedEstDur;
        snap.estimatedDurationMin = roundedEstDur;
    }

    snap.actualDistance = actualDistance;
    snap.actualDistanceKm = actualDistance;
    snap.actualDuration = elapsedMinutes;
    snap.actualDurationMin = elapsedMinutes;
    snap.actualDurationMinutes = elapsedMinutes;

    return snap;
};

export const completeDriverBookingHelper = async (bookingId, driverId, payload = {}) => {
    try {
        if (!bookingId) {
            return returnFormatter(false, bookingIdRequiredMessage, null);
        }

        const featureCheck = await assertDriverBookingActionsEnabled();
        if (!featureCheck.status) {
            return featureCheck;
        }

        const validation = await validateDriverContext(driverId);
        if (!validation.status) {
            return validation;
        }

        const booking = await getDriverBookingById(bookingId, driverId);

        if (!booking) {
            return returnFormatter(false, driverBookingNotFoundMessage, null);
        }

        if (!["IN_PROGRESS", "RETURN_IN_PROGRESS"].includes(booking.status)) {
            return returnFormatter(false, bookingNotEligibleForCompleteMessage, null);
        }

        if (booking.outstationRideDetail?.isPaused) {
            return returnFormatter(
                false,
                "Cannot complete ride while it is paused by the passenger. Please wait for the ride to be resumed.",
                null
            );
        }

        const pendingStops = await prisma.bookingStop.findMany({
            where: {
                bookingId,
                status: { not: "COMPLETED" },
            },
            orderBy: { stopOrder: "asc" },
        });

        if (pendingStops.length > 0) {
            return returnFormatter(
                false,
                `Cannot complete ride while Stop ${pendingStops[0].stopOrder} (${pendingStops[0].address}) is not completed yet. Please complete all intermediate stops first.`,
                { pendingStopOrder: pendingStops[0].stopOrder, pendingStopAddress: pendingStops[0].address }
            );
        }

        const completedAt = new Date();
        const isRental = String(booking.bookingType || '').toUpperCase() === 'RENTAL';

        let dropLat = null;
        let dropLong = null;
        let resolvedDropAddress = booking.dropAddress || null;

        if (isRental) {
            dropLat = payload?.latitude !== undefined && payload?.latitude !== null && payload?.latitude !== ""
                ? Number(payload.latitude)
                : null;
            dropLong = payload?.longitude !== undefined && payload?.longitude !== null && payload?.longitude !== ""
                ? Number(payload.longitude)
                : null;

            if (dropLat === null || dropLong === null || isNaN(dropLat) || isNaN(dropLong)) {
                const driverProfile = await prisma.driverProfile.findUnique({
                    where: { driverId },
                    select: { locationLat: true, locationLong: true },
                });
                if (driverProfile?.locationLat && driverProfile?.locationLong) {
                    dropLat = Number(driverProfile.locationLat);
                    dropLong = Number(driverProfile.locationLong);
                }
            }

            if (dropLat === null || dropLong === null || isNaN(dropLat) || isNaN(dropLong)) {
                dropLat = booking.dropLat !== null && booking.dropLat !== undefined ? Number(booking.dropLat) : null;
                dropLong = booking.dropLong !== null && booking.dropLong !== undefined ? Number(booking.dropLong) : null;
            }

            if (dropLat !== null && dropLong !== null && !isNaN(dropLat) && !isNaN(dropLong)) {
                try {
                    const geoRes = await getReverseGeocode(dropLat, dropLong, booking.merchantId || null);
                    if (geoRes?.formattedAddress) {
                        resolvedDropAddress = geoRes.formattedAddress;
                    } else if (!resolvedDropAddress) {
                        resolvedDropAddress = `${dropLat.toFixed(6)}, ${dropLong.toFixed(6)}`;
                    }
                } catch (e) {
                    console.warn("Reverse geocode failed during rental ride completion:", e.message);
                    if (!resolvedDropAddress) {
                        resolvedDropAddress = `${dropLat.toFixed(6)}, ${dropLong.toFixed(6)}`;
                    }
                }
            }
        } else {
            // For all non-rental services (LOCAL, OUTSTATION, AIRPORT, PARCEL), preserve contracted drop destination
            dropLat = booking.dropLat !== null && booking.dropLat !== undefined ? Number(booking.dropLat) : null;
            dropLong = booking.dropLong !== null && booking.dropLong !== undefined ? Number(booking.dropLong) : null;
            resolvedDropAddress = booking.dropAddress || null;
        }

        const { elapsedMinutes, actualDistance } = await resolveCompletionDistanceAndDuration({
            booking,
            payload,
            completedAt,
            dropLat,
            dropLong,
        });

        let outstationFinalFareUpdate = null;
        if (booking.bookingType === "OUTSTATION") {
            const fb = typeof booking.fareBreakdownSnapshot === "object" && booking.fareBreakdownSnapshot !== null
                ? { ...booking.fareBreakdownSnapshot }
                : {};
            const trackedHaltMinutes = Number(fb.totalHaltMinutes || fb.haltDurationMin || 0);
            const isRoundTrip = Boolean(
                booking.isRoundTrip ||
                String(booking.outstationRideDetail?.tripMode || fb.tripMode || "").toUpperCase() === "ROUND_TRIP"
            );
            const estimatedDurationMin = Number(
                fb.estimatedDuration
                ?? fb.estimatedDurationMin
                ?? fb.durationMin
                ?? booking.bookingDuration
                ?? 0
            );
            const extraDurationMinutes = isRoundTrip && estimatedDurationMin > 0
                ? Math.max(0, elapsedMinutes - estimatedDurationMin)
                : 0;
            const totalHaltMinutes = isRoundTrip
                ? Math.max(extraDurationMinutes, trackedHaltMinutes)
                : trackedHaltMinutes;

            const pricingSnapshot = typeof booking.pricingSnapshot === "object" && booking.pricingSnapshot !== null
                ? booking.pricingSnapshot
                : {};
            const pricingConfig = pricingSnapshot.pricingConfig || pricingSnapshot || {};
            const haltChargeRate = Number(pricingConfig.haltCharge || 0);
            const freeTime = Number(pricingConfig.freeTime || 0);

            if (totalHaltMinutes > freeTime && haltChargeRate > 0) {
                const billableHaltMinutes = totalHaltMinutes - freeTime;
                const haltCharge = toRound2(billableHaltMinutes * haltChargeRate);

                const gstRate = Number(booking.taxPercentage || 0);
                const haltTax = gstRate > 0 ? toRound2((haltCharge * gstRate) / 100) : 0;

                const oldFinalFare = Number(booking.finalFare || 0);
                const newFinalFare = toRound2(oldFinalFare + haltCharge + haltTax);
                const oldSubtotal = Number(fb.subtotal || booking.subtotal || 0);
                const newSubtotal = toRound2(oldSubtotal + haltCharge);
                const oldTax = Number(booking.taxAmount || fb.taxAmount || 0);
                const newTax = toRound2(oldTax + haltTax);

                fb.extraDurationMinutes = extraDurationMinutes;
                fb.totalHaltMinutes = totalHaltMinutes;
                fb.freeHaltMinutes = freeTime;
                fb.billableHaltMinutes = billableHaltMinutes;
                fb.haltChargeRate = haltChargeRate;
                fb.haltCharge = haltCharge;
                fb.subtotal = newSubtotal;
                fb.taxAmount = newTax;
                fb.finalFare = newFinalFare;

                outstationFinalFareUpdate = {
                    finalFare: newFinalFare,
                    fare: newSubtotal,
                    subtotal: newSubtotal,
                    taxAmount: newTax,
                    fareBreakdownSnapshot: fb,
                };
            }
        }

        let rentalFareUpdate = null;
        let rentalRideDetailUpdate = null;
        if (booking.bookingType === "RENTAL") {
            const r = booking.rentalRideDetail;
            const pricingSnapshot = typeof booking.pricingSnapshot === "object" && booking.pricingSnapshot !== null
                ? booking.pricingSnapshot
                : {};
            const pricingConfig = pricingSnapshot.pricingConfig || pricingSnapshot || {};

            const fixedKm = Number(r?.packageKms || pricingConfig.fixedKm || 0);
            const fixedHours = Number(r?.packageHours || (pricingConfig.fixedTime ? pricingConfig.fixedTime / 60 : 0));
            const packageFare = Number(r?.packageFare || pricingConfig.packageFare || booking.fare || 0);
            const rateAfterFixedKm = Number(pricingConfig.rateAfterFixedKm || 0);
            const rateAfterFixedTime = Number(pricingConfig.rateAfterFixedTime || 0);

            const extraKm = Math.max(0, toRound2(actualDistance - fixedKm));
            const extraKmCharge = toRound2(extraKm * rateAfterFixedKm);

            const extraHours = Math.max(0, toRound2(elapsedMinutes / 60 - fixedHours));
            const extraMinuteCharge = toRound2(extraHours * rateAfterFixedTime);

            const totalExcessCharge = toRound2(extraKmCharge + extraMinuteCharge);
            const newSubtotal = toRound2(packageFare + totalExcessCharge);

            const discount = Number(booking.discount || 0);
            const rewardDiscount = Number(booking.rewardDiscountAmount || 0);
            const totalDiscount = toRound2(discount + rewardDiscount);
            const taxableAmount = Math.max(0, toRound2(newSubtotal - totalDiscount));

            const gstRate = Number(booking.taxPercentage || 0);
            const newTax = gstRate > 0 ? toRound2((taxableAmount * gstRate) / 100) : 0;
            const tipAmount = Number(booking.tipAmount || 0);
            const previousCancellationFee = toRound2(Math.max(0, Number(booking.fareBreakdownSnapshot?.previousCancellationFee || 0)));
            const newFinalFare = toRound2(taxableAmount + newTax + tipAmount + previousCancellationFee);

            const fb = typeof booking.fareBreakdownSnapshot === "object" && booking.fareBreakdownSnapshot !== null
                ? { ...booking.fareBreakdownSnapshot }
                : {};

            fb.packageName = r?.packageName || fb.packageName || `${fixedHours} hr / ${fixedKm} km package`;
            fb.packageFare = toRound2(packageFare);
            fb.fixedKm = fixedKm;
            fb.fixedHours = fixedHours;
            fb.actualDistance = actualDistance;
            fb.actualDurationMinutes = elapsedMinutes;
            fb.extraKm = extraKm;
            fb.extraHours = extraHours;
            fb.rateAfterFixedKm = rateAfterFixedKm;
            fb.rateAfterFixedTime = rateAfterFixedTime;
            fb.extraKmCharge = extraKmCharge;
            fb.extraMinuteCharge = extraMinuteCharge;
            fb.subtotal = newSubtotal;
            fb.taxAmount = newTax;
            if (previousCancellationFee > 0) {
                fb.previousCancellationFee = previousCancellationFee;
            }
            fb.finalFare = newFinalFare;

            rentalFareUpdate = {
                fare: newSubtotal,
                subtotal: newSubtotal,
                taxAmount: newTax,
                finalFare: newFinalFare,
                fareBreakdownSnapshot: fb,
            };

            rentalRideDetailUpdate = {
                extraKmCharge,
                extraMinuteCharge,
                currentStage: "COMPLETED",
            };
        }

        const completedBooking = await prisma.$transaction(async (tx) => {
            if (booking.bookingType === "RENTAL" && rentalRideDetailUpdate) {
                await tx.rentalRideDetail.update({
                    where: { bookingId },
                    data: rentalRideDetailUpdate,
                });
            }

            const completedFareBreakdownSnapshot = buildCompletedFareBreakdownSnapshot(
                rentalFareUpdate?.fareBreakdownSnapshot ?? outstationFinalFareUpdate?.fareBreakdownSnapshot ?? booking.fareBreakdownSnapshot,
                booking,
                { actualDistance, elapsedMinutes }
            );

            const updatedBooking = await tx.booking.update({
                where: {
                    bookingId: bookingId,
                },
                data: {
                    status: "COMPLETED",
                    completedAt: completedAt,
                    actualDistance: actualDistance,
                    bookingDuration: elapsedMinutes,
                    dropLat: isRental ? (dropLat !== null ? dropLat : booking.dropLat) : booking.dropLat,
                    dropLong: isRental ? (dropLong !== null ? dropLong : booking.dropLong) : booking.dropLong,
                    dropAddress: isRental ? (resolvedDropAddress || booking.dropAddress) : booking.dropAddress,
                    ...(rentalFareUpdate || {}),
                    ...(outstationFinalFareUpdate || {}),
                    fareBreakdownSnapshot: completedFareBreakdownSnapshot,
                },
                include: driverBookingLifecycleIncludeFormatter(),
            });

            await syncDriverAvailability(driverId, tx);

            await markRewardRedemptionAppliedForBooking({
                bookingId,
                tx,
            });

            await ensureRideInvoiceForBooking(tx, updatedBooking);

            if (updatedBooking.paymentStatus === "PAID") {
                await settleBookingCommission(
                    tx,
                    updatedBooking,
                    updatedBooking.pricingSnapshot?.revenue || null,
                );
            }

            await recordDriverReferralProgressHelper(driverId, updatedBooking.merchantId || null, tx);
            await awardMilestoneRewards({
                ownerType: "DRIVER",
                userId: driverId,
                merchantId: updatedBooking.merchantId || null,
            }, tx);
            if (updatedBooking.passengerId) {
                await recordReferralProgress({
                    referralType: "RIDER",
                    refereeUserId: updatedBooking.passengerId,
                    merchantId: updatedBooking.merchantId || null,
                }, tx);
                await awardMilestoneRewards({
                    ownerType: "USER",
                    userId: updatedBooking.passengerId,
                    merchantId: updatedBooking.merchantId || null,
                }, tx);
                await settlePassengerPendingCancellationFees(updatedBooking.passengerId, updatedBooking.bookingId).catch(() => null);
            }
            return updatedBooking;
        });

        await createBookingStatusLogHelper({
            bookingId,
            status: "COMPLETED",
            title: TRIP_COMPLETED_TITLE,
            description: TRIP_COMPLETED_DESCRIPTION,
            source: "DRIVER",
        });

        const compFinalFare = toRound2(completedBooking.finalFare ?? completedBooking.fare ?? 0);
        const compAdvancePaid = (String(completedBooking.advancePaymentStatus || '').toUpperCase() === 'PAID')
            ? toRound2(Number(completedBooking.advanceAmount || 0))
            : 0;
        const compRemainingFare = toRound2(Math.max(0, compFinalFare - compAdvancePaid));
        const compIsCash = String(completedBooking.paymentMethod || '').toUpperCase() === 'CASH';
        const compIsPaid = completedBooking.paymentStatus === 'PAID' || (compRemainingFare === 0 && compFinalFare > 0);
        const compAmountToCollect = (compIsPaid || !compIsCash) ? 0 : compRemainingFare;

        realtimeService.emitToDriver(driverId, "driver.booking.updated", {
            bookingId,
            status: "COMPLETED",
            finalFare: compFinalFare,
            advancePaid: compAdvancePaid,
            payableAmount: compRemainingFare,
            remainingFare: compRemainingFare,
            amountToCollect: compAmountToCollect,
            cashToCollect: compAmountToCollect,
            paymentMethod: completedBooking.paymentMethod,
            paymentStatus: compIsPaid ? "PAID" : (completedBooking.paymentStatus || "PENDING"),
        });
        if (compIsCash && !compIsPaid && compAmountToCollect > 0) {
            realtimeService.emitToDriver(driverId, "driver.booking.collect_cash", {
                bookingId,
                paymentMethod: "CASH",
                paymentStatus: "PENDING",
                cashCollectionStatus: "PENDING",
                totalFare: compFinalFare,
                finalFare: compFinalFare,
                advancePaid: compAdvancePaid,
                amountToCollect: compAmountToCollect,
                cashToCollect: compAmountToCollect,
                amount: compAmountToCollect,
                allowedActions: ["COLLECT_CASH"],
            });
        }
        realtimeService.emitToPassenger(completedBooking.passengerId, "booking.trip_completed", {
            bookingId,
            bookingType: completedBooking.bookingType,
            status: "COMPLETED",
            finalFare: compFinalFare,
            advancePaid: compAdvancePaid,
            payableAmount: compRemainingFare,
            remainingAmount: compRemainingFare,
            remainingPayable: compRemainingFare,
            amountToPay: compRemainingFare,
            amountToCollect: compAmountToCollect,
            paymentMethod: completedBooking.paymentMethod,
            paymentStatus: compIsPaid ? "PAID" : (completedBooking.paymentStatus || "PENDING"),
        });
        realtimeService.emitToBooking(bookingId, "booking.trip_completed", {
            bookingId,
            status: "COMPLETED",
            finalFare: compFinalFare,
            advancePaid: compAdvancePaid,
            payableAmount: compRemainingFare,
            remainingAmount: compRemainingFare,
            remainingPayable: compRemainingFare,
            amountToPay: compRemainingFare,
            amountToCollect: compAmountToCollect,
            paymentMethod: completedBooking.paymentMethod,
            paymentStatus: compIsPaid ? "PAID" : (completedBooking.paymentStatus || "PENDING"),
        });

        if (completedBooking.passengerId) {
            console.log(`[NotificationTrigger: TripCompleted] Notifying passenger ${completedBooking.passengerId} for booking ${bookingId}`);
            sendPushNotification(
                completedBooking.passengerId,
                roleEnum.PASSENGER,
                "Trip Completed",
                `Your trip has ended. Final fare: ₹${compFinalFare}.`,
                {
                    type: "booking.trip_completed",
                    bookingId,
                    finalFare: String(compFinalFare),
                },
            ).then((res) => {
                console.log(`[NotificationTrigger: TripCompleted] Push dispatch for passenger ${completedBooking.passengerId}:`, res?.sent ? 'SENT' : `NOT_SENT (${res?.reason || res?.error})`);
            }).catch((err) => console.error(`[NotificationTrigger: TripCompleted] Error sending to passenger ${completedBooking.passengerId}:`, err?.message));
        }

        clearTripTracking(bookingId).catch(() => { });

        if (!compIsCash || compIsPaid) {
            emitQueuedBookingPromotionIfAny(driverId).catch(() => { });
        }

        return returnFormatter(
            true,
            driverBookingCompletedSuccessMessage,
            driverBookingLifecycleResponseFormatter(completedBooking),
        );
    } catch (error) {
        console.error("completeDriverBookingHelper error :", error);
        return returnFormatter(false, driverBookingCompleteFailedMessage, error);
    }
};

export const collectDriverCashPaymentHelper = async (bookingId, driverId, paymentTransactionId = null) => {
    try {
        if (!bookingId) {
            return returnFormatter(false, bookingIdRequiredMessage, null);
        }

        const featureCheck = await assertDriverBookingActionsEnabled();
        if (!featureCheck.status) {
            return featureCheck;
        }

        const validation = await validateDriverContext(driverId);
        if (!validation.status) {
            return validation;
        }

        const booking = await getDriverBookingById(bookingId, driverId);

        if (!booking) {
            return returnFormatter(false, driverBookingNotFoundMessage, null);
        }

        if (!isCashPaymentBooking(booking)) {
            return returnFormatter(false, driverCashRideCollectionOnlyMessage, null);
        }

        const isParcel = booking.bookingType === "PARCEL";
        const isParcelPickupCash =
            isParcel &&
            String(booking.parcelDetail?.payAt || "").toUpperCase() === "PICKUP" &&
            ["ARRIVED", "IN_PROGRESS"].includes(booking.status);

        if (booking.status !== "COMPLETED" && !isParcelPickupCash) {
            return returnFormatter(false, driverCashRideCollectionAfterCompleteMessage, null);
        }

        const finalFare = toRound2(booking.finalFare ?? booking.fare ?? 0);
        const advancePaid = (String(booking.advancePaymentStatus || '').toUpperCase() === 'PAID')
            ? toRound2(Number(booking.advanceAmount || 0))
            : 0;
        const remainingFare = toRound2(Math.max(0, finalFare - advancePaid));

        if (booking.cashCollectionStatus === "SETTLED" || (booking.paymentStatus === "PAID" && remainingFare === 0)) {
            return returnFormatter(
                true,
                driverCashRideCollectionSuccessMessage,
                driverBookingLifecycleResponseFormatter(booking),
            );
        }

        const updatedBooking = await prisma.$transaction(async (tx) => {
            const freshBooking = await tx.booking.findFirst({
                where: {
                    bookingId,
                    driverId,
                },
                include: driverBookingLifecycleIncludeFormatter(),
            });

            if (!freshBooking) {
                throw new Error(driverBookingNotFoundMessage);
            }

            if (!isCashPaymentBooking(freshBooking)) {
                throw new Error(driverCashRideCollectionOnlyMessage);
            }

            const isFreshParcelPickupCash =
                freshBooking.bookingType === "PARCEL" &&
                String(freshBooking.parcelDetail?.payAt || "").toUpperCase() === "PICKUP" &&
                ["ARRIVED", "IN_PROGRESS"].includes(freshBooking.status);

            if (freshBooking.status !== "COMPLETED" && !isFreshParcelPickupCash) {
                throw new Error(driverCashRideCollectionAfterCompleteMessage);
            }

            const freshFinalFare = toRound2(freshBooking.finalFare ?? freshBooking.fare ?? 0);
            const freshAdvancePaid = (String(freshBooking.advancePaymentStatus || '').toUpperCase() === 'PAID')
                ? toRound2(Number(freshBooking.advanceAmount || 0))
                : 0;
            const freshRemainingFare = toRound2(Math.max(0, freshFinalFare - freshAdvancePaid));

            if (freshBooking.cashCollectionStatus === "SETTLED" || (freshBooking.paymentStatus === "PAID" && freshRemainingFare === 0)) {
                return freshBooking;
            }

            const claimResult = await tx.booking.updateMany({
                where: {
                    bookingId,
                    driverId,
                    cashCollectionStatus: "PENDING",
                },
                data: {
                    cashCollectionStatus: "COLLECTED",
                },
            });

            if (!claimResult.count) {
                const currentBooking = await tx.booking.findFirst({
                    where: {
                        bookingId,
                        driverId,
                    },
                    include: driverBookingLifecycleIncludeFormatter(),
                });

                const currFinalFare = toRound2(currentBooking.finalFare ?? currentBooking.fare ?? 0);
                const currAdvancePaid = (String(currentBooking.advancePaymentStatus || '').toUpperCase() === 'PAID')
                    ? toRound2(Number(currentBooking.advanceAmount || 0))
                    : 0;
                const currRemainingFare = toRound2(Math.max(0, currFinalFare - currAdvancePaid));

                if (currentBooking?.cashCollectionStatus === "SETTLED" || (currentBooking?.paymentStatus === "PAID" && currRemainingFare === 0)) {
                    return currentBooking;
                }

                throw new Error(driverCashRideCollectionInProgressMessage);
            }

            const settlementResult = await settleBookingCommission(
                tx,
                freshBooking,
                freshBooking.pricingSnapshot?.revenue || null,
            );

            const resolvedTransactionId =
                paymentTransactionId || freshBooking.paymentTransactionId || `CASH-${freshBooking.bookingId}`;

            const settledBooking = await tx.booking.update({
                where: {
                    bookingId,
                },
                data: {
                    paymentStatus: "PAID",
                    cashCollectionStatus: "SETTLED",
                    cashCollectedAt: new Date(),
                    cashCollectedBy: driverId,
                    paymentTransactionId: resolvedTransactionId,
                },
                include: driverBookingLifecycleIncludeFormatter(),
            });

            return {
                ...settledBooking,
                cashSettlement: settlementResult,
            };
        }, {
            maxWait: 10000,
            timeout: 30000,
        });

        await createBookingStatusLogHelper({
            bookingId,
            status: updatedBooking.status,
            title: CASH_PAYMENT_COLLECTED_TITLE,
            description: CASH_PAYMENT_COLLECTED_DESCRIPTION,
            source: "DRIVER",
        });

        realtimeService.emitToDriver(driverId, "driver.booking.updated", {
            bookingId,
            status: updatedBooking.status,
            paymentStatus: "PAID",
            cashCollected: true,
            amountToCollect: 0,
            cashToCollect: 0,
        });
        realtimeService.emitToPassenger(updatedBooking.passengerId, "booking.cash_collected", {
            bookingId,
            bookingType: updatedBooking.bookingType,
            status: updatedBooking.status,
            paymentStatus: "PAID",
            paymentMethod: updatedBooking.paymentMethod,
            amountToCollect: 0,
            cashToCollect: 0,
        });
        realtimeService.emitToBooking(bookingId, "booking.cash_collected", {
            bookingId,
            status: updatedBooking.status,
            paymentStatus: "PAID",
            paymentMethod: updatedBooking.paymentMethod,
            amountToCollect: 0,
            cashToCollect: 0,
        });

        if (updatedBooking.passengerId) {
            console.log(`[NotificationTrigger: CashCollected] Notifying passenger ${updatedBooking.passengerId} for booking ${bookingId}`);
            sendPushNotification(
                updatedBooking.passengerId,
                roleEnum.PASSENGER,
                "Cash Payment Received",
                "Your cash payment has been collected by the driver.",
                {
                    type: "booking.cash_collected",
                    bookingId,
                },
            ).then((res) => {
                console.log(`[NotificationTrigger: CashCollected] Push dispatch for passenger ${updatedBooking.passengerId}:`, res?.sent ? 'SENT' : `NOT_SENT (${res?.reason || res?.error})`);
            }).catch((err) => console.error(`[NotificationTrigger: CashCollected] Error sending to passenger ${updatedBooking.passengerId}:`, err?.message));
        }

        emitQueuedBookingPromotionIfAny(driverId).catch(() => { });

        return returnFormatter(
            true,
            driverCashRideCollectionSuccessMessage,
            driverBookingLifecycleResponseFormatter(updatedBooking),
        );
    } catch (error) {
        console.error("collectDriverCashPaymentHelper error :", error);
        if (
            error.message === driverBookingNotFoundMessage ||
            error.message === driverCashRideCollectionOnlyMessage ||
            error.message === driverCashRideCollectionAfterCompleteMessage ||
            error.message === driverCashRideCollectionInProgressMessage
        ) {
            return returnFormatter(false, error.message, null);
        }

        return returnFormatter(false, driverCashRideCollectionFailedMessage, error);
    }
};

export const cancelDriverBookingHelper = async (bookingId, driverId, cancelPayload) => {
    try {
        if (!bookingId) {
            return returnFormatter(false, bookingIdRequiredMessage, null);
        }

        const { reason, note } = normalizeDriverCancelPayload(cancelPayload);

        if (!reason) {
            return returnFormatter(false, cancelReasonRequiredMessage, null);
        }

        // Temporarily commented out: Whitelisted cancellation reasons check
        // if (!DRIVER_CANCELLATION_REASON_CODES.has(reason)) {
        //     return returnFormatter(false, cancelReasonRequiredMessage, null);
        // }

        // if (reason === "other" && !note) {
        //     return returnFormatter(false, cancelNoteRequiredMessage, null);
        // }

        const featureCheck = await assertDriverBookingActionsEnabled();
        if (!featureCheck.status) {
            return featureCheck;
        }

        const validation = await validateDriverContext(driverId);
        if (!validation.status) {
            return validation;
        }

        const booking = await getDriverBookingById(bookingId, driverId);

        if (!booking) {
            return returnFormatter(false, driverBookingNotFoundMessage, null);
        }

        if (!["ACCEPTED", "SCHEDULED_CONFIRMED", "ARRIVED"].includes(booking.status)) {
            return returnFormatter(false, bookingNotEligibleForCancelMessage, null);
        }

        const redispatchStatus = booking.isScheduled ? "SCHEDULED" : "SEARCHING";
        const cancellationReason = note ? `${reason}: ${note}` : reason;

        const cancelledBooking = await prisma.$transaction(async (tx) => {
            const updatedBooking = await tx.booking.update({
                where: {
                    bookingId: bookingId,
                },
                data: {
                    status: redispatchStatus,
                    driverId: null,
                    vehicleId: null,
                    acceptedAt: null,
                    updatedAt: new Date(),
                },
                include: {
                    passenger: true,
                    vehicleCategory: true,
                    promoCode: true,
                    vehicle: true,
                },
            });

            await syncDriverAvailability(driverId, tx);

            return updatedBooking;
        });

        await createBookingStatusLogHelper({
            bookingId,
            status: redispatchStatus,
            title: DRIVER_CANCELLED_TITLE,
            description: buildDriverCancelledDescription(cancellationReason),
            source: "DRIVER",
        });

        realtimeService.emitToDriver(driverId, "driver.booking.updated", {
            bookingId,
            status: redispatchStatus,
            driverCancelled: true,
        });
        const cancellationPayload = buildBookingCancellationPayload({
            bookingId,
            bookingType: cancelledBooking.bookingType,
            status: redispatchStatus,
            canceledBy: "DRIVER",
            cancellationReason,
            cancelledAt: cancelledBooking.cancelledAt || new Date(),
            extra: {
                previousDriverId: driverId,
                reason,
                note,
            },
        });
        realtimeService.emitToPassenger(cancelledBooking.passengerId, "booking.driver_cancelled", cancellationPayload);
        realtimeService.emitToBooking(bookingId, "booking.driver_cancelled", cancellationPayload);

        console.log(`[NotificationTrigger: DriverCancelledRide] Notifying passenger ${cancelledBooking.passengerId} for booking ${bookingId}`);
        await sendPushNotification(
            cancelledBooking.passengerId,
            roleEnum.PASSENGER,
            "Driver Cancelled Ride",
            "Your driver cancelled the ride. We are searching for another driver.",
            {
                type: "booking.driver_cancelled",
                bookingId,
                reason,
            },
        ).then((res) => {
            console.log(`[NotificationTrigger: DriverCancelledRide] Push dispatch for passenger ${cancelledBooking.passengerId}:`, res?.sent ? 'SENT' : `NOT_SENT (${res?.reason || res?.error})`);
        }).catch((err) => {
            console.error(`[NotificationTrigger: DriverCancelledRide] Error sending to passenger ${cancelledBooking.passengerId}:`, err?.message);
        });

        const redispatchResult = await dispatchBookingToDrivers(bookingId, {
            force: Boolean(cancelledBooking.isScheduled),
        });

        return returnFormatter(
            true,
            driverBookingCancelledSuccessMessage,
            {
                ...driverBookingLifecycleResponseFormatter(cancelledBooking),
                driverCancelled: true,
                redispatchTriggered: Boolean(redispatchResult.status),
                cancellation: {
                    cancelledBy: "DRIVER",
                    reason,
                    note,
                    cancellationReason,
                },
            },
        );
    } catch (error) {
        console.error("cancelDriverBookingHelper error :", error);
        return returnFormatter(false, driverBookingCancelFailedMessage, error);
    }
};

export const markDriverBookingNoShowHelper = async (bookingId, driverId) => {
    try {
        if (!bookingId) {
            return returnFormatter(false, bookingIdRequiredMessage, null);
        }

        const featureCheck = await assertDriverBookingActionsEnabled();
        if (!featureCheck.status) {
            return featureCheck;
        }

        const validation = await validateDriverContext(driverId);
        if (!validation.status) {
            return validation;
        }

        const booking = await getDriverBookingById(bookingId, driverId);

        if (!booking) {
            return returnFormatter(false, driverBookingNotFoundMessage, null);
        }

        if (booking.status !== "ARRIVED") {
            return returnFormatter(false, bookingNotEligibleForNoShowMessage, null);
        }

        const noShowBooking = await prisma.$transaction(async (tx) => {
            const updatedBooking = await tx.booking.update({
                where: {
                    bookingId: bookingId,
                },
                data: {
                    status: "CANCELED",
                    cancelledAt: new Date(),
                    cancellationReason: "passenger_no_show",
                    canceledBy: "DRIVER",
                },
                include: {
                    passenger: true,
                    vehicleCategory: true,
                    promoCode: true,
                    vehicle: true,
                },
            });

            await syncDriverAvailability(driverId, tx);

            return updatedBooking;
        });

        await createBookingStatusLogHelper({
            bookingId,
            status: "CANCELED",
            title: PASSENGER_NO_SHOW_TITLE,
            description: PASSENGER_NO_SHOW_DESCRIPTION,
            source: "DRIVER",
        });

        realtimeService.emitToDriver(driverId, "driver.booking.updated", {
            bookingId,
            status: "CANCELED",
            noShow: true,
        });
        const noShowPayload = buildBookingCancellationPayload({
            bookingId,
            bookingType: noShowBooking.bookingType,
            status: "CANCELED",
            canceledBy: "DRIVER",
            cancellationReason: "passenger_no_show",
            cancelledAt: noShowBooking.cancelledAt || new Date(),
            extra: {
                reason: "passenger_no_show",
            },
        });
        realtimeService.emitToPassenger(noShowBooking.passengerId, "booking.driver_no_show", noShowPayload);
        realtimeService.emitToBooking(bookingId, "booking.driver_no_show", noShowPayload);

        console.log(`[NotificationTrigger: RiderNoShow] Notifying passenger ${noShowBooking.passengerId} for booking ${bookingId}`);
        await sendPushNotification(
            noShowBooking.passengerId,
            roleEnum.PASSENGER,
            "Ride Closed",
            "The driver marked this ride as rider no-show.",
            {
                type: "booking.driver_no_show",
                bookingId,
                reason: "passenger_no_show",
            },
        ).then((res) => {
            console.log(`[NotificationTrigger: RiderNoShow] Push dispatch for passenger ${noShowBooking.passengerId}:`, res?.sent ? 'SENT' : `NOT_SENT (${res?.reason || res?.error})`);
        }).catch((err) => {
            console.error(`[NotificationTrigger: RiderNoShow] Error sending to passenger ${noShowBooking.passengerId}:`, err?.message);
        });

        return returnFormatter(
            true,
            driverBookingNoShowSuccessMessage,
            {
                ...driverBookingLifecycleResponseFormatter(noShowBooking),
                noShow: true,
            },
        );
    } catch (error) {
        console.error("markDriverBookingNoShowHelper error :", error);
        return returnFormatter(false, driverBookingNoShowFailedMessage, error);
    }
};

export const switchDriverParcelPayAtDropHelper = async (bookingId, driverId) => {
    try {
        if (!bookingId) {
            return returnFormatter(false, bookingIdRequiredMessage, null);
        }

        const featureCheck = await assertDriverBookingActionsEnabled();
        if (!featureCheck.status) {
            return featureCheck;
        }

        const validation = await validateDriverContext(driverId);
        if (!validation.status) {
            return validation;
        }

        const booking = await getDriverBookingById(bookingId, driverId);
        if (!booking) {
            return returnFormatter(false, driverBookingNotFoundMessage, null);
        }

        if (booking.bookingType !== "PARCEL") {
            return returnFormatter(false, driverParcelPayAtSwitchOnlyParcelMessage, null);
        }

        if (!isCashPaymentBooking(booking)) {
            return returnFormatter(false, driverParcelPayAtSwitchOnlyCashMessage, null);
        }

        if (booking.cashCollectionStatus === "SETTLED" || booking.paymentStatus === "PAID") {
            return returnFormatter(false, driverParcelPayAtSwitchAlreadyPaidMessage, null);
        }

        if (["COMPLETED", "CANCELED"].includes(booking.status)) {
            return returnFormatter(false, driverParcelPayAtSwitchInvalidStatusMessage, null);
        }

        const currentPayAt = String(booking.parcelDetail?.payAt || "PICKUP").toUpperCase();
        if (currentPayAt === "DROP") {
            return returnFormatter(
                true,
                driverParcelPayAtAlreadyDropMessage,
                driverBookingLifecycleResponseFormatter(booking),
            );
        }

        const updatedBooking = await prisma.$transaction(async (tx) => {
            await tx.parcelBookingDetail.update({
                where: { bookingId },
                data: {
                    payAt: "DROP",
                    updatedAt: new Date(),
                },
            });

            return tx.booking.findFirst(
                getDriverBookingLifecycleByIdFormatter(bookingId, driverId),
            );
        });

        await createBookingStatusLogHelper({
            bookingId,
            status: updatedBooking.status,
            title: "Payment location switched to Drop",
            description: "Driver updated parcel cash payment collection from Pickup (Sender) to Drop (Receiver COD) on sender request.",
            source: "DRIVER",
        });

        realtimeService.emitToDriver(driverId, "driver.booking.updated", {
            bookingId,
            status: updatedBooking.status,
            payAt: "DROP",
        });
        if (updatedBooking.passengerId) {
            realtimeService.emitToPassenger(updatedBooking.passengerId, "booking.parcel_pay_at_updated", {
                bookingId,
                payAt: "DROP",
            });
        }
        realtimeService.emitToBooking(bookingId, "booking.parcel_pay_at_updated", {
            bookingId,
            payAt: "DROP",
        });

        return returnFormatter(
            true,
            driverParcelPayAtSwitchedSuccessMessage,
            driverBookingLifecycleResponseFormatter(updatedBooking),
        );
    } catch (error) {
        console.error("switchDriverParcelPayAtDropHelper error :", error);
        return returnFormatter(false, driverParcelPayAtSwitchFailedMessage, error);
    }
};



export const markDriverBookingStopArrivedHelper = async (bookingId, driverId, stopOrderInput) => {
    try {
        if (!bookingId) {
            return returnFormatter(false, bookingIdRequiredMessage, null);
        }

        const featureCheck = await assertDriverBookingActionsEnabled();
        if (!featureCheck.status) {
            return featureCheck;
        }

        const validation = await validateDriverContext(driverId);
        if (!validation.status) {
            return validation;
        }

        const booking = await getDriverBookingById(bookingId, driverId);
        if (!booking) {
            return returnFormatter(false, driverBookingNotFoundMessage, null);
        }

        if (booking.status !== "IN_PROGRESS") {
            return returnFormatter(false, "Stops can only be marked arrived when the ride is in progress.", null);
        }

        const stops = await prisma.bookingStop.findMany({
            where: { bookingId },
            orderBy: { stopOrder: "asc" },
        });

        if (!stops || stops.length === 0) {
            return returnFormatter(false, "No intermediate stops found for this booking.", null);
        }

        const targetOrder = stopOrderInput !== undefined && stopOrderInput !== null && !isNaN(Number(stopOrderInput))
            ? Number(stopOrderInput)
            : stops.find((s) => s.status !== "COMPLETED")?.stopOrder;

        const targetStop = stops.find((s) => s.stopOrder === targetOrder);
        if (!targetStop) {
            return returnFormatter(false, `Stop ${targetOrder} not found for this booking.`, null);
        }

        if (targetStop.status === "COMPLETED") {
            return returnFormatter(false, `Stop ${targetOrder} has already been completed.`, null);
        }

        // Enforce sequential order: all prior stops must be COMPLETED
        const priorIncomplete = stops.find((s) => s.stopOrder < targetOrder && s.status !== "COMPLETED");
        if (priorIncomplete) {
            return returnFormatter(false, `Cannot arrive at Stop ${targetOrder} before completing Stop ${priorIncomplete.stopOrder}.`, null);
        }

        const now = new Date();
        const updatedStop = await prisma.bookingStop.update({
            where: { id: targetStop.id },
            data: {
                status: "COMPLETED",
                arrivedAt: targetStop.arrivedAt || now,
                completedAt: now,
            },
        });

        await prisma.bookingStatusLog.create({
            data: {
                bookingId,
                status: `STOP_${targetOrder}_COMPLETED`,
                title: `Stop ${targetOrder} Completed`,
                description: `Driver reached and completed Stop ${targetOrder}: ${targetStop.address}`,
                source: "DRIVER",
            },
        }).catch(() => { });

        const refreshedBooking = await prisma.booking.findUnique({
            where: { bookingId },
            include: driverBookingLifecycleIncludeFormatter(),
        });

        const nextPendingStop = stops.find((s) => s.stopOrder > targetOrder && s.status !== "COMPLETED");
        const nextLeg = nextPendingStop
            ? {
                type: "STOP",
                stopOrder: nextPendingStop.stopOrder,
                address: nextPendingStop.address,
                latitude: Number(nextPendingStop.latitude),
                longitude: Number(nextPendingStop.longitude),
                status: "PENDING",
            }
            : {
                type: "DROP",
                stopOrder: null,
                address: booking.dropAddress,
                latitude: booking.dropLat ? Number(booking.dropLat) : null,
                longitude: booking.dropLong ? Number(booking.dropLong) : null,
                status: "PENDING",
            };

        const message = nextPendingStop
            ? `Stop ${targetOrder} reached and completed. Next stop: Stop ${nextPendingStop.stopOrder}`
            : `All intermediate stops completed. En route to final drop location.`;

        realtimeService.emitToDriver(driverId, "driver.booking.stop_updated", {
            bookingId,
            stopOrder: targetOrder,
            status: "COMPLETED",
            nextLeg,
        });

        if (refreshedBooking?.passengerId) {
            realtimeService.emitToPassenger(refreshedBooking.passengerId, "booking.stop_updated", {
                bookingId,
                stopOrder: targetOrder,
                status: "COMPLETED",
                nextLeg,
            });
        }

        realtimeService.emitToBooking(bookingId, "booking.stop_updated", {
            bookingId,
            stopOrder: targetOrder,
            status: "COMPLETED",
            nextLeg,
        });

        if (refreshedBooking?.passengerId) {
            console.log(`[NotificationTrigger: StopCompleted] Notifying passenger ${refreshedBooking.passengerId} for booking ${bookingId}`);
            sendPushNotification(
                refreshedBooking.passengerId,
                roleEnum.PASSENGER,
                "Intermediate Stop Completed",
                message,
                {
                    type: "booking.stop_updated",
                    bookingId,
                    stopOrder: String(targetOrder),
                },
            ).then((res) => {
                console.log(`[NotificationTrigger: StopCompleted] Push dispatch for passenger ${refreshedBooking.passengerId}:`, res?.sent ? 'SENT' : `NOT_SENT (${res?.reason || res?.error})`);
            }).catch((err) => console.error(`[NotificationTrigger: StopCompleted] Error sending to passenger ${refreshedBooking.passengerId}:`, err?.message));
        }

        return returnFormatter(true, message, {
            bookingId,
            stopOrder: targetOrder,
            status: "COMPLETED",
            arrivedAt: updatedStop.arrivedAt,
            completedAt: updatedStop.completedAt,
            nextLeg,
            booking: driverBookingLifecycleResponseFormatter(refreshedBooking),
        });
    } catch (error) {
        console.error("markDriverBookingStopArrivedHelper error:", error);
        return returnFormatter(false, "Failed to reach stop", error.message || error);
    }
};

export const completeDriverBookingStopHelper = async (bookingId, driverId, stopOrderInput) => {
    return markDriverBookingStopArrivedHelper(bookingId, driverId, stopOrderInput);
};

export const submitDriverBookingReviewHelper = async (bookingId, driverId, body = {}) => {
    try {
        if (!bookingId) {
            return returnFormatter(false, bookingIdRequiredMessage, null);
        }
        if (!driverId) {
            return returnFormatter(false, "Driver ID (uid) is required.", null);
        }

        const validation = await validateDriverContext(driverId);
        if (!validation.status) {
            return validation;
        }

        const booking = await getDriverBookingById(bookingId, driverId);
        if (!booking) {
            return returnFormatter(false, driverBookingNotFoundMessage, null);
        }

        if (booking.status !== "COMPLETED") {
            return returnFormatter(false, "Ride must be completed before rating passenger.", null);
        }

        if (!booking.passengerId) {
            return returnFormatter(false, "Passenger not found for this booking.", null);
        }

        const ratingNum = Number(body?.rating);
        if (!body?.rating || !Number.isInteger(ratingNum) || ratingNum < 1 || ratingNum > 5) {
            return returnFormatter(false, "Rating must be an integer between 1 and 5.", null);
        }

        const validTags = [
            'CLEAN_CAR',
            'GOOD_MUSIC',
            'SAFE_DRIVING',
            'FRIENDLY',
            'ON_TIME',
            'COMFORTABLE',
            'PROFESSIONAL',
            'GREAT_ROUTE',
        ];

        let reviewTags = [];
        if (Array.isArray(body?.reviewTags)) {
            reviewTags = body.reviewTags.filter((t) => validTags.includes(t));
        }

        const comment = typeof body?.comment === 'string' && body.comment.trim() ? body.comment.trim().slice(0, 1000) : null;

        const existingReview = await prisma.review.findFirst({
            where: {
                bookingId,
                reviewerId: driverId,
                targetId: booking.passengerId,
                targetType: 'PASSENGER',
            },
        });

        if (existingReview && !existingReview.isSkipped && existingReview.status === 'SUBMITTED' && booking.ratingByDriverBoolean) {
            return returnFormatter(false, "Review already submitted for this booking.", null);
        }

        const reviewRecord = await prisma.$transaction(async (tx) => {
            let rev;
            if (existingReview) {
                rev = await tx.review.update({
                    where: { id: existingReview.id },
                    data: {
                        rating: ratingNum,
                        reviewTags,
                        comment,
                        isSkipped: false,
                        status: 'SUBMITTED',
                    },
                });
            } else {
                rev = await tx.review.create({
                    data: {
                        bookingId,
                        reviewerId: driverId,
                        reviewerRole: 'DRIVER',
                        targetId: booking.passengerId,
                        targetType: 'PASSENGER',
                        rating: ratingNum,
                        reviewTags,
                        comment,
                        isSkipped: false,
                        status: 'SUBMITTED',
                    },
                });
            }

            await tx.booking.update({
                where: { bookingId },
                data: {
                    ratingByDriver: ratingNum,
                    ratingByDriverBoolean: true,
                    feedbackByDriver: comment,
                },
            });

            await createBookingStatusLogHelper({
                bookingId,
                status: "REVIEW_SUBMITTED",
                title: "Driver Rated Passenger",
                description: `Driver submitted a ${ratingNum}-star review for the passenger.`,
                source: "DRIVER",
            });

            return rev;
        });

        realtimeService.emitToPassenger(booking.passengerId, "booking.review_received", {
            bookingId,
            rating: ratingNum,
            reviewTags,
            comment,
            reviewerRole: "DRIVER",
        });

        realtimeService.emitToBooking(bookingId, "booking.review_submitted", {
            bookingId,
            rating: ratingNum,
            reviewerRole: "DRIVER",
        });

        const refreshedBooking = await getDriverBookingById(bookingId, driverId);

        return returnFormatter(true, "Review submitted successfully.", {
            review: {
                id: reviewRecord.id,
                bookingId: reviewRecord.bookingId,
                reviewerId: reviewRecord.reviewerId,
                reviewerRole: reviewRecord.reviewerRole,
                targetId: reviewRecord.targetId,
                targetType: reviewRecord.targetType,
                rating: reviewRecord.rating,
                reviewTags: reviewRecord.reviewTags,
                comment: reviewRecord.comment,
                isSkipped: reviewRecord.isSkipped,
                status: reviewRecord.status,
                createdAt: reviewRecord.createdAt,
            },
            booking: driverBookingLifecycleResponseFormatter(refreshedBooking),
        });
    } catch (error) {
        console.error("submitDriverBookingReviewHelper error:", error);
        return returnFormatter(false, "Failed to submit review for passenger", error.message || error);
    }
};

export const skipDriverBookingReviewHelper = async (bookingId, driverId) => {
    try {
        if (!bookingId) {
            return returnFormatter(false, bookingIdRequiredMessage, null);
        }
        if (!driverId) {
            return returnFormatter(false, "Driver ID (uid) is required.", null);
        }

        const validation = await validateDriverContext(driverId);
        if (!validation.status) {
            return validation;
        }

        const booking = await getDriverBookingById(bookingId, driverId);
        if (!booking) {
            return returnFormatter(false, driverBookingNotFoundMessage, null);
        }

        if (booking.status !== "COMPLETED") {
            return returnFormatter(false, "Ride must be completed before skipping review.", null);
        }

        const existingReview = await prisma.review.findFirst({
            where: {
                bookingId,
                reviewerId: driverId,
                targetId: booking.passengerId,
                targetType: 'PASSENGER',
            },
        });

        const reviewRecord = await prisma.$transaction(async (tx) => {
            let rev;
            if (existingReview) {
                rev = await tx.review.update({
                    where: { id: existingReview.id },
                    data: {
                        isSkipped: true,
                        status: 'SKIPPED',
                    },
                });
            } else {
                rev = await tx.review.create({
                    data: {
                        bookingId,
                        reviewerId: driverId,
                        reviewerRole: 'DRIVER',
                        targetId: booking.passengerId,
                        targetType: 'PASSENGER',
                        rating: null,
                        reviewTags: [],
                        comment: null,
                        isSkipped: true,
                        status: 'SKIPPED',
                    },
                });
            }

            await tx.booking.update({
                where: { bookingId },
                data: {
                    ratingByDriverBoolean: true,
                },
            });

            return rev;
        });

        const refreshedBooking = await getDriverBookingById(bookingId, driverId);

        return returnFormatter(true, "Review skipped successfully.", {
            review: {
                id: reviewRecord.id,
                bookingId: reviewRecord.bookingId,
                reviewerId: reviewRecord.reviewerId,
                reviewerRole: reviewRecord.reviewerRole,
                targetId: reviewRecord.targetId,
                targetType: reviewRecord.targetType,
                rating: reviewRecord.rating,
                reviewTags: reviewRecord.reviewTags,
                comment: reviewRecord.comment,
                isSkipped: reviewRecord.isSkipped,
                status: reviewRecord.status,
                createdAt: reviewRecord.createdAt,
            },
            booking: driverBookingLifecycleResponseFormatter(refreshedBooking),
        });
    } catch (error) {
        console.error("skipDriverBookingReviewHelper error:", error);
        return returnFormatter(false, "Failed to skip review for passenger", error.message || error);
    }
};
