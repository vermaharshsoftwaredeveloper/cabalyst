import {
    dispatchScheduledBookingsReady,
    dispatchSearchingInstantBookingsReady,
    expireAndRedispatchBookingRequests,
} from "../helper/common/dispatch/bookingDispatch.helper.js";
import prisma from "../config/db.js";
import { Role } from "@prisma/client";
import { toRound2 } from "../utils/currency.js";
import realtimeService from "./realtime.service.js";
import { sendPushNotification } from "./pushNotification.service.js";
import {
    acquireWorkerLease,
    releaseWorkerLease,
    renewWorkerLease,
} from "./workerLease.service.js";
import { createBookingStatusLogHelper } from "../helper/user/ride/rideTimeline.helper.js";
import { buildBookingCancellationPayload } from "../helper/common/bookingCancellation.helper.js";
import { syncDriverAvailability } from "../helper/common/dispatch/driverMatcher.helper.js";
import {
    canSendNegativeWalletReminder,
    recordNegativeWalletReminderSent,
    buildNegativeWalletPayload,
    getMerchantMinimumWalletBalanceMap,
    NEGATIVE_WALLET_REMINDER_COOLDOWN_MS,
} from "../helper/driver/wallet/driverNegativeWallet.helper.js";

const parseDurationMs = (value, fallback, minimum = 0) => {
    const parsed = Number(value);
    if (!Number.isFinite(parsed) || parsed < minimum) {
        return fallback;
    }

    return parsed;
};

const DEFAULT_INTERVAL_MS = parseDurationMs(
    process.env.BOOKING_WORKER_INTERVAL_MS,
    10000,
    5000,
);

// Non-scheduled instant search timeout: 2 minutes default (120,000 ms)
const DEFAULT_NON_SCHEDULED_SEARCH_TIMEOUT_MS = parseDurationMs(
    process.env.NON_SCHEDULED_SEARCH_TIMEOUT_MS || process.env.BOOKING_SEARCH_TIMEOUT_MS,
    2 * 60 * 1000,
    10 * 1000,
);

// Scheduled ride grace past scheduled departure time: default 0 ms (cancels at departure time after 30 mins search)
const DEFAULT_SCHEDULED_BOOKING_GRACE_MS = parseDurationMs(
    process.env.BOOKING_SCHEDULED_GRACE_MS,
    0,
    0,
);

// Abandoned booking timeout (for rides where driver was already assigned but inactive): 1 hour default
const DEFAULT_ABANDONED_BOOKING_TIMEOUT_MS = parseDurationMs(
    process.env.BOOKING_STUCK_TIMEOUT_MS,
    60 * 60 * 1000,
    60 * 1000,
);
const DEFAULT_NEGATIVE_WALLET_CHECK_INTERVAL_MS = parseDurationMs(
    process.env.NEGATIVE_WALLET_CHECK_INTERVAL_MS,
    30 * 1000,
    10 * 1000,
);
const WORKER_LEASE_KEY = "cabalyst:worker:booking-request-cycle";

let bookingRequestWorkerTimer = null;
let workerCycleInFlight = null;
let lastNegativeWalletCheckAt = 0;

