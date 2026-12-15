import prisma from '../../../config/db.js';
import { returnFormatter } from '../../../formatters/common.formatter.js';
import { toRound2 } from '../../../utils/currency.js';
import { MERCHANT_ROLES } from '../../../constants/merchant.constant.js';
import {
    merchantDashboardSuccessMessage,
    merchantFeatureMapSuccessMessage,
} from '../../../constants/merchantPortalMessage.constant.js';
import {
    deriveManageDriverStatus,
    getBatchDriverDocumentSummaries,
} from '../manageDrivers/manageDriverDocument.helper.js';

const MERCHANT_ROLE_SET = new Set(MERCHANT_ROLES);

const buildMerchantFeatureMap = (features = []) =>
    Object.fromEntries(
        features.map((feature) => [
            feature.featureKey,
            {
                enabled: feature.enabled,
                config: feature.config,
            },
        ]),
    );

export const getMerchantDashboardOverviewHelper = async (merchantId) => {
    const merchant = await prisma.merchant.findFirst({
        where: {
            merchantId,
            isDeleted: false,
        },
        include: {
            featureAccesses: {
                select: {
                    featureKey: true,
                    enabled: true,
                    config: true,
                },
                orderBy: [{ createdAt: 'asc' }],
            },
        },
    });

    if (!merchant) {
        return returnFormatter(false, 'Merchant not found.', null);
    }

    const today = new Date();
    const startOfToday = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    const startOfYesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
    const startOfCurrentMonth = new Date(today.getFullYear(), today.getMonth(), 1);
    const startOfLastMonth = new Date(today.getFullYear(), today.getMonth() - 1, 1);

    // Find current week start (Monday)
    const currentDay = today.getDay(); // 0 is Sunday, 1 is Monday, etc.
    const distanceToMonday = currentDay === 0 ? 6 : currentDay - 1;
    const startOfWeek = new Date(today.getFullYear(), today.getMonth(), today.getDate() - distanceToMonday);

    const [
        totalUsers,
        prevMonthUsers,
        totalDrivers,
        activeDrivers,
        prevMonthDrivers,
        todayTrips,
        yesterdayTrips,
        currentMonthBookings,
        lastMonthBookings,
        weeklyBookings,
        activeSessions,
        scheduledRides,
        drivers
    ] = await Promise.all([
        // 1. Total Users (Passengers)
        prisma.user.count({ where: { merchantId, userRole: 'PASSENGER', isDeleted: false } }),
        prisma.user.count({ where: { merchantId, userRole: 'PASSENGER', isDeleted: false, createdAt: { lt: startOfCurrentMonth } } }),
        
        // 2. Drivers
        prisma.driverProfile.count({ where: { user: { merchantId, isDeleted: false } } }),
        prisma.driverProfile.count({ where: { user: { merchantId, isDeleted: false }, isOnline: true } }),
        prisma.driverProfile.count({ where: { user: { merchantId, isDeleted: false }, createdAt: { lt: startOfCurrentMonth } } }),

        // 3. Today's and Yesterday's Trips
        prisma.booking.count({ where: { merchantId, createdAt: { gte: startOfToday } } }),
        prisma.booking.count({ where: { merchantId, createdAt: { gte: startOfYesterday, lt: startOfToday } } }),

        // 4. Revenue MTD (Completed Bookings)
        prisma.booking.findMany({
            where: { merchantId, status: 'COMPLETED', createdAt: { gte: startOfCurrentMonth } },
            select: { finalFare: true, fare: true }
        }),
        prisma.booking.findMany({
            where: { merchantId, status: 'COMPLETED', createdAt: { gte: startOfLastMonth, lt: startOfCurrentMonth } },
            select: { finalFare: true, fare: true }
        }),

        // 5. Weekly Trend (from start of current week)
        prisma.booking.findMany({
            where: { merchantId, createdAt: { gte: startOfWeek } },
            select: { createdAt: true, status: true, finalFare: true, fare: true }
        }),

        // 6. Active Sessions
        prisma.userSession.count({
            where: {
                merchantId,
                status: 'ACTIVE',
            },
        }),

        // 7. Scheduled Rides Count
        prisma.booking.count({
            where: {
                merchantId,
                isScheduled: true,
                status: {
                    in: ['SCHEDULED', 'SCHEDULED_CONFIRMED']
                }
            }
        }),

        // 8. Driver Profiles for Approval status checking
        prisma.driverProfile.findMany({
            where: {
                user: {
                    merchantId,
                    isDeleted: false
                }
            },
            select: {
                driverId: true,
                status: true,
                onboardingStatus: true,
                isBlockedByAdmin: true
            }
        })
    ]);

    const documentSummaryMap = await getBatchDriverDocumentSummaries(drivers.map((driver) => driver.driverId));

    let pendingDriverApprovals = 0;
    drivers.forEach((driver) => {
        const derivedStatus = deriveManageDriverStatus(driver, documentSummaryMap.get(driver.driverId));
        if (derivedStatus === "pending") {
            pendingDriverApprovals += 1;
        }
    });

    const calcGrowth = (current, previous) => {
        if (!previous) return current > 0 ? 100 : 0;
        return Math.round(((current - previous) / previous) * 100);
    };

    const userGrowth = calcGrowth(totalUsers, prevMonthUsers);
    const driverGrowth = calcGrowth(totalDrivers, prevMonthDrivers);
    const tripsGrowth = calcGrowth(todayTrips, yesterdayTrips);

    // Sum up revenues
    const sumRevenue = (bookings) => {
        return toRound2(bookings.reduce((sum, b) => {
            const val = Number(b.finalFare || b.fare || 0);
            return sum + val;
        }, 0));
    };

    const currentRevenueVal = sumRevenue(currentMonthBookings);
    const lastRevenueVal = sumRevenue(lastMonthBookings);
    const revenueGrowth = calcGrowth(currentRevenueVal, lastRevenueVal);

    // Format revenue MTD
    const formatRevenue = (value) => {
        if (value >= 1000) {
            return `₹${(value / 1000).toFixed(1)}K`;
        }
        return `₹${toRound2(value).toFixed(2)}`;
    };

    // Prepare weekly trends
    const dayLabels = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
    const weeklyTrips = [0, 0, 0, 0, 0, 0, 0];
    const weeklyRevenue = [0, 0, 0, 0, 0, 0, 0];
    const trendRevenue = [0, 0, 0, 0, 0, 0, 0];

    // Populate weekly trends from database bookings
    for (const booking of weeklyBookings) {
        const date = new Date(booking.createdAt);
        let dayIndex = date.getDay() - 1; // 0 for Sunday, 1 for Monday
        if (dayIndex === -1) dayIndex = 6; // map Sunday to index 6

        if (dayIndex >= 0 && dayIndex < 7) {
            if (booking.status === 'COMPLETED') {
                weeklyTrips[dayIndex] += 1;
                const rev = Number(booking.finalFare || booking.fare || 0);
                weeklyRevenue[dayIndex] = toRound2(weeklyRevenue[dayIndex] + rev);
                trendRevenue[dayIndex] = toRound2(trendRevenue[dayIndex] + rev);
            }
        }
    }

    const formatGrowthText = (growth) => `${growth > 0 ? '+' : ''}${growth}% vs last month`;

    const userVal = totalUsers;
    const userGrowthText = formatGrowthText(userGrowth);

    const driverVal = activeDrivers;
    const driverGrowthText = formatGrowthText(driverGrowth);

    const todayTripsVal = todayTrips;
    const todayTripsGrowthText = formatGrowthText(tripsGrowth);

    const revenueValStr = formatRevenue(currentRevenueVal);
    const revenueGrowthText = formatGrowthText(revenueGrowth);

    return returnFormatter(true, merchantDashboardSuccessMessage, {
        totalUsers: {
            value: userVal,
            changeText: userGrowthText
        },
        activeDrivers: {
            value: driverVal,
            changeText: driverGrowthText
        },
        todayTrips: {
            value: todayTripsVal,
            changeText: todayTripsGrowthText
        },
        revenueMTD: {
            value: revenueValStr,
            changeText: revenueGrowthText
        },
        weeklyTripsAndRevenue: {
            labels: dayLabels,
            trips: weeklyTrips,
            revenue: weeklyRevenue
        },
        revenueTrend: {
            labels: dayLabels,
            data: trendRevenue
        },
        counts: {
            pendingDriverApprovals,
            scheduledRides
        }
    });
};

export const getMerchantFeatureOverviewHelper = async (merchantId) => {
    const merchant = await prisma.merchant.findFirst({
        where: {
            merchantId,
            isDeleted: false,
        },
        select: {
            merchantId: true,
            code: true,
            name: true,
            status: true,
            featureAccesses: {
                select: {
                    featureKey: true,
                    enabled: true,
                    config: true,
                },
                orderBy: [{ createdAt: 'asc' }],
            },
        },
    });

    if (!merchant) {
        return returnFormatter(false, 'Merchant not found.', null);
    }

    return returnFormatter(true, merchantFeatureMapSuccessMessage, {
        merchantId: merchant.merchantId,
        code: merchant.code,
        name: merchant.name,
        status: merchant.status,
        features: buildMerchantFeatureMap(merchant.featureAccesses || []),
    });
};
