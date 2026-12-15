import prisma from "../../../config/db.js";
import { returnFormatter } from "../../../formatters/common.formatter.js";
import { toRound2 } from "../../../utils/currency.js";
import { buildInclusiveDateRange, normalizeEndOfDay, normalizeStartOfDay } from "../../../utils/dateRange.util.js";
import {
    merchantRidesAnalyticsFormatter,
    merchantDemandAnalyticsFormatter,
    merchantTimeAnalyticsFormatter,
    merchantDaysAnalyticsFormatter,
    merchantUsersAnalyticsFormatter,
    merchantDriversAnalyticsFormatter
} from "../../../formatters/merchant/analytics/analytics.formatter.js";

const buildDateRangeWhere = (field, fromDate, toDate) => {
    const range = buildInclusiveDateRange(fromDate, toDate);
    if (!range) return {};
    return {
        [field]: range
    };
};

export const validateAnalyticsQuery = (query) => {
    let fromDate = query.fromDate ? (normalizeStartOfDay(query.fromDate) || new Date("invalid")) : null;
    let toDate = query.toDate ? (normalizeEndOfDay(query.toDate) || new Date("invalid")) : null;

    if (fromDate && isNaN(fromDate.getTime())) {
        return returnFormatter(false, "Invalid fromDate format", null);
    }
    if (toDate && isNaN(toDate.getTime())) {
        return returnFormatter(false, "Invalid toDate format", null);
    }

    // Default to last 30 days if not provided
    if (!fromDate) {
        fromDate = new Date();
        fromDate.setDate(fromDate.getDate() - 30);
    }
    if (!toDate) {
        toDate = new Date();
    }

    return returnFormatter(true, null, { fromDate, toDate });
};

// Helper for Growth Month-to-Date ranges
const getGrowthRanges = () => {
    const now = new Date();
    const currentMonthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const currentMonthEnd = now;

    const lastMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const maxDaysInLastMonth = new Date(now.getFullYear(), now.getMonth(), 0).getDate();
    const lastMonthEndDay = Math.min(now.getDate(), maxDaysInLastMonth);
    const lastMonthEnd = new Date(now.getFullYear(), now.getMonth() - 1, lastMonthEndDay, now.getHours(), now.getMinutes(), now.getSeconds());

    return {
        currentMonth: { gte: currentMonthStart, lte: currentMonthEnd },
        lastMonth: { gte: lastMonthStart, lte: lastMonthEnd }
    };
};

export const getRidesAnalyticsHelper = async (merchantId, query, merchantFeatures = {}) => {
    try {
        const val = validateAnalyticsQuery(query);
        if (!val.status) return val;
        const { fromDate, toDate } = val.data;

        // Fetch completed bookings in range
        const bookings = await prisma.booking.findMany({
            where: {
                merchantId,
                status: "COMPLETED",
                ...buildDateRangeWhere("createdAt", fromDate, toDate)
            },
            select: {
                bookingType: true,
                finalFare: true,
                fare: true,
                subtotal: true,
                tipAmount: true
            }
        });

        // Initialize counters (only for allowed features)
        const types = {};
        if (merchantFeatures['LOCAL_RIDE']?.enabled) types.NORMAL = { label: "Local", count: 0, revenue: 0 };
        if (merchantFeatures['OUTSTATION']?.enabled) types.OUTSTATION = { label: "Outstation", count: 0, revenue: 0 };
        if (merchantFeatures['AIRPORT']?.enabled) types.AIRPORT = { label: "Airport", count: 0, revenue: 0 };
        if (merchantFeatures['RENTAL']?.enabled) types.RENTAL = { label: "Rental", count: 0, revenue: 0 };
        if (merchantFeatures['PARCEL']?.enabled) types.PARCEL = { label: "Parcel", count: 0, revenue: 0 };

        let totalRides = 0;
        bookings.forEach(b => {
            const t = types[b.bookingType];
            if (t) {
                t.count++;
                const rev = Number(b.finalFare ?? b.fare ?? b.subtotal ?? 0) + Number(b.tipAmount ?? 0);
                t.revenue = toRound2(t.revenue + rev);
                totalRides++;
            }
        });

        let totalRevenue = 0;
        const summary = Object.values(types).map(t => {
            totalRevenue = toRound2(totalRevenue + t.revenue);
            return {
                type: t.label,
                count: t.count,
                revenue: toRound2(t.revenue),
                percentage: totalRides > 0 ? ((t.count / totalRides) * 100).toFixed(0) + "%" : "0%"
            };
        });

        summary.unshift({
            type: "Total",
            count: totalRides,
            revenue: toRound2(totalRevenue),
            percentage: "100%"
        });

        const pie = Object.values(types).map(t => ({
            label: t.label,
            value: t.count,
            percentage: totalRides > 0 ? (t.count / totalRides) * 100 : 0
        }));

        return returnFormatter(true, "Rides analytics fetched successfully", merchantRidesAnalyticsFormatter(summary, pie));
    } catch (error) {
        console.error("getRidesAnalyticsHelper error:", error);
        return returnFormatter(false, "Failed to fetch rides analytics", error);
    }
};

