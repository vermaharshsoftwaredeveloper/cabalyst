


import prisma from "../../../config/db.js";
import { returnFormatter } from "../../../formatters/common.formatter.js";
import { validateDriverContext } from "../common/driverContext.helper.js";

import {
    getDriverActiveBookingFormatter,
    getDriverBookingByIdFormatter,
    driverBookingResponseFormatter,
    driverBookingIncludeFormatter,
    prioritizeDriverActiveBookings,
} from "../../../formatters/driver/booking/driverBooking.formatter.js";
import { syncDriverAvailability } from "../../common/dispatch/driverMatcher.helper.js";
import {
    driverRideCleanFormatter,
    driverRidesListFormatter,
} from "../../../formatters/driver/booking/driverRide.formatter.js";
import realtimeService from "../../../services/realtime.service.js";
import { sendPushNotification } from "../../../services/pushNotification.service.js";
import { Role as roleEnum } from "@prisma/client";
import { createBookingStatusLogHelper } from "../../user/ride/rideTimeline.helper.js";
import { recordDriverReferralProgressHelper } from "../referral/driverReferral.helper.js";
import { recordReferralProgress } from "../../common/referral/referral.helper.js";
import { awardMilestoneRewards } from "../../common/milestone/milestone.helper.js";
import { markRewardRedemptionAppliedForBooking } from "../../common/reward/reward.helper.js";
import { settlePassengerPendingCancellationFees } from "../../user/booking/unifiedBooking.helper.js";
import { ensureRideInvoiceForBooking } from "../../common/invoice/rideInvoice.helper.js";
import {
    resolveCompletionDistanceAndDuration,
    buildCompletedFareBreakdownSnapshot,
    initializeBookingTripTracking,
} from "./bookingLifecycle.helper.js";

import {
    driverActiveBookingFetchedSuccessMessage,
    driverBookingFetchedSuccessMessage,
    driverBookingHistoryFetchedSuccessMessage,
    driverCancellationReasonsFetchedSuccessfullyMessage,
    driverScheduledBookingFetchedSuccessfullyMessage,
    bookingIdRequiredMessage,
    driverActiveBookingNotFoundMessage,
    driverBookingNotFoundMessage,
    driverBookingHistoryNotFoundMessage,
    driverScheduledBookingNotFoundMessage,
    driverActiveBookingFetchFailedMessage,
    driverBookingFetchFailedMessage,
    driverBookingHistoryFetchFailedMessage,
    driverCancellationReasonsFetchFailedMessage,
    driverScheduledBookingFetchFailedMessage,
} from "../../../constants/driverMessage.constant.js";
import { driverCancellationReasons } from "../../../constants/driverCancellationReason.constant.js";

const parseHistoryQuery = (query = {}) => {
    const page = Number.isInteger(Number(query?.page)) && Number(query.page) > 0 ? Number(query.page) : 1;
    const limit = Number.isInteger(Number(query?.limit)) && Number(query.limit) > 0 ? Math.min(Number(query.limit), 50) : 10;
    let status = query?.status ? String(query.status).trim().toUpperCase() : "ALL";
    if (status === "CANCELLED") status = "CANCELED";
    const bookingType = query?.bookingType ? String(query.bookingType).trim().toUpperCase() : undefined;

    return { page, limit, status, bookingType };
};

export const getDriverActiveBookingHelper = async (driverId) => {
    try {
        const validation = await validateDriverContext(driverId);

        if (!validation.status) {
            return validation;
        }

        const activeCandidates = await prisma.booking.findMany(
            getDriverActiveBookingFormatter(driverId),
        );
        const { activeBooking } = prioritizeDriverActiveBookings(activeCandidates);

        if (!activeBooking) {
            await syncDriverAvailability(driverId);
            return returnFormatter(true, driverActiveBookingNotFoundMessage, null);
        }

        return returnFormatter(
            true,
            driverActiveBookingFetchedSuccessMessage,
            driverBookingResponseFormatter(activeBooking),
        );
    } catch (error) {
        console.error("getDriverActiveBookingHelper error :", error);
        return returnFormatter(false, driverActiveBookingFetchFailedMessage, error);
    }
};

