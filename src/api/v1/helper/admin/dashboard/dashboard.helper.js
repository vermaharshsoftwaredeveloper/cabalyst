import prisma from "../../../config/db.js";
import { returnFormatter } from "../../../formatters/common.formatter.js";
import { toRound2 } from "../../../utils/currency.js";
import { writeAdminAuditLog } from "../audit/adminAudit.helper.js";

const monthLabels = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const toNumber = (value) => toRound2(value);

const startOfDay = (date) => {
    const normalized = new Date(date);
    normalized.setHours(0, 0, 0, 0);
    return normalized;
};

const endOfDay = (date) => {
    const normalized = new Date(date);
    normalized.setHours(23, 59, 59, 999);
    return normalized;
};

const monthKey = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;

const formatMoney = (value) => {
    if (value >= 1000) return `₹${(toRound2(value) / 1000).toFixed(value >= 10000 ? 1 : 2)}K`;
    return `₹${toRound2(value).toFixed(2)}`;
};

const formatChange = (current, previous, suffix = "%") => {
    if (!previous) {
        const value = current > 0 ? (suffix === "%" ? 100 : current) : 0;
        return `${value >= 0 ? "+" : ""}${value}${suffix === "%" ? "% vs previous period" : ""}`;
    }

    const value = Math.round(((current - previous) / previous) * 100);
    return `${value >= 0 ? "+" : ""}${value}% vs previous period`;
};

const resolveDateRange = (query = {}) => {
    const now = new Date();
    const defaultStart = new Date(now);
    defaultStart.setDate(defaultStart.getDate() - 6);

    const rawStart = query.dateFrom || query.startDate || query.fromDate;
    const rawEnd = query.dateTo || query.endDate || query.toDate;

    const start = rawStart ? startOfDay(new Date(rawStart)) : startOfDay(defaultStart);
    const end = rawEnd ? endOfDay(new Date(rawEnd)) : endOfDay(now);

    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
        return { ok: false, message: "Invalid dashboard date range" };
    }

    if (start > end) {
        return { ok: false, message: "dateFrom cannot be after dateTo" };
    }

    const duration = end.getTime() - start.getTime();
    const previousEnd = new Date(start.getTime() - 1);
    const previousStart = new Date(previousEnd.getTime() - duration);
    previousStart.setHours(0, 0, 0, 0);

    return {
        ok: true,
        start,
        end,
        previousStart,
        previousEnd,
    };
};

const buildMonthBuckets = (start, end) => {
    const cursor = new Date(start.getFullYear(), start.getMonth(), 1);
    const last = new Date(end.getFullYear(), end.getMonth(), 1);
    const buckets = [];

    while (cursor <= last) {
        buckets.push({
            key: monthKey(cursor),
            label: monthLabels[cursor.getMonth()],
            revenue: 0,
        });
        cursor.setMonth(cursor.getMonth() + 1);
    }

    return buckets;
};

const resolvePlanFilter = async (query = {}) => {
    const planId = String(query.planId || "").trim();
    const planSlug = String(query.planSlug || query.plan || "").trim();

    if (!planId && !planSlug) {
        return { ok: true, plan: null };
    }

    const plan = await prisma.saaSPlan.findFirst({
        where: {
            OR: [
                planId ? { id: planId } : null,
                planSlug ? { slug: planSlug } : null,
            ].filter(Boolean),
        },
        select: {
            id: true,
            name: true,
            slug: true,
            status: true,
        },
    });

    if (!plan) {
        return { ok: false, message: "Plan not found" };
    }

    return { ok: true, plan };
};

const sumInvoiceRevenue = (invoices = []) =>
    invoices.reduce((total, invoice) => total + toNumber(invoice.amount), 0);