export const getDemandAnalyticsHelper = async (merchantId, query) => {
    try {
        const val = validateAnalyticsQuery(query);
        if (!val.status) return val;
        const { fromDate, toDate } = val.data;

        // Fetch all bookings (any status) in range
        const bookings = await prisma.booking.findMany({
            where: {
                merchantId,
                ...buildDateRangeWhere("createdAt", fromDate, toDate)
            },
            select: {
                bookingId: true,
                status: true,
                driverId: true,
                pickupCity: {
                    select: { name: true }
                }
            }
        });

        const totalRequests = bookings.length;
        const completed = bookings.filter(b => b.status === "COMPLETED").length;
        const cancelled = bookings.filter(b => b.status === "CANCELED").length;

        const fulfillmentRate = totalRequests > 0 ? (completed / totalRequests) * 100 : 0;
        const cancellationRate = totalRequests > 0 ? (cancelled / totalRequests) * 100 : 0;

        // Group by City/Zone to find busiest
        const zoneCounts = {};
        bookings.forEach(b => {
            const zName = b.pickupCity?.name || "Main Area";
            zoneCounts[zName] = (zoneCounts[zName] || 0) + 1;
        });
        let busiestZone = "N/A";
        let maxCount = 0;
        Object.entries(zoneCounts).forEach(([zone, count]) => {
            if (count > maxCount) {
                maxCount = count;
                busiestZone = zone;
            }
        });

        // Stage Funnel: Total Requests -> Accepted Requests -> Completed Rides
        const accepted = bookings.filter(b => b.driverId !== null).length;

        const funnel = [
            { stage: "Total Requests", count: totalRequests, percentage: 100 },
            { stage: "Accepted Requests", count: accepted, percentage: totalRequests > 0 ? (accepted / totalRequests) * 100 : 0 },
            { stage: "Completed Rides", count: completed, percentage: totalRequests > 0 ? (completed / totalRequests) * 100 : 0 }
        ];

        const summary = {
            totalRequests,
            fulfillmentRate,
            cancellationRate,
            busiestZone
        };

        return returnFormatter(true, "Demand analytics fetched successfully", merchantDemandAnalyticsFormatter(summary, funnel));
    } catch (error) {
        console.error("getDemandAnalyticsHelper error:", error);
        return returnFormatter(false, "Failed to fetch demand analytics", error);
    }
};

