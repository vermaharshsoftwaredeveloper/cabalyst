import { toRound2 } from '../../../utils/currency.js';

export const merchantRidesAnalyticsFormatter = (summary, chartPie) => {
    return {
        summary: summary.map(item => ({
            type: item.type,
            count: Number(item.count || 0),
            revenue: toRound2(item.revenue),
            percentage: item.percentage || "0%"
        })),
        chart: {
            pie: chartPie.map(item => ({
                label: item.label,
                value: Number(item.value || 0),
                percentage: toRound2(item.percentage || 0)
            })),
            bar: summary.map(item => ({
                label: item.type,
                value: toRound2(item.revenue)
            }))
        }
    };
};

export const merchantDemandAnalyticsFormatter = (summary, conversionChart) => {
    return {
        summary: {
            totalRequests: Number(summary.totalRequests || 0),
            fulfillmentRate: toRound2(summary.fulfillmentRate || 0),
            cancellationRate: toRound2(summary.cancellationRate || 0),
            busiestZone: summary.busiestZone || "N/A"
        },
        chart: {
            funnel: conversionChart.map(item => ({
                stage: item.stage,
                count: Number(item.count || 0),
                percentage: toRound2(item.percentage || 0)
            }))
        }
    };
};

export const merchantTimeAnalyticsFormatter = (chartData) => {
    return {
        chart: chartData.map(item => ({
            label: item.label,
            count: Number(item.count || 0)
        }))
    };
};

export const merchantDaysAnalyticsFormatter = (chartData) => {
    return {
        chart: chartData.map(item => ({
            label: item.label,
            count: Number(item.count || 0)
        }))
    };
};

export const merchantUsersAnalyticsFormatter = (summary, growthChart) => {
    return {
        summary: {
            totalUsers: Number(summary.totalUsers || 0),
            totalUsersGrowth: toRound2(summary.totalUsersGrowth || 0),
            activeUsers: Number(summary.activeUsers || 0),
            activeUsersGrowth: toRound2(summary.activeUsersGrowth || 0),
            avgTripsPerUser: toRound2(summary.avgTripsPerUser || 0),
            avgRating: toRound2(summary.avgRating || 0)
        },
        chart: {
            growth: growthChart.map(item => ({
                month: item.month,
                users: Number(item.users || 0)
            }))
        }
    };
};

export const merchantDriversAnalyticsFormatter = (summary, performanceMetrics) => {
    return {
        summary: {
            totalDrivers: Number(summary.totalDrivers || 0),
            totalDriversGrowth: toRound2(summary.totalDriversGrowth || 0),
            onlineNow: Number(summary.onlineNow || 0),
            avgRating: toRound2(summary.avgRating || 0),
            avgTrips: toRound2(summary.avgTrips || 0)
        },
        performanceMetrics: {
            acceptanceRate: toRound2(performanceMetrics.acceptanceRate || 0),
            completionRate: toRound2(performanceMetrics.completionRate || 0),
            onTimeRate: toRound2(performanceMetrics.onTimeRate || 0),
            avgRatingPercent: toRound2(performanceMetrics.avgRatingPercent || 0)
        }
    };
};