const completeStuckBooking = async (booking) => {
    const isScheduled = Boolean(booking.isScheduled);
    const hasDriver = Boolean(booking.driverId);

    let cancellationReason = "";
    if (isScheduled) {
        cancellationReason = hasDriver
            ? "System Cancel: Scheduled ride expired due to inactivity past departure time"
            : "System Cancel: No driver accepted the scheduled ride within 30 minutes before departure";
    } else {
        cancellationReason = hasDriver
            ? "System Cancel: Booking expired due to inactivity in un-operational status"
            : "System Cancel: No driver accepted the ride within 2 minutes of search";
    }

    const cancelledAt = new Date();

    try {
        await prisma.$transaction(async (tx) => {
            await tx.booking.update({
                where: {
                    bookingId: booking.bookingId,
                },
                data: {
                    status: "CANCELED",
                    cancellationReason,
                    cancelledAt,
                    updatedAt: cancelledAt,
                },
            });

            await tx.bookingRequest.updateMany({
                where: {
                    bookingId: booking.bookingId,
                    status: {
                        in: ["SENT", "PENDING"],
                    },
                },
                data: {
                    status: "MISSED",
                },
            });

            if (booking.bookingType === "OUTSTATION") {
                await tx.outstationRideDetail.updateMany({
                    where: { bookingId: booking.bookingId },
                    data: {
                        currentStage: "CANCELLED",
                        isPaused: false,
                        pausedAt: null,
                        pausedReason: null,
                        pausedFromStage: null,
                    },
                });
                await tx.outstationRideStatusLog.create({
                    data: {
                        bookingId: booking.bookingId,
                        status: "CANCELLED",
                        note: cancellationReason,
                        updatedByType: "SYSTEM",
                        updatedById: "SYSTEM",
                    },
                });
            } else if (booking.bookingType === "RENTAL") {
                await tx.rentalRideDetail.updateMany({
                    where: { bookingId: booking.bookingId },
                    data: {
                        currentStage: "CANCELLED",
                    },
                });
                await tx.rentalRideStatusLog.create({
                    data: {
                        bookingId: booking.bookingId,
                        status: "CANCELLED",
                        note: cancellationReason,
                        updatedByType: "SYSTEM",
                        updatedById: "SYSTEM",
                    },
                });
            } else if (booking.bookingType === "AIRPORT") {
                await tx.airportRideDetail.updateMany({
                    where: { bookingId: booking.bookingId },
                    data: {
                        currentStage: "CANCELLED",
                    },
                });
                await tx.airportRideStatusLog.create({
                    data: {
                        bookingId: booking.bookingId,
                        status: "CANCELLED",
                        note: cancellationReason,
                        updatedByType: "SYSTEM",
                        updatedById: "SYSTEM",
                    },
                });
            }

            if (booking.driverId) {
                await syncDriverAvailability(booking.driverId, tx);
            }
        });

        await createBookingStatusLogHelper({
            bookingId: booking.bookingId,
            status: "CANCELED",
            title: "System Cancelled",
            description: cancellationReason,
            source: "SYSTEM",
        });

        const cancellationPayload = buildBookingCancellationPayload({
            bookingId: booking.bookingId,
            bookingType: booking.bookingType,
            status: "CANCELED",
            canceledBy: "NOT_CANCELED",
            cancellationReason,
            cancelledAt,
        });

        if (booking.passengerId) {
            realtimeService.emitToPassenger(booking.passengerId, "booking.cancelled", cancellationPayload);
            realtimeService.emitToPassenger(booking.passengerId, "booking.no_driver_found", {
                bookingId: booking.bookingId,
                bookingType: booking.bookingType,
                status: "CANCELED",
                terminal: true,
                reason: cancellationReason,
            });

            console.log(`[NotificationTrigger: NoDriverFound] Notifying passenger ${booking.passengerId} for booking ${booking.displayId || booking.bookingId}`);
            sendPushNotification(
                booking.passengerId,
                Role.PASSENGER,
                "No Driver Available",
                "We could not find a driver nearby for your ride request. Please try again shortly.",
                {
                    bookingId: booking.bookingId,
                    displayId: booking.displayId || booking.bookingId,
                    type: "NO_DRIVER_FOUND",
                }
            ).then((res) => {
                console.log(`[NotificationTrigger: NoDriverFound] Push dispatch for passenger ${booking.passengerId}:`, res?.sent ? 'SENT' : `NOT_SENT (${res?.reason || res?.error})`);
            }).catch((err) => {
                console.error(`[NotificationTrigger: NoDriverFound] Error sending to passenger ${booking.passengerId}:`, err?.message);
            });
        }

        if (booking.driverId) {
            realtimeService.emitToDriver(booking.driverId, "driver.booking.cancelled", cancellationPayload);
            realtimeService.emitToDriver(booking.driverId, "driver.booking.updated", {
                bookingId: booking.bookingId,
                status: "CANCELED",
                terminal: true,
                reason: cancellationReason,
            });

            console.log(`[NotificationTrigger: SystemRideCancelled] Notifying driver ${booking.driverId} for booking ${booking.displayId || booking.bookingId}`);
            sendPushNotification(
                booking.driverId,
                Role.DRIVER,
                "Ride Cancelled",
                `Ride ${booking.displayId || booking.bookingId} was cancelled by system: ${cancellationReason}`,
                {
                    bookingId: booking.bookingId,
                    displayId: booking.displayId || booking.bookingId,
                    type: "BOOKING_CANCELLED",
                }
            ).then((res) => {
                console.log(`[NotificationTrigger: SystemRideCancelled] Push dispatch for driver ${booking.driverId}:`, res?.sent ? 'SENT' : `NOT_SENT (${res?.reason || res?.error})`);
            }).catch((err) => {
                console.error(`[NotificationTrigger: SystemRideCancelled] Error sending to driver ${booking.driverId}:`, err?.message);
            });
        }

        realtimeService.emitToBooking(booking.bookingId, "booking.cancelled", cancellationPayload);
        realtimeService.emitToBooking(booking.bookingId, "booking.no_driver_found", {
            bookingId: booking.bookingId,
            bookingType: booking.bookingType,
            status: "CANCELED",
            terminal: true,
            reason: cancellationReason,
        });
    } catch (error) {
        console.error(`[BookingRequestWorker] failed to cancel stuck booking ${booking.bookingId}:`, error);
    }
};