export const getTimeAnalyticsHelper = async (merchantId, query) => {
    try {
        const val = validateAnalyticsQuery(query);
        if (!val.status) return val;
        const { fromDate, toDate } = val.data;

        // Fetch completed bookings — use completedAt for accurate ride hour distribution
        const bookings = await prisma.booking.findMany({
            where: {
                merchantId,
                status: "COMPLETED",
                completedAt: {
                    ...(fromDate ? { gte: new Date(fromDate) } : {}),
                    ...(toDate ? { lte: new Date(toDate) } : {})
                }
            },
            select: {
                completedAt: true
            }
        });

        // Initialize 2-hour interval bins
        const bins = {
            "6AM": 0, "8AM": 0, "10AM": 0, "12PM": 0, "2PM": 0, "4PM": 0, "6PM": 0, "8PM": 0, "10PM": 0, "12AM": 0, "2AM": 0, "4AM": 0
        };

        bookings.forEach(b => {
            if (!b.completedAt) return;
            const hr = b.completedAt.getHours();

            let label = "12AM";
            if (hr >= 5 && hr < 7) label = "6AM";
            else if (hr >= 7 && hr < 9) label = "8AM";
            else if (hr >= 9 && hr < 11) label = "10AM";
            else if (hr >= 11 && hr < 13) label = "12PM";
            else if (hr >= 13 && hr < 15) label = "2PM";
            else if (hr >= 15 && hr < 17) label = "4PM";
            else if (hr >= 17 && hr < 19) label = "6PM";
            else if (hr >= 19 && hr < 21) label = "8PM";
            else if (hr >= 21 && hr < 23) label = "10PM";
            else if (hr >= 23 || hr < 1) label = "12AM";
            else if (hr >= 1 && hr < 3) label = "2AM";
            else if (hr >= 3 && hr < 5) label = "4AM";

            bins[label]++;
        });

        const chart = Object.entries(bins).map(([label, count]) => ({
            label,
            count
        }));

        return returnFormatter(true, "Hourly analytics fetched successfully", merchantTimeAnalyticsFormatter(chart));
    } catch (error) {
        console.error("getTimeAnalyticsHelper error:", error);
        return returnFormatter(false, "Failed to fetch hourly analytics", error);
    }
};

export const getDaysAnalyticsHelper = async (merchantId, query) => {
    try {
        const val = validateAnalyticsQuery(query);
        if (!val.status) return val;
        const { fromDate, toDate } = val.data;

        // Use completedAt for accurate day-of-week distribution (when ride actually finished)
        const bookings = await prisma.booking.findMany({
            where: {
                merchantId,
                status: "COMPLETED",
                completedAt: {
                    ...(fromDate ? { gte: new Date(fromDate) } : {}),
                    ...(toDate ? { lte: new Date(toDate) } : {})
                }
            },
            select: {
                completedAt: true
            }
        });

        const bins = {
            Mon: 0, Tue: 0, Wed: 0, Thu: 0, Fri: 0, Sat: 0, Sun: 0
        };

        const daysMap = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

        bookings.forEach(b => {
            if (!b.completedAt) return;
            const dayLabel = daysMap[b.completedAt.getDay()];
            bins[dayLabel]++;
        });

        const chart = Object.entries(bins).map(([label, count]) => ({
            label,
            count
        }));

        return returnFormatter(true, "Day-wise analytics fetched successfully", merchantDaysAnalyticsFormatter(chart));
    } catch (error) {
        console.error("getDaysAnalyticsHelper error:", error);
        return returnFormatter(false, "Failed to fetch day-wise analytics", error);
    }
};

