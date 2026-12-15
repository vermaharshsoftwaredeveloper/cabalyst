import { Role as roleEnum } from "@prisma/client";
import prisma from "../../../config/db.js";
import { sendPushNotification } from "../../../services/pushNotification.service.js";
import realtimeService from "../../../services/realtime.service.js";
import {
    buildDriverRequestPayloadFromRequest,
    getBookingRequestBookingInclude,
    isBookingReadyForDispatch,
    scheduledDispatchLeadMinutes,
    isBookingRequestExpired,
} from "./driverRequestPayload.helper.js";

import { findEligibleDriversForBooking } from "./driverMatcher.helper.js";
import { getBookingsWithActiveRequests } from "./bookingRequestState.helper.js";

const liveBookingStatuses = ["SEARCHING", "WAITING", "SCHEDULED", "SCHEDULED_CONFIRMED"];

const getDispatchableBookingById = async (bookingId, tx = prisma) =>
    tx.booking.findUnique({
        where: {
            bookingId: bookingId,
        },
        include: getBookingRequestBookingInclude(),
    });

const createDriverRequests = async (bookingId, driverIds, tx) => {
    if (!driverIds.length) return [];

    const now = new Date();

    // Reset previously missed/timed-out requests for Wave 2+ re-offers so TTL starts fresh
    await tx.bookingRequest.updateMany({
        where: {
            bookingId,
            driverId: {
                in: driverIds,
            },
            status: {
                in: ["MISSED", "TIMED_OUT"],
            },
        },
        data: {
            status: "SENT",
            createdAt: now,
        },
    });

    await tx.bookingRequest.createMany({
        data: driverIds.map((driverId) => ({
            bookingId,
            driverId,
            status: "SENT",
            createdAt: now,
        })),
        skipDuplicates: true,
    });

    return tx.bookingRequest.findMany({
        where: {
            bookingId,
            driverId: {
                in: driverIds,
            },
            status: {
                in: ["SENT", "PENDING"],
            },
        },
        include: {
            booking: {
                include: getBookingRequestBookingInclude(),
            },
        },
    });
};

const HARD_EXCLUDED_REQUEST_STATUSES = ["SENT", "PENDING", "ACCEPTED", "DECLINED"];
const REOFFER_ELIGIBLE_REQUEST_STATUSES = ["MISSED", "TIMED_OUT"];

const getBookingRequestDriverBuckets = async (bookingId, tx = prisma) => {
    const requests = await tx.bookingRequest.findMany({
        where: {
            bookingId,
        },
        select: {
            driverId: true,
            status: true,
        },
    });

    const hardExcludedDriverIds = [];
    const reofferCandidateDriverIds = [];
    const allRequestedDriverIds = [];

    for (const request of requests) {
        allRequestedDriverIds.push(request.driverId);
        if (REOFFER_ELIGIBLE_REQUEST_STATUSES.includes(request.status)) {
            reofferCandidateDriverIds.push(request.driverId);
        } else if (HARD_EXCLUDED_REQUEST_STATUSES.includes(request.status)) {
            hardExcludedDriverIds.push(request.driverId);
        } else {
            hardExcludedDriverIds.push(request.driverId);
        }
    }

    return {
        allRequestedDriverIds,
        hardExcludedDriverIds,
        reofferCandidateDriverIds,
    };
};