export const cleanupStuckBookings = async (
    nonScheduledTimeoutMs = DEFAULT_NON_SCHEDULED_SEARCH_TIMEOUT_MS,
    scheduledGraceMs = DEFAULT_SCHEDULED_BOOKING_GRACE_MS,
    abandonedTimeoutMs = DEFAULT_ABANDONED_BOOKING_TIMEOUT_MS,
) => {
    try {
        const now = Date.now();
        const nonScheduledThreshold = new Date(now - nonScheduledTimeoutMs);
        const scheduledThreshold = new Date(now - scheduledGraceMs);
        const abandonedThreshold = new Date(now - abandonedTimeoutMs);
        const staleBookings = await prisma.booking.findMany({
            where: {
                OR: [
                    // 1. Instant unassigned bookings searching for drivers: older than nonScheduledTimeoutMs (2 minutes)
                    {
                        driverId: null,
                        isScheduled: false,
                        createdAt: {
                            lt: nonScheduledThreshold,
                        },
                        status: {
                            in: ["SEARCHING", "WAITING", "NO_DRIVER_FOUND", "PAYMENT_REQUIRED"],
                        },
                    },
                    // 2. Scheduled unassigned bookings: reached scheduled departure time (30-min window elapsed)
                    {
                        driverId: null,
                        isScheduled: true,
                        scheduledAt: {
                            not: null,
                            lte: scheduledThreshold,
                        },
                        status: {
                            in: ["SCHEDULED", "SCHEDULED_CONFIRMED", "SEARCHING", "WAITING", "NO_DRIVER_FOUND", "PAYMENT_REQUIRED"],
                        },
                    },
                    // 3. Scheduled bookings with driver assigned but abandoned/stuck past departure grace
                    {
                        driverId: { not: null },
                        isScheduled: true,
                        scheduledAt: {
                            not: null,
                            lte: new Date(now - abandonedTimeoutMs),
                        },
                        status: {
                            in: ["SCHEDULED", "SCHEDULED_CONFIRMED", "ACCEPTED", "ARRIVED"],
                        },
                    },
                    // 4. Non-scheduled bookings with driver assigned but inactive for over 1 hour
                    {
                        driverId: { not: null },
                        isScheduled: false,
                        updatedAt: {
                            lt: abandonedThreshold,
                        },
                        status: {
                            in: ["ACCEPTED", "ARRIVED"],
                        },
                    },
                ],
            },
            select: {
                bookingId: true,
                bookingType: true,
                passengerId: true,
                driverId: true,
                isScheduled: true,
                scheduledAt: true,
            },
        });

        if (!staleBookings.length) {
            return {
                status: true,
                message: "No stuck bookings found.",
                data: {
                    checkedNonScheduledBefore: nonScheduledThreshold,
                    checkedScheduledBefore: scheduledThreshold,
                    cleaned: 0,
                },
            };
        }

        let cleaned = 0;
        for (const booking of staleBookings) {
            await completeStuckBooking(booking);
            cleaned += 1;
        }

        return {
            status: true,
            message: "Stuck bookings processed successfully.",
            data: {
                checkedNonScheduledBefore: nonScheduledThreshold,
                checkedScheduledBefore: scheduledThreshold,
                scanned: staleBookings.length,
                cleaned,
            },
        };
    } catch (error) {
        console.error("[BookingRequestWorker] stuck booking cleanup failed:", error);
        return {
            status: false,
            message: "Failed to process stuck bookings.",
            data: error,
        };
    }
};