export const getUsersAnalyticsHelper = async (merchantId, query) => {
    try {
        const val = validateAnalyticsQuery(query);
        if (!val.status) return val;
        const { fromDate, toDate } = val.data;

        // Growth metrics
        const ranges = getGrowthRanges();

        const [currMonthCount, prevMonthCount, totalUsers, bookings] = await Promise.all([
            prisma.user.count({
                where: { merchantId, userRole: "PASSENGER", isDeleted: false, createdAt: ranges.currentMonth }
            }),
            prisma.user.count({
                where: { merchantId, userRole: "PASSENGER", isDeleted: false, createdAt: ranges.lastMonth }
            }),
            prisma.user.count({
                where: { merchantId, userRole: "PASSENGER", isDeleted: false }
            }),
            prisma.booking.findMany({
                where: {
                    merchantId,
                    status: "COMPLETED",
                    ...buildDateRangeWhere("createdAt", fromDate, toDate)
                },
                select: {
                    passengerId: true,
                    ratingByDriver: true
                }
            })
        ]);

        const totalUsersGrowth = prevMonthCount > 0 ? ((currMonthCount - prevMonthCount) / prevMonthCount) * 100 : 0;

        // Active Users: unique passengers with a ride in current date range
        const activePassengersSet = new Set(bookings.map(b => b.passengerId).filter(Boolean));
        const activeUsers = activePassengersSet.size;

        // Active growth
        const [activeCurrMonth, activePrevMonth] = await Promise.all([
            prisma.booking.groupBy({
                by: ["passengerId"],
                where: { merchantId, status: "COMPLETED", createdAt: ranges.currentMonth }
            }),
            prisma.booking.groupBy({
                by: ["passengerId"],
                where: { merchantId, status: "COMPLETED", createdAt: ranges.lastMonth }
            })
        ]);
        const activeUsersGrowth = activePrevMonth.length > 0 ? ((activeCurrMonth.length - activePrevMonth.length) / activePrevMonth.length) * 100 : 0;

        // Average trips and ratings
        const completedCount = bookings.length;
        // Fix: divide by activeUsers (who actually took rides), not all registered users
        const avgTripsPerUser = activeUsers > 0 ? completedCount / activeUsers : 0;

        const ratings = bookings.map(b => b.ratingByDriver).filter(r => r !== null && r !== undefined);
        const avgRating = ratings.length > 0 ? ratings.reduce((sum, r) => sum + r, 0) / ratings.length : 0;

        // Fix N+1: fetch all passengers registered up to today, then group in JS
        const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
        const now = new Date();
        const sixMonthsAgo = new Date(now.getFullYear(), now.getMonth() - 5, 1);

        const allPassengersForChart = await prisma.user.findMany({
            where: {
                merchantId,
                userRole: "PASSENGER",
                isDeleted: false,
                createdAt: { lte: now, gte: sixMonthsAgo }
            },
            select: { createdAt: true }
        });

        // Build cumulative monthly counts in JS
        const monthlyCounts = {};
        for (let i = 5; i >= 0; i--) {
            const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
            monthlyCounts[`${d.getFullYear()}-${d.getMonth()}`] = 0;
        }
        allPassengersForChart.forEach(p => {
            const key = `${p.createdAt.getFullYear()}-${p.createdAt.getMonth()}`;
            if (key in monthlyCounts) monthlyCounts[key]++;
        });

        // Convert to cumulative chart array
        const growthChart = [];
        let cumulative = totalUsers - allPassengersForChart.length; // base = total minus last 6 months new registrations
        const sortedKeys = Object.keys(monthlyCounts);
        sortedKeys.forEach((key, idx) => {
            cumulative += monthlyCounts[key];
            const [yr, mo] = key.split("-").map(Number);
            growthChart.push({
                month: monthNames[mo],
                users: cumulative
            });
        });

        const summary = {
            totalUsers,
            totalUsersGrowth,
            activeUsers,
            activeUsersGrowth,
            avgTripsPerUser,
            avgRating
        };

        return returnFormatter(true, "Users analytics fetched successfully", merchantUsersAnalyticsFormatter(summary, growthChart));
    } catch (error) {
        console.error("getUsersAnalyticsHelper error:", error);
        return returnFormatter(false, "Failed to fetch users analytics", error);
    }
};