export const dispatchBookingToDrivers = async (bookingId, options = {}) => {
    const { limit = 8, radiusKm = 15, force = false } = options;

    try {
        const booking = await getDispatchableBookingById(bookingId);

        if (!booking) {
            return {
                status: false,
                message: "Booking not found for dispatch.",
                data: null,
            };
        }

        if (!liveBookingStatuses.includes(booking.status) || booking.driverId) {
            return {
                status: false,
                message: "Booking is not eligible for dispatch.",
                data: {
                    bookingId,
                    bookingStatus: booking.status,
                },
            };
        }

        if (!force && !isBookingReadyForDispatch(booking)) {
            return {
                status: true,
                message: "Scheduled booking is waiting for dispatch window.",
                data: {
                    bookingId,
                    bookingStatus: booking.status,
                    scheduledAt: booking.scheduledAt,
                    dispatchLeadMinutes: scheduledDispatchLeadMinutes,
                    requests: [],
                },
            };
        }

        const {
            allRequestedDriverIds,
            hardExcludedDriverIds,
            reofferCandidateDriverIds,
        } = await getBookingRequestDriverBuckets(bookingId);

        let eligibleDrivers = await findEligibleDriversForBooking(booking, {
            limit,
            radiusKm,
            excludeDriverIds: allRequestedDriverIds,
        });

        let isReofferWave = false;
        if (!eligibleDrivers.length && reofferCandidateDriverIds.length > 0) {
            eligibleDrivers = await findEligibleDriversForBooking(booking, {
                limit,
                radiusKm,
                excludeDriverIds: hardExcludedDriverIds,
            });
            isReofferWave = eligibleDrivers.length > 0;
        }

        if (!eligibleDrivers.length) {
            const noDriverFoundPayload = {
                bookingId: booking.bookingId,
                bookingType: booking.bookingType,
                status: booking.status,
                terminal: false,
                matchedDrivers: 0,
                exhaustedDrivers: allRequestedDriverIds.length,
            };

            if (!booking.isScheduled) {
                if (booking.passengerId) {
                    realtimeService.emitToPassenger(
                        booking.passengerId,
                        "booking.no_driver_found",
                        noDriverFoundPayload,
                    );
                }

                realtimeService.emitToBooking(booking.bookingId, "booking.no_driver_found", noDriverFoundPayload);
            }

            return {
                status: true,
                message: "No eligible drivers found for dispatch.",
                data: {
                    bookingId,
                    matchedDrivers: 0,
                    requests: [],
                    exhaustedDrivers: allRequestedDriverIds.length,
                    terminal: false,
                },
            };
        }

        const requests = await prisma.$transaction(async (tx) =>
            createDriverRequests(
                bookingId,
                eligibleDrivers.map((driver) => driver.driverId),
                tx,
            ),
        );

        const payloads = await Promise.all(
            requests.map((request) => buildDriverRequestPayloadFromRequest(request)),
        );

        if (booking.passengerId) {
            realtimeService.emitToPassenger(booking.passengerId, "booking.searching", {
                bookingId: booking.bookingId,
                bookingType: booking.bookingType,
                matchedDrivers: eligibleDrivers.length,
                status: booking.status,
            });
        }

        await Promise.allSettled(
            payloads.map((payload) => {
                realtimeService.emitToDriver(payload.driverId, "driver.request.new", payload);

                console.log(`[NotificationTrigger: NewRideRequest] Dispatching push to driver ${payload.driverId} for booking ${payload.bookingId}`);
                return sendPushNotification(
                    payload.driverId,
                    roleEnum.DRIVER,
                    "New Ride Request",
                    `${payload.rideModeLabel} request is waiting for acceptance.`,
                    {
                        type: "driver.request.new",
                        requestId: payload.requestId,
                        bookingId: payload.bookingId,
                        bookingType: payload.bookingType,
                    },
                ).then((res) => {
                    console.log(`[NotificationTrigger: NewRideRequest] Push dispatch for driver ${payload.driverId}:`, res?.sent ? 'SENT' : `NOT_SENT (${res?.reason || res?.error})`);
                }).catch((err) => {
                    console.error(`[NotificationTrigger: NewRideRequest] Error sending to driver ${payload.driverId}:`, err?.message);
                });
            }),
        );

        return {
            status: true,
            message: isReofferWave
                ? "Booking re-dispatched successfully to previously missed drivers."
                : "Booking dispatched successfully.",
            data: {
                bookingId,
                matchedDrivers: eligibleDrivers.length,
                requests: payloads,
                exhaustedDrivers: hardExcludedDriverIds.length,
                isReofferWave,
            },
        };
    } catch (error) {
        console.error("dispatchBookingToDrivers error :", error);
        return {
            status: false,
            message: "Failed to dispatch booking to drivers.",
            data: error,
        };
    }
};