export const processNegativeWalletDriverReminders = async () => {
    try {
        const candidateWallets = await prisma.wallet.findMany({
            where: {
                OR: [
                    { balance: { lt: 0 } },
                    {
                        user: {
                            driverProfile: {
                                isOnline: true,
                                isMerchantOwned: false,
                            },
                        },
                    },
                ],
                user: {
                    driverProfile: {
                        isNot: null,
                    },
                },
            },
            select: {
                userId: true,
                balance: true,
                user: {
                    select: {
                        merchantId: true,
                        driverProfile: {
                            select: {
                                driverId: true,
                                isOnline: true,
                                isAvailable: true,
                                isMerchantOwned: true,
                            },
                        },
                    },
                },
            },
            take: 100,
        });

        const minBalanceMap = await getMerchantMinimumWalletBalanceMap(
            candidateWallets.map((w) => w.user?.merchantId)
        );

        for (const item of candidateWallets) {
            const driverProfile = item.user?.driverProfile;
            if (!driverProfile || driverProfile.isMerchantOwned) {
                continue;
            }

            const driverId = item.userId;
            const balance = toRound2(item.balance);
            const minimumWalletBalance = minBalanceMap.get(item.user?.merchantId) ?? 0;

            if (balance >= minimumWalletBalance) {
                continue;
            }

            // If driver was still marked online in database, force offline immediately
            if (driverProfile.isOnline) {
                await prisma.driverProfile.update({
                    where: { driverId },
                    data: { isOnline: false, isAvailable: false, updatedAt: new Date() },
                }).catch(() => {});
            }

            if (canSendNegativeWalletReminder(driverId)) {
                recordNegativeWalletReminderSent(driverId);

                const payload = buildNegativeWalletPayload(driverId, balance, minimumWalletBalance);

                realtimeService.emitToDriver(driverId, "driver.wallet.negative_balance", payload);
                realtimeService.emitToDriver(driverId, "driver.status.updated", {
                    driverId,
                    isOnline: false,
                    isAvailable: false,
                    reason: "NEGATIVE_WALLET_BALANCE",
                    walletBalance: balance,
                    minimumWalletBalance,
                    message: payload.message,
                });

                sendPushNotification(
                    driverId,
                    Role.DRIVER,
                    minimumWalletBalance > 0 ? "Low Wallet Balance — Recharge Required" : "Wallet Balance Negative — Recharge Required",
                    payload.message,
                    {
                        type: "NEGATIVE_WALLET_BALANCE",
                        walletBalance: String(balance),
                        minimumWalletBalance: String(minimumWalletBalance),
                    }
                ).catch(() => {});
            }
        }

        return { status: true };
    } catch (error) {
        console.error("[BookingRequestWorker] negative wallet reminder cycle failed:", error);
        return { status: false, error };
    }
};