export const getDriversAnalyticsHelper = async (merchantId, query) => {
    try {
        const val = validateAnalyticsQuery(query);
        if (!val.status) return val;
        const { fromDate, toDate } = val.data;

        const ranges = getGrowthRanges();

        const [currMonthCount, prevMonthCount, totalDrivers, onlineNow, bookings, requests] = await Promise.all([
            prisma.user.count({
                where: { merchantId, userRole: "DRIVER", isDeleted: false, createdAt: ranges.currentMonth }
            }),
            prisma.user.count({
                where: { merchantId, userRole: "DRIVER", isDeleted: false, createdAt: ranges.lastMonth }
            }),
            prisma.user.count({
                where: { merchantId, userRole: "DRIVER", isDeleted: false }
            }),
            prisma.driverProfile.count({
                where: {
                    isOnline: true,
                    user: { merchantId }
                }
            }),
            prisma.booking.findMany({
                where: {
                    merchantId,
                    ...buildDateRangeWhere("createdAt", fromDate, toDate)
                },
                select: {
                    status: true,
                    ratingByPassenger: true
                }
            }),
            prisma.bookingRequest.findMany({
                where: {
                    driver: { user: { merchantId } },
                    ...buildDateRangeWhere("createdAt", fromDate, toDate)
                },
                select: {
                    status: true
                }
            })
        ]);

        const totalDriversGrowth = prevMonthCount > 0 ? ((currMonthCount - prevMonthCount) / prevMonthCount) * 100 : 0;

        const completedBookings = bookings.filter(b => b.status === "COMPLETED");
        const completedCount = completedBookings.length;
        const avgTrips = totalDrivers > 0 ? completedCount / totalDrivers : 0;

        const ratings = completedBookings.map(b => b.ratingByPassenger).filter(r => r !== null && r !== undefined);
        const avgRating = ratings.length > 0 ? ratings.reduce((sum, r) => sum + r, 0) / ratings.length : 0;

        // Acceptance Rate
        const totalReq = requests.length;
        const acceptedReq = requests.filter(r => r.status === "ACCEPTED").length;
        const acceptanceRate = totalReq > 0 ? (acceptedReq / totalReq) * 100 : 0;

        // Completion Rate
        const totalAssigned = bookings.filter(b => b.status === "COMPLETED" || b.status === "CANCELED").length;
        const completionRate = totalAssigned > 0 ? (completedCount / totalAssigned) * 100 : 0;

        const onTimeRate = 0; // TODO: Implement real on-time tracking logic
        const avgRatingPercent = avgRating > 0 ? (avgRating / 5) * 100 : 0;

        const summary = {
            totalDrivers,
            totalDriversGrowth,
            onlineNow,
            avgRating,
            avgTrips
        };

        const performanceMetrics = {
            acceptanceRate,
            completionRate,
            onTimeRate,
            avgRatingPercent
        };

        return returnFormatter(true, "Drivers analytics fetched successfully", merchantDriversAnalyticsFormatter(summary, performanceMetrics));
    } catch (error) {
        console.error("getDriversAnalyticsHelper error:", error);
        return returnFormatter(false, "Failed to fetch drivers analytics", error);
    }
};

export const exportAnalyticsHelper = async (merchantId, query) => {
    try {
        const [rides, demand, time, days, users, drivers] = await Promise.all([
            getRidesAnalyticsHelper(merchantId, query),
            getDemandAnalyticsHelper(merchantId, query),
            getTimeAnalyticsHelper(merchantId, query),
            getDaysAnalyticsHelper(merchantId, query),
            getUsersAnalyticsHelper(merchantId, query),
            getDriversAnalyticsHelper(merchantId, query)
        ]);

        return returnFormatter(true, "Analytics export data generated", {
            rides: rides.status ? rides.data : null,
            demand: demand.status ? demand.data : null,
            time: time.status ? time.data : null,
            days: days.status ? days.data : null,
            users: users.status ? users.data : null,
            drivers: drivers.status ? drivers.data : null
        });
    } catch (error) {
        console.error("exportAnalyticsHelper error:", error);
        return returnFormatter(false, "Failed to compile export data", error);
    }
};