export const getDriverBookingByIdHelper = async (bookingId, driverId) => {
    try {
        if (!bookingId) {
            return returnFormatter(false, bookingIdRequiredMessage, null);
        }

        const validation = await validateDriverContext(driverId);

        if (!validation.status) {
            return validation;
        }

        const booking = await prisma.booking.findFirst(
            getDriverBookingByIdFormatter(bookingId, driverId),
        );

        if (!booking) {
            return returnFormatter(false, driverBookingNotFoundMessage, null);
        }

        return returnFormatter(
            true,
            driverBookingFetchedSuccessMessage,
            driverBookingResponseFormatter(booking),
        );
    } catch (error) {
        console.error("getDriverBookingByIdHelper error :", error);
        return returnFormatter(false, driverBookingFetchFailedMessage, error);
    }
};

export const getDriverBookingHistoryHelper = async (driverId, query = {}) => {
    try {
        const validation = await validateDriverContext(driverId);

        if (!validation.status) {
            return validation;
        }

        const { page, limit, status, bookingType } = parseHistoryQuery(query);
        const skip = (page - 1) * limit;

        const where = {
            driverId,
        };

        if (status && status !== "ALL") {
            if (status.includes(",")) {
                const statuses = status.split(",").map((s) => {
                    const clean = s.trim().toUpperCase();
                    return clean === "CANCELLED" ? "CANCELED" : clean;
                });
                where.status = { in: statuses };
            } else {
                where.status = status;
            }
        } else {
            where.status = {
                in: ["COMPLETED", "CANCELED"],
            };
        }

        if (bookingType && bookingType !== "ALL") {
            where.bookingType = bookingType;
        }

        const [total, bookings] = await Promise.all([
            prisma.booking.count({ where }),
            prisma.booking.findMany({
                where,
                orderBy: {
                    updatedAt: "desc",
                },
                skip,
                take: limit,
                include: driverBookingIncludeFormatter(),
            }),
        ]);

        return returnFormatter(true, driverBookingHistoryFetchedSuccessMessage, {
            items: bookings.map((booking) => driverBookingResponseFormatter(booking)),
            pagination: {
                page,
                limit,
                total,
                totalPages: Math.max(1, Math.ceil(total / limit)),
            },
        });
    } catch (error) {
        console.error("getDriverBookingHistoryHelper error :", error);
        return returnFormatter(false, driverBookingHistoryFetchFailedMessage, error);
    }
};

export const getDriverScheduledBookingHelper = async (driverId, query = {}) => {
    try {
        const validation = await validateDriverContext(driverId);

        if (!validation.status) {
            return validation;
        }

        const { page, limit } = parseHistoryQuery(query);
        const skip = (page - 1) * limit;

        const where = {
            driverId,
            isScheduled: true,
            status: {
                in: ["SCHEDULED", "SCHEDULED_CONFIRMED"],
            },
        };

        const [total, bookings] = await Promise.all([
            prisma.booking.count({ where }),
            prisma.booking.findMany({
                where,
                orderBy: [
                    {
                        scheduledAt: "asc",
                    },
                    {
                        createdAt: "desc",
                    },
                ],
                skip,
                take: limit,
                include: driverBookingIncludeFormatter(),
            }),
        ]);

        return returnFormatter(true, driverScheduledBookingFetchedSuccessfullyMessage, {
            items: bookings.map((booking) => driverBookingResponseFormatter(booking)),
            pagination: {
                page,
                limit,
                total,
                totalPages: Math.max(1, Math.ceil(total / limit)),
            },
        });
    } catch (error) {
        console.error("getDriverScheduledBookingHelper error :", error);
        return returnFormatter(false, driverScheduledBookingFetchFailedMessage, error);
    }
};

export const getDriverCancellationReasonsHelper = async () => {
    try {
        return returnFormatter(
            true,
            driverCancellationReasonsFetchedSuccessfullyMessage,
            driverCancellationReasons,
        );
    } catch (error) {
        console.error("getDriverCancellationReasonsHelper error :", error);
        return returnFormatter(false, driverCancellationReasonsFetchFailedMessage, error);
    }
};