const runBookingRequestWorkerCycle = async ({
    nonScheduledTimeoutMs = DEFAULT_NON_SCHEDULED_SEARCH_TIMEOUT_MS,
    scheduledBookingGraceMs = DEFAULT_SCHEDULED_BOOKING_GRACE_MS,
    abandonedBookingTimeoutMs = DEFAULT_ABANDONED_BOOKING_TIMEOUT_MS,
} = {}) => {
    if (workerCycleInFlight) {
        return workerCycleInFlight;
    }

    workerCycleInFlight = (async () => {
        const lease = await acquireWorkerLease(WORKER_LEASE_KEY);
        const shouldRunWithoutLease = lease.reason === "REDIS_NOT_READY";

        if (!lease.status && !shouldRunWithoutLease) {
            return {
                status: true,
                message: "Worker cycle skipped because another instance holds the lease.",
                data: {
                    skipped: true,
                    reason: lease.reason,
                },
            };
        }

        let leaseHeartbeat = null;

        try {
            if (lease.status && lease.token) {
                leaseHeartbeat = setInterval(() => {
                    renewWorkerLease(WORKER_LEASE_KEY, lease.token).catch((error) => {
                        console.error("[BookingRequestWorker] failed to renew lease:", error);
                    });
                }, 8000);
            }

            const now = Date.now();
            const shouldCheckNegativeWallets = (now - lastNegativeWalletCheckAt) >= DEFAULT_NEGATIVE_WALLET_CHECK_INTERVAL_MS;
            if (shouldCheckNegativeWallets) {
                lastNegativeWalletCheckAt = now;
            }

            const expiryResult = await expireAndRedispatchBookingRequests();

            const workerTasks = [
                dispatchSearchingInstantBookingsReady(nonScheduledTimeoutMs),
                dispatchScheduledBookingsReady(),
                cleanupStuckBookings(nonScheduledTimeoutMs, scheduledBookingGraceMs, abandonedBookingTimeoutMs),
            ];

            if (shouldCheckNegativeWallets) {
                workerTasks.push(processNegativeWalletDriverReminders());
            }

            const [instantResult, scheduledResult, stuckResult] = await Promise.all(workerTasks);

            if (!expiryResult.status) {
                console.error("[BookingRequestWorker] expiry cycle failed:", expiryResult.message);
            }

            if (!instantResult.status) {
                console.error("[BookingRequestWorker] instant search cycle failed:", instantResult.message);
            }

            if (!scheduledResult.status) {
                console.error("[BookingRequestWorker] scheduled cycle failed:", scheduledResult.message);
            }

            if (!stuckResult.status) {
                console.error("[BookingRequestWorker] stuck cleanup cycle failed:", stuckResult.message);
            }

            if (instantResult.data?.dispatched) {
                console.log(
                    `[BookingRequestWorker] instant retry cycle matched ${instantResult.data.dispatched} bookings`,
                );
            }

            if (scheduledResult.data?.dispatched) {
                console.log(
                    `[BookingRequestWorker] scheduled dispatch cycle matched ${scheduledResult.data.dispatched} bookings`,
                );
            }

            if (stuckResult.data?.cleaned) {
                console.log(
                    `[BookingRequestWorker] stuck booking cleanup completed ${stuckResult.data.cleaned} bookings`,
                );
            }

            return {
                status: expiryResult.status && instantResult.status && scheduledResult.status && stuckResult.status,
                message: "Worker cycle processed.",
                data: {
                    skipped: false,
                    expiryResult: expiryResult.data,
                    instantResult: instantResult.data,
                    scheduledResult: scheduledResult.data,
                    stuckResult: stuckResult.data,
                    lease: shouldRunWithoutLease ? "LOCAL_FALLBACK" : "REDIS",
                },
            };
        } finally {
            if (leaseHeartbeat) {
                clearInterval(leaseHeartbeat);
            }

            if (lease.status && lease.token) {
                await releaseWorkerLease(WORKER_LEASE_KEY, lease.token).catch((error) => {
                    console.error("[BookingRequestWorker] failed to release lease:", error);
                });
            }
        }
    })();

    try {
        return await workerCycleInFlight;
    } finally {
        workerCycleInFlight = null;
    }
};

export const startBookingRequestWorker = (
    intervalMs = DEFAULT_INTERVAL_MS,
    options = {},
) => {
    if (bookingRequestWorkerTimer) {
        return bookingRequestWorkerTimer;
    }

    void runBookingRequestWorkerCycle(options).catch((error) => {
        console.error("[BookingRequestWorker] initial cycle failed:", error);
    });

    bookingRequestWorkerTimer = setInterval(async () => {
        await runBookingRequestWorkerCycle(options);
    }, intervalMs);

    console.log(`[BookingRequestWorker] started with interval ${intervalMs}ms`);
    return bookingRequestWorkerTimer;
};

export const stopBookingRequestWorker = () => {
    if (!bookingRequestWorkerTimer) return;

    clearInterval(bookingRequestWorkerTimer);
    bookingRequestWorkerTimer = null;
    console.log("[BookingRequestWorker] stopped");
};

export default {
    startBookingRequestWorker,
    stopBookingRequestWorker,
    cleanupStuckBookings,
};