export const getAdminDashboardOverviewHelper = async (query = {}, adminUserId = null) => {
    try {
        const dateRange = resolveDateRange(query);
        if (!dateRange.ok) return returnFormatter(false, dateRange.message);

        const planFilter = await resolvePlanFilter(query);
        if (!planFilter.ok) return returnFormatter(false, planFilter.message);

        if (adminUserId) {
            await writeAdminAuditLog(prisma, {
                adminUser: adminUserId,
                module: "DASHBOARD",
                action: "VIEW_DASHBOARD_OVERVIEW",
                newValue: query,
                description: "Viewed dashboard overview analytics"
            });
        }

        const { start, end, previousStart, previousEnd } = dateRange;
        const selectedPlan = planFilter.plan;

        const merchantWhere = {
            isDeleted: false,
            createdAt: { gte: start, lte: end },
            ...(selectedPlan ? { currentPlanId: selectedPlan.id } : {}),
        };
        const previousMerchantWhere = {
            isDeleted: false,
            createdAt: { gte: previousStart, lte: previousEnd },
            ...(selectedPlan ? { currentPlanId: selectedPlan.id } : {}),
        };
        const invoiceWhere = {
            status: "PAID",
            createdAt: { gte: start, lte: end },
            ...(selectedPlan ? { planId: selectedPlan.id } : {}),
        };
        const previousInvoiceWhere = {
            status: "PAID",
            createdAt: { gte: previousStart, lte: previousEnd },
            ...(selectedPlan ? { planId: selectedPlan.id } : {}),
        };

        const [
            totalMerchants,
            previousMerchants,
            activePlans,
            currentInvoices,
            previousInvoices,
            vehicleCategories,
            previousVehicleCategories,
            planOptions,
            distributionPlans,
            planGroups,
        ] = await Promise.all([
            prisma.merchant.count({ where: merchantWhere }),
            prisma.merchant.count({ where: previousMerchantWhere }),
            selectedPlan
                ? prisma.saaSPlan.count({ where: { id: selectedPlan.id, status: "ACTIVE" } })
                : prisma.saaSPlan.count({ where: { status: "ACTIVE" } }),
            prisma.saaSInvoice.findMany({
                where: invoiceWhere,
                select: { createdAt: true, amount: true },
            }),
            prisma.saaSInvoice.findMany({
                where: previousInvoiceWhere,
                select: { amount: true },
            }),
            prisma.vehicleCategoryMaster.count({
                where: {
                    isActive: true,
                    createdAt: { gte: start, lte: end },
                },
            }),
            prisma.vehicleCategoryMaster.count({
                where: {
                    isActive: true,
                    createdAt: { gte: previousStart, lte: previousEnd },
                },
            }),
            prisma.saaSPlan.findMany({
                where: { status: "ACTIVE" },
                select: { id: true, name: true, slug: true },
                orderBy: { name: "asc" },
            }),
            prisma.saaSPlan.findMany({
                where: selectedPlan ? { id: selectedPlan.id } : { status: "ACTIVE" },
                select: { id: true, name: true, slug: true },
                orderBy: { name: "asc" },
            }),
            prisma.merchant.groupBy({
                by: ["currentPlanId"],
                where: {
                    isDeleted: false,
                    ...(selectedPlan ? { currentPlanId: selectedPlan.id } : {}),
                },
                _count: { currentPlanId: true },
            }),
        ]);

        const revenue = sumInvoiceRevenue(currentInvoices);
        const previousRevenue = sumInvoiceRevenue(previousInvoices);

        // Always build a 6-month bucket window ending at the selected date range's "end" month
        const trendStart = new Date(end);
        trendStart.setMonth(trendStart.getMonth() - 5);
        trendStart.setDate(1);
        trendStart.setHours(0, 0, 0, 0);

        const buckets = buildMonthBuckets(trendStart, end);
        const bucketMap = new Map(buckets.map((bucket) => [bucket.key, bucket]));

        for (const invoice of currentInvoices) {
            const bucket = bucketMap.get(monthKey(new Date(invoice.createdAt)));
            if (bucket) bucket.revenue += toNumber(invoice.amount);
        }

        const groupMap = new Map(
            planGroups.map((group) => [group.currentPlanId, group._count.currentPlanId || 0]),
        );

        const planDistribution = distributionPlans.map((plan) => ({
            planId: plan.id,
            slug: plan.slug,
            name: plan.name,
            count: groupMap.get(plan.id) || 0,
        }));

        // Fetch 5 most recent admin activities
        const recentLogs = await prisma.adminAuditLog.findMany({
            orderBy: { createdAt: "desc" },
            take: 5
        });

        const actorIds = [...new Set(recentLogs.map((log) => log.adminId).filter(Boolean))];
        const actors = actorIds.length
            ? await prisma.user.findMany({
                where: { uid: { in: actorIds } },
                select: {
                    uid: true,
                    fullName: true,
                    email: true
                },
            })
            : [];
        const actorMap = Object.fromEntries(actors.map(u => [u.uid, u]));

        const recentActivity = recentLogs.map((log) => {
            const actor = actorMap[log.adminId];
            return {
                action: log.action,
                module: log.module,
                description: log.description || `${log.action} performed`,
                performedBy: actor ? {
                    fullName: actor.fullName,
                    email: actor.email
                } : {
                    fullName: "System",
                    email: "system@cabalyst.com"
                },
                createdAt: log.createdAt
            };
        });

        return returnFormatter(true, "Admin dashboard overview fetched successfully", {
            summary: {
                totalMerchants: {
                    value: totalMerchants,
                    changeText: formatChange(totalMerchants, previousMerchants),
                },
                activePlans: {
                    value: activePlans,
                    changeText: selectedPlan ? selectedPlan.name : `${activePlans} active`,
                },
                monthlyRevenue: {
                    value: toRound2(revenue),
                    formattedValue: formatMoney(revenue),
                    changeText: formatChange(revenue, previousRevenue),
                },
                vehicleCategories: {
                    value: vehicleCategories,
                    changeText: formatChange(vehicleCategories, previousVehicleCategories),
                },
            },
            charts: {
                revenueTrend: {
                    labels: buckets.map((bucket) => bucket.label),
                    values: buckets.map((bucket) => toRound2(bucket.revenue)),
                },
                planDistribution: {
                    labels: planDistribution.map((item) => item.name),
                    values: planDistribution.map((item) => item.count),
                    items: planDistribution,
                },
            },
            filters: {
                dateFrom: start.toISOString(),
                dateTo: end.toISOString(),
                planId: selectedPlan?.id || null,
                planSlug: selectedPlan?.slug || null,
                planOptions,
            },
            recentActivity
        });
    } catch (error) {
        console.error("getAdminDashboardOverviewHelper error :", error);
        return returnFormatter(false, "Failed to fetch admin dashboard overview", error);
    }
};