export const getDriverUpcomingAndOngoingRidesHelper = async (driverId, merchantId = null) => {
    try {
        const validation = await validateDriverContext(driverId);
        if (!validation.status) {
            return validation;
        }

        const where = {
            driverId,
            status: {
                in: ["ACCEPTED", "ARRIVED", "IN_PROGRESS", "SCHEDULED", "SCHEDULED_CONFIRMED"],
            },
        };

        if (merchantId) {
            where.merchantId = merchantId;
        }

        const bookings = await prisma.booking.findMany({
            where,
            include: {
                passenger: true,
                vehicle: true,
                vehicleCategory: true,
                stops: {
                    orderBy: { stopOrder: "asc" },
                },
            },
            orderBy: [
                { createdAt: "desc" },
            ],
        });

        // Priority sorting: Ongoing rides (IN_PROGRESS, ARRIVED) first, then upcoming
        const ongoingOrder = { IN_PROGRESS: 1, ARRIVED: 2, ACCEPTED: 3, SCHEDULED_CONFIRMED: 4, SCHEDULED: 5 };
        const sortedBookings = [...bookings].sort((a, b) => {
            const rankA = ongoingOrder[a.status] || 99;
            const rankB = ongoingOrder[b.status] || 99;
            if (rankA !== rankB) return rankA - rankB;
            return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
        });

        return returnFormatter(
            true,
            "Driver rides fetched successfully.",
            driverRidesListFormatter(sortedBookings),
        );
    } catch (error) {
        console.error("getDriverUpcomingAndOngoingRidesHelper error:", error);
        return returnFormatter(false, "Failed to fetch driver rides.", error);
    }
};

export const getDriverCleanBookingByIdHelper = async (bookingId, driverId, merchantId = null) => {
    try {
        if (!bookingId) {
            return returnFormatter(false, bookingIdRequiredMessage, null);
        }

        const validation = await validateDriverContext(driverId);
        if (!validation.status) {
            return validation;
        }

        const where = {
            bookingId,
            driverId,
        };

        if (merchantId) {
            where.merchantId = merchantId;
        }

        const booking = await prisma.booking.findFirst({
            where,
            include: {
                passenger: true,
                vehicle: true,
                vehicleCategory: true,
                stops: {
                    orderBy: { stopOrder: "asc" },
                },
            },
        });

        if (!booking) {
            return returnFormatter(false, driverBookingNotFoundMessage, null);
        }

        return returnFormatter(
            true,
            driverBookingFetchedSuccessMessage,
            driverRideCleanFormatter(booking),
        );
    } catch (error) {
        console.error("getDriverCleanBookingByIdHelper error:", error);
        return returnFormatter(false, driverBookingFetchFailedMessage, error);
    }
};