export const expireAndRedispatchBookingRequests = async () => {
    try {
        const openRequests = await prisma.bookingRequest.findMany({
            where: {
                status: {
                    in: ["SENT", "PENDING"],
                },
            },
            include: {
                booking: {
                    select: {
                        bookingId: true,
                        bookingType: true,
                        isScheduled: true,
                        scheduledAt: true,
                        status: true,
                        driverId: true,
                        passengerId: true,
                    },

                },
            },
            orderBy: { 
                createdAt: "asc",
            },
        });

        const expiredRequests = openRequests.filter((request) => isBookingRequestExpired(request));

        if (!expiredRequests.length) {
            return {
                status: true,
                message: "No expired booking requests found.",
                data: {
                    expiredCount: 0,
                    redispatchedBookings: 0,
                },
            };
        }

        await prisma.bookingRequest.updateMany({
            where: {
                id: {
                    in: expiredRequests.map((request) => request.id),
                },
            },
            data: {
                status: "MISSED",
            },
        });

        expiredRequests.forEach((request) => {
            realtimeService.emitToDriver(request.driverId, "driver.request.removed", {
                bookingId: request.bookingId,
                requestId: request.id,
                reason: request.booking?.isScheduled ? "SCHEDULED_EXPIRED" : "EXPIRED",
            });
        });

        const uniqueBookingIds = [...new Set(expiredRequests.map((request) => request.bookingId))];
        let redispatchedBookings = 0;

        for (const bookingId of uniqueBookingIds) {
            const booking = expiredRequests.find((request) => request.bookingId === bookingId)?.booking;

            if (!booking) continue;
            if (!liveBookingStatuses.includes(booking.status) || booking.driverId) continue;

            const result = await dispatchBookingToDrivers(bookingId);
            if (result.status && result.data?.requests?.length) {
                redispatchedBookings += 1;
            }
        }

        return {
            status: true,
            message: "Expired booking requests processed successfully.",
            data: {
                expiredCount: expiredRequests.length,
                redispatchedBookings,
            },
        };

    } catch (error) {
        console.error("expireAndRedispatchBookingRequests error :", error);
        return {
            status: false,
            message: "Failed to process expired booking requests.",
            data: error,
        };
    }
};

export const dispatchScheduledBookingsReady = async () => {
    try {
        const now = new Date();
        const scheduledBookings = await prisma.booking.findMany({
            where: {
                isScheduled: true,
                driverId: null,
                status: {
                    in: liveBookingStatuses,
                },
                scheduledAt: {
                    not: null,
                    gt: now,
                    lte: new Date(now.getTime() + scheduledDispatchLeadMinutes * 60 * 1000),
                },
            },
            select: {
                bookingId: true,
                scheduledAt: true,
            },
            orderBy: {
                scheduledAt: "asc",
            },
        });

        if (!scheduledBookings.length) {
            return {
                status: true,
                message: "No scheduled bookings ready for dispatch.",
                data: {
                    scanned: 0,
                    dispatched: 0,
                },
            };
        }

        const bookingIds = scheduledBookings.map((booking) => booking.bookingId);
        const bookingsWithActiveRequests = await getBookingsWithActiveRequests(bookingIds);

        let dispatched = 0;

        for (const booking of scheduledBookings) {
            if (bookingsWithActiveRequests.includes(booking.bookingId)) continue;

            const result = await dispatchBookingToDrivers(booking.bookingId, { force: true });
            if (result.status && result.data?.requests?.length) {
                dispatched += 1;
            }
        }

        return {
            status: true,
            message: "Scheduled bookings processed successfully.",
            data: {
                scanned: scheduledBookings.length,
                dispatched,
            },
        };
    } catch (error) {
        console.error("dispatchScheduledBookingsReady error :", error);
        return {
            status: false,
            message: "Failed to process scheduled bookings.",
            data: error,
        };
    }
};

export const dispatchSearchingInstantBookingsReady = async (
    searchTimeoutMs = 2 * 60 * 1000,
) => {
    try {
        const threshold = new Date(Date.now() - searchTimeoutMs);
        const instantBookings = await prisma.booking.findMany({
            where: {
                isScheduled: false,
                driverId: null,
                status: {
                    in: ["SEARCHING", "WAITING"],
                },
                createdAt: {
                    gte: threshold,
                },
            },
            select: {
                bookingId: true,
                createdAt: true,
            },
            orderBy: {
                createdAt: "asc",
            },
        });

        if (!instantBookings.length) {
            return {
                status: true,
                message: "No instant searching bookings ready for dispatch.",
                data: {
                    scanned: 0,
                    dispatched: 0,
                },
            };
        }

        const bookingIds = instantBookings.map((booking) => booking.bookingId);
        const bookingsWithActiveRequests = await getBookingsWithActiveRequests(bookingIds);

        let dispatched = 0;

        for (const booking of instantBookings) {
            if (bookingsWithActiveRequests.includes(booking.bookingId)) continue;

            const result = await dispatchBookingToDrivers(booking.bookingId);
            if (result.status && result.data?.requests?.length) {
                dispatched += 1;
            }
        }

        return {
            status: true,
            message: "Instant searching bookings processed successfully.",
            data: {
                scanned: instantBookings.length,
                dispatched,
            },
        };
    } catch (error) {
        console.error("dispatchSearchingInstantBookingsReady error :", error);
        return {
            status: false,
            message: "Failed to process instant searching bookings.",
            data: error,
        };
    }
};

