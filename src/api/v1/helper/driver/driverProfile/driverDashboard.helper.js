import prisma from "../../../config/db.js";
import { returnFormatter } from "../../../formatters/common.formatter.js";
import { resolveDriverId, validateDriverContext } from "../common/driverContext.helper.js";
import { toRound2 } from "../../../utils/currency.js";
import {
    driverAuthenticationRequiredMessage,
    driverDashboardSummaryFetchedSuccessfullyMessage,
    failedToFetchDriverDashboardSummaryMessage,
} from "../../../constants/driverMessage.constant.js";

const toNumber = (value) => toRound2(value);

/**
 * Helper to fetch Driver Dashboard Summary
 * Provides:
 * 1. Online / Offline Status
 * 2. Today's Earnings
 * 3. Today's Total Trips Count
 * 4. Today's Online Time
 * 5. Overall Rating
 * 6. Single Next Upcoming Scheduled Ride (date, time, pickup, drop, serviceType)
 */
export const getDriverDashboardSummaryHelper = async (user) => {
    try {
        const userId = resolveDriverId(user);

        if (!userId) {
            return returnFormatter(false, driverAuthenticationRequiredMessage, null);
        }

        const validation = await validateDriverContext(userId);
        if (!validation.status) {
            return validation;
        }

        const driver = validation.data;

        // Calculate today's date range (00:00:00.000 to 23:59:59.999 local time)
        const now = new Date();
        const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
        const todayEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);

        // Active lookup threshold for scheduled rides (up to 60 minutes in past grace window or future)
        const scheduledGraceThreshold = new Date(now.getTime() - 60 * 60 * 1000);

        const [
            todayTripStats,
            activityLogs,
            reviewStats,
            upcomingScheduledBooking,
        ] = await Promise.all([
            // 2 & 3. Today's Earnings & Completed Trips Count
            prisma.booking.aggregate({
                where: {
                    driverId: userId,
                    status: "COMPLETED",
                    OR: [
                        { completedAt: { gte: todayStart, lte: todayEnd } },
                        { completedAt: null, createdAt: { gte: todayStart, lte: todayEnd } },
                    ],
                },
                _count: {
                    bookingId: true,
                },
                _sum: {
                    finalFare: true,
                },
            }).catch((err) => {
                console.error("getDriverDashboardSummary todayTripStats error:", err);
                return { _count: { bookingId: 0 }, _sum: { finalFare: 0 } };
            }),

            // 4. Today's Online Time (Activity logs)
            prisma.driverActivityLog.findMany({
                where: {
                    driverId: userId,
                    onlineAt: { lte: todayEnd },
                    OR: [
                        { offlineAt: null },
                        { offlineAt: { gte: todayStart } },
                    ],
                },
                select: {
                    onlineAt: true,
                    offlineAt: true,
                },
            }).catch((err) => {
                console.error("getDriverDashboardSummary activityLogs error:", err);
                return [];
            }),

            // 5. Overall Rating from passenger reviews
            prisma.review.aggregate({
                where: {
                    targetId: userId,
                    targetType: "DRIVER",
                    isSkipped: false,
                    status: "SUBMITTED",
                    rating: { gt: 0 },
                },
                _avg: { rating: true },
                _count: { rating: true },
            }).catch((err) => {
                console.error("getDriverDashboardSummary reviewStats error:", err);
                return { _avg: { rating: null }, _count: { rating: 0 } };
            }),

            // 6. Only 1 upcoming scheduled ride that will activate first
            prisma.booking.findFirst({
                where: {
                    driverId: userId,
                    isScheduled: true,
                    status: {
                        in: ["SCHEDULED", "SCHEDULED_CONFIRMED", "ACCEPTED"],
                    },
                    scheduledAt: {
                        gte: scheduledGraceThreshold,
                    },
                },
                orderBy: [
                    { scheduledAt: "asc" },
                    { createdAt: "desc" },
                ],
                select: {
                    bookingId: true,
                    displayId: true,
                    bookingType: true,
                    scheduledAt: true,
                    pickupAddress: true,
                    dropAddress: true,
                    status: true,
                },
            }).catch((err) => {
                console.error("getDriverDashboardSummary upcomingScheduledBooking error:", err);
                return null;
            }),
        ]);

        // 1. Online / Offline Status
        const isOnline = Boolean(driver.isOnline);
        const isAvailable = Boolean(driver.isAvailable);
        const onlineStatus = isOnline ? "ONLINE" : "OFFLINE";
        const accountStatus = driver.status || "ACTIVE";

        // 2 & 3. Today's Earnings and Total Trips Count
        const todayTripsCount = todayTripStats?._count?.bookingId || 0;
        const todayEarnings = toNumber(todayTripStats?._sum?.finalFare || 0);

        // 4. Online Time calculation
        let totalDurationMs = 0;
        for (const log of activityLogs) {
            const sessionStart = Math.max(new Date(log.onlineAt).getTime(), todayStart.getTime());
            const sessionEnd = Math.min(new Date(log.offlineAt || now).getTime(), todayEnd.getTime());
            if (sessionEnd > sessionStart) {
                totalDurationMs += (sessionEnd - sessionStart);
            }
        }
        const totalMinutes = Math.floor(totalDurationMs / (1000 * 60));
        const hours = Math.floor(totalMinutes / 60);
        const minutes = totalMinutes % 60;
        const totalSeconds = Math.floor(totalDurationMs / 1000);
        const todayOnlineTime = `${hours}h ${minutes}m`;

        // 5. Rating Overall
        const totalRatings = reviewStats?._count?.rating || 0;
        const ratingOverall = totalRatings > 0
            ? toRound2(reviewStats._avg.rating || 0)
            : 0;
        const ratingLabel = `${ratingOverall.toFixed(1)} / 5`;

        // 6. 1 Scheduled Ride details (date, time, pickup, drop, and serviceType)
        let scheduledRide = null;
        if (upcomingScheduledBooking) {
            const scheduledDate = upcomingScheduledBooking.scheduledAt
                ? new Date(upcomingScheduledBooking.scheduledAt)
                : null;

            const dateStr = scheduledDate ? scheduledDate.toISOString().split("T")[0] : null;
            const timeStr = scheduledDate
                ? scheduledDate.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", hour12: true })
                : null;

            scheduledRide = {
                bookingId: upcomingScheduledBooking.bookingId,
                displayId: upcomingScheduledBooking.displayId || upcomingScheduledBooking.bookingId,
                serviceType: upcomingScheduledBooking.bookingType || "LOCAL",
                date: dateStr,
                time: timeStr,
                pickup: upcomingScheduledBooking.pickupAddress || null,
                drop: upcomingScheduledBooking.dropAddress || null,
                pickupAddress: upcomingScheduledBooking.pickupAddress || null,
                dropAddress: upcomingScheduledBooking.dropAddress || null,
                scheduledAt: upcomingScheduledBooking.scheduledAt,
                status: upcomingScheduledBooking.status,
            };
        }

        return returnFormatter(true, driverDashboardSummaryFetchedSuccessfullyMessage, {
            // Flat convenience keys for fast front-end binding
            isOnline,
            isAvailable,
            onlineStatus,
            accountStatus,
            isMerchantOwned: Boolean(driver.isMerchantOwned),
            todayEarnings,
            todayTripsCount,
            todayOnlineTime,
            ratingOverall,
            totalRatings,
            ratingLabel,
            scheduledRide,

            // Nested structured groups
            onlineStatusDetails: {
                isOnline,
                isAvailable,
                status: onlineStatus,
                accountStatus,
                isMerchantOwned: Boolean(driver.isMerchantOwned),
            },
            todayStats: {
                earnings: todayEarnings,
                totalTrips: todayTripsCount,
                onlineTime: todayOnlineTime,
                onlineMinutes: totalMinutes,
                onlineSeconds: totalSeconds,
            },
            ratingDetails: {
                overall: ratingOverall,
                ratingLabel,
                totalRatings,
            },
        });
    } catch (error) {
        console.error("getDriverDashboardSummaryHelper error:", error);
        return returnFormatter(false, failedToFetchDriverDashboardSummaryMessage, error);
    }
};