export const updateDriverRideStatusHelper = async (
    bookingId,
    driverId,
    payload = {},
    merchantId = null,
) => {
    try {
        if (!bookingId) {
            return {
                ...returnFormatter(false, "Booking ID is required.", null),
                code: 400,
            };
        }

        const validation = await validateDriverContext(driverId);
        if (!validation.status) {
            return {
                ...validation,
                code: 404,
            };
        }

        const booking = await prisma.booking.findUnique({
            where: { bookingId },
            include: {
                passenger: true,
                vehicle: true,
                vehicleCategory: true,
                promoCode: true,
                parcelDetail: true,
                outstationRideDetail: true,
            },
        });

        if (!booking) {
            return {
                ...returnFormatter(false, "Booking not found.", null),
                code: 404,
            };
        }

        // Strict Driver Ownership Isolation: Driver can only update rides they own
        if (booking.driverId !== driverId) {
            return {
                ...returnFormatter(
                    false,
                    "You are not authorized to update this ride. You do not own this ride.",
                    null,
                ),
                code: 403,
            };
        }

        // Multi-tenant merchant isolation check (if scoped)
        if (merchantId && booking.merchantId && booking.merchantId !== merchantId) {
            return {
                ...returnFormatter(
                    false,
                    "You are not authorized to update this ride for this merchant.",
                    null,
                ),
                code: 403,
            };
        }

        const rawAction = String(payload?.status || payload?.action || "").trim().toUpperCase();

        const isStartAction = ["START", "IN_PROGRESS"].includes(rawAction);
        const isCompleteAction = ["COMPLETE", "COMPLETED"].includes(rawAction);

        if (!isStartAction && !isCompleteAction) {
            return {
                ...returnFormatter(
                    false,
                    "Invalid ride status transition. Allowed actions are START (IN_PROGRESS) or COMPLETE (COMPLETED).",
                    null,
                ),
                code: 400,
            };
        }

        // -------------------------------------------------------------
        // ACTION 1: START RIDE (IN_PROGRESS)
        // -------------------------------------------------------------
        if (isStartAction) {
            const startableStatuses = ["ACCEPTED", "SCHEDULED_CONFIRMED", "ARRIVED"];

            if (!startableStatuses.includes(booking.status)) {
                if (booking.status === "IN_PROGRESS") {
                    return {
                        ...returnFormatter(false, "Ride is already in progress.", null),
                        code: 400,
                    };
                }
                if (booking.status === "COMPLETED") {
                    return {
                        ...returnFormatter(false, "Ride is already completed.", null),
                        code: 400,
                    };
                }
                if (booking.status === "CANCELED") {
                    return {
                        ...returnFormatter(false, "Cannot start a cancelled ride.", null),
                        code: 400,
                    };
                }
                return {
                    ...returnFormatter(
                        false,
                        `Ride cannot be started in its current status: ${booking.status}.`,
                        null,
                    ),
                    code: 400,
                };
            }

            const isParcel = booking.bookingType === "PARCEL";
            const ongoingConflict = await prisma.booking.findFirst({
                where: {
                    driverId,
                    bookingId: { not: bookingId },
                    status: { in: ["ARRIVED", "IN_PROGRESS"] },
                },
                select: { bookingId: true },
            });
            if (ongoingConflict) {
                return {
                    ...returnFormatter(
                        false,
                        "Please complete your ongoing trip before starting the next ride.",
                        null,
                    ),
                    code: 400,
                };
            }
            const isParcelPickupUnpaid =
                isParcel &&
                String(booking.parcelDetail?.payAt || "").toUpperCase() === "PICKUP" &&
                booking.paymentStatus !== "PAID" &&
                booking.cashCollectionStatus !== "SETTLED";

            if (isParcelPickupUnpaid) {
                return {
                    ...returnFormatter(
                        false,
                        "Payment is pending at pickup. Please collect cash payment or switch payment to drop before starting the ride.",
                        null,
                    ),
                    code: 400,
                };
            }

            // OTP Validation:
            // Driver can start the ride with or without rideOtp.
            // If provided and booking has an OTP configured, verify it is not incorrect.
            const bookingRideOtp = booking.startOtp || booking.passenger?.rideOtp || null;
            const providedOtp = payload?.rideOtp || payload?.otp ? String(payload.rideOtp || payload.otp).trim() : null;

            if (providedOtp && bookingRideOtp && providedOtp !== String(bookingRideOtp).trim()) {
                return {
                    ...returnFormatter(
                        false,
                        "Invalid ride OTP. Please verify the code with the passenger.",
                        null,
                    ),
                    code: 400,
                };
            }

            const updatedBooking = await prisma.booking.update({
                where: { bookingId },
                data: {
                    status: "IN_PROGRESS",
                    startedAt: booking.startedAt || new Date(),
                },
                include: {
                    passenger: true,
                    vehicle: true,
                    vehicleCategory: true,
                },
            });

            await createBookingStatusLogHelper({
                bookingId,
                status: "IN_PROGRESS",
                title: "Trip started",
                description: "Your trip has started.",
                source: "DRIVER",
            }).catch((err) => console.error("Error creating booking status log:", err));

            initializeBookingTripTracking(bookingId, updatedBooking, driverId).catch((err) =>
                console.error("[DriverBookingStart:InitTrackingError]:", err.message)
            );

            realtimeService.emitToDriver(driverId, "driver.booking.updated", {
                bookingId,
                status: "IN_PROGRESS",
            });
            if (updatedBooking.passengerId) {
                realtimeService.emitToPassenger(updatedBooking.passengerId, "booking.trip_started", {
                    bookingId,
                    bookingType: updatedBooking.bookingType,
                    status: "IN_PROGRESS",
                });
            }
            realtimeService.emitToBooking(bookingId, "booking.trip_started", {
                bookingId,
                status: "IN_PROGRESS",
            });

            if (updatedBooking.passengerId) {
                console.log(`[NotificationTrigger: TripStarted] Notifying passenger ${updatedBooking.passengerId} for booking ${bookingId}`);
                await sendPushNotification(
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

            return {
                ...returnFormatter(
                    true,
                    "Ride started successfully.",
                    driverRideCleanFormatter(updatedBooking),
                ),
                code: 200,
            };
        }

        // -------------------------------------------------------------
        // ACTION 2: COMPLETE RIDE (COMPLETED)
        // -------------------------------------------------------------
        if (isCompleteAction) {
            const completableStatuses = ["IN_PROGRESS", "RETURN_IN_PROGRESS"];

            if (!completableStatuses.includes(booking.status)) {
                if (["ACCEPTED", "SCHEDULED_CONFIRMED", "ARRIVED"].includes(booking.status)) {
                    return {
                        ...returnFormatter(
                            false,
                            "Ride cannot be completed before it is started.",
                            null,
                        ),
                        code: 400,
                    };
                }
                if (booking.status === "COMPLETED") {
                    return {
                        ...returnFormatter(false, "Ride is already completed.", null),
                        code: 400,
                    };
                }
                if (booking.status === "CANCELED") {
                    return {
                        ...returnFormatter(false, "Cannot complete a cancelled ride.", null),
                        code: 400,
                    };
                }
                return {
                    ...returnFormatter(
                        false,
                        `Ride cannot be completed in its current status: ${booking.status}.`,
                        null,
                    ),
                    code: 400,
                };
            }

            const completedAt = new Date();
            const { elapsedMinutes, actualDistance } = await resolveCompletionDistanceAndDuration({
                booking,
                payload,
                completedAt,
                dropLat: payload?.latitude !== undefined && payload?.latitude !== null && payload?.latitude !== "" ? Number(payload.latitude) : null,
                dropLong: payload?.longitude !== undefined && payload?.longitude !== null && payload?.longitude !== "" ? Number(payload.longitude) : null,
            });
            const completedFareBreakdownSnapshot = buildCompletedFareBreakdownSnapshot(
                booking.fareBreakdownSnapshot,
                booking,
                { actualDistance, elapsedMinutes }
            );

            const completedBooking = await prisma.$transaction(async (tx) => {
                const bUpdate = await tx.booking.update({
                    where: { bookingId },
                    data: {
                        status: "COMPLETED",
                        completedAt,
                        actualDistance,
                        bookingDuration: elapsedMinutes,
                        fareBreakdownSnapshot: completedFareBreakdownSnapshot,
                        trackingTokenExpiresAt: completedAt,
                    },
                    include: {
                        passenger: true,
                        vehicle: true,
                        vehicleCategory: true,
                    },
                });

                await syncDriverAvailability(driverId, tx);

                await markRewardRedemptionAppliedForBooking({
                    bookingId,
                    tx,
                }).catch(() => null);

                await ensureRideInvoiceForBooking(tx, bUpdate);

                await recordDriverReferralProgressHelper(
                    driverId,
                    bUpdate.merchantId || null,
                    tx,
                ).catch(() => null);

                await awardMilestoneRewards(
                    {
                        ownerType: "DRIVER",
                        userId: driverId,
                        merchantId: bUpdate.merchantId || null,
                    },
                    tx,
                ).catch(() => null);

                if (bUpdate.passengerId) {
                    await recordReferralProgress(
                        {
                            referralType: "RIDER",
                            refereeUserId: bUpdate.passengerId,
                            merchantId: bUpdate.merchantId || null,
                        },
                        tx,
                    ).catch(() => null);

                    await awardMilestoneRewards(
                        {
                            ownerType: "USER",
                            userId: bUpdate.passengerId,
                            merchantId: bUpdate.merchantId || null,
                        },
                        tx,
                    ).catch(() => null);

                    await settlePassengerPendingCancellationFees(
                        bUpdate.passengerId,
                        bUpdate.bookingId,
                    ).catch(() => null);
                }

                return bUpdate;
            });

            await createBookingStatusLogHelper({
                bookingId,
                status: "COMPLETED",
                title: "Trip completed",
                description: "Your trip has been completed successfully.",
                source: "DRIVER",
            }).catch((err) => console.error("Error creating booking status log:", err));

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
            if (completedBooking.passengerId) {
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
            }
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
                await sendPushNotification(
                    completedBooking.passengerId,
                    roleEnum.PASSENGER,
                    "Trip Completed",
                    "Your trip has been completed successfully.",
                    {
                        type: "booking.trip_completed",
                        bookingId,
                    },
                ).then((res) => {
                    console.log(`[NotificationTrigger: TripCompleted] Push dispatch for passenger ${completedBooking.passengerId}:`, res?.sent ? 'SENT' : `NOT_SENT (${res?.reason || res?.error})`);
                }).catch((err) => console.error(`[NotificationTrigger: TripCompleted] Error sending to passenger ${completedBooking.passengerId}:`, err?.message));
            }

            return {
                ...returnFormatter(
                    true,
                    "Ride completed successfully.",
                    driverRideCleanFormatter(completedBooking),
                ),
                code: 200,
            };
        }
    } catch (error) {
        console.error("updateDriverRideStatusHelper error:", error);
        return {
            ...returnFormatter(false, "Failed to update ride status.", error),
            code: 500,
        };
    }
};

