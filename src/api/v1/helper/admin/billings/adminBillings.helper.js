import prisma from '../../../config/db.js';
import { returnFormatter } from '../../../formatters/common.formatter.js';
import { toRound2 } from '../../../utils/currency.js';
import { writeAdminAuditLog } from '../audit/adminAudit.helper.js';
import { buildInclusiveDateRange } from '../../../utils/dateRange.util.js';

// Get Dashboard Overview metrics
export const getBillingsOverviewHelper = async (query, adminUserId = null) => {
    try {
        const { startDate, endDate, planId } = query;
        const where = {};

        const billingRange = buildInclusiveDateRange(startDate, endDate);
        if (billingRange) {
            where.billingDate = billingRange;
        }

        if (planId) {
            where.planId = planId;
        }

        const subscriptionWhere = { status: "ACTIVE", endDate: { gte: new Date() } };
        const merchantWhere = { status: "ACTIVE", isDeleted: false };

        if (planId) {
            subscriptionWhere.planId = planId;
            merchantWhere.currentPlanId = planId;
        }

        const [totalRevenueResult, paidCount, pendingCount, failedCount, activeSubscriptions, totalActiveMerchants] = await Promise.all([
            prisma.saaSInvoice.aggregate({
                where: { ...where, status: "PAID" },
                _sum: { amount: true },
            }),
            prisma.saaSInvoice.count({
                where: { ...where, status: "PAID" },
            }),
            prisma.saaSInvoice.count({
                where: { ...where, status: "PENDING" },
            }),
            prisma.saaSInvoice.count({
                where: { ...where, status: "FAILED" },
            }),
            prisma.merchantSubscription.findMany({
                where: subscriptionWhere,
                select: { merchantId: true }
            }),
            prisma.merchant.count({
                where: merchantWhere
            })
        ]);

        const activeMerchantIds = [...new Set(activeSubscriptions.map(s => s.merchantId))];
        const activeMerchants = activeMerchantIds.length;
        const expiredMerchants = Math.max(0, totalActiveMerchants - activeMerchants);

        if (adminUserId) {
            await writeAdminAuditLog(prisma, {
                adminUser: adminUserId,
                module: "BILLINGS",
                action: "VIEW_BILLINGS_OVERVIEW",
                newValue: query,
                description: "Viewed overall SaaS billings and revenue metrics"
            });
        }

        return returnFormatter(true, "Billings overview fetched successfully", {
            totalRevenue: toRound2(totalRevenueResult._sum.amount || 0),
            paidCount,
            pendingCount,
            failedCount,
            activeMerchants,
            expiredMerchants,
        });
    } catch (error) {
        console.error("getBillingsOverviewHelper error:", error);
        return returnFormatter(false, "Failed to fetch billings overview", error);
    }
};

// Get Invoices List with pagination and filters
export const getInvoicesListHelper = async (query, adminUserId = null) => {
    try {
        const page = Math.max(Number(String(query?.page || 1).trim()), 1);
        const limit = Math.max(Number(String(query?.limit || 10).trim()), 1);
        let { search, status, planId, startDate, endDate, subscriptionStatus } = query;

        const where = {};

        if (status) {
            status = String(status).trim();
            if (status !== "ALL") {
                where.status = status;
            }
        }

        if (planId) {
            planId = String(planId).trim();
            if (planId !== "ALL") {
                where.planId = planId;
            }
        }

        const billingRange = buildInclusiveDateRange(
            typeof startDate === 'string' ? startDate.trim() : startDate,
            typeof endDate === 'string' ? endDate.trim() : endDate,
        );
        if (billingRange) {
            where.billingDate = billingRange;
        }

        if (subscriptionStatus && subscriptionStatus !== "ALL") {
            const activeSubs = await prisma.merchantSubscription.findMany({
                where: {
                    status: 'ACTIVE',
                    endDate: { gte: new Date() }
                },
                select: { merchantId: true }
            });
            const activeMerchantIds = [...new Set(activeSubs.map(s => s.merchantId))];

            if (subscriptionStatus === 'ACTIVE') {
                where.merchantId = { in: activeMerchantIds };
            } else if (subscriptionStatus === 'EXPIRED') {
                where.merchantId = { notIn: activeMerchantIds };
            }
        }

        if (search) {
            const searchStr = String(search).trim();
            const searchConditions = [
                { invoiceNumber: { contains: searchStr, mode: 'insensitive' } },
                { merchant: { name: { contains: searchStr, mode: 'insensitive' } } },
                { merchant: { legalName: { contains: searchStr, mode: 'insensitive' } } },
                { merchant: { code: { contains: searchStr, mode: 'insensitive' } } }
            ];
            where.OR = searchConditions;
        }

        // Make the overview reactive to the table filters (search, date range, etc.)
        const overviewWhere = { ...where };

        const subscriptionWhere = { status: "ACTIVE", endDate: { gte: new Date() } };
        const merchantWhere = { status: "ACTIVE", isDeleted: false };

        if (planId && planId !== "ALL") {
            subscriptionWhere.planId = planId;
            merchantWhere.currentPlanId = planId;
        }

        const [items, total, totalRevenueResult, paidCount, pendingCount, failedCount, activeSubscriptions, totalActiveMerchants] = await Promise.all([
            prisma.saaSInvoice.findMany({
                where,
                include: {
                    merchant: {
                        select: { merchantId: true, name: true, legalName: true, code: true, logoUrl: true }
                    },
                    plan: {
                        select: { name: true, durationInDays: true }
                    }
                },
                orderBy: { billingDate: "desc" },
                skip: (page - 1) * limit,
                take: limit,
            }),
            prisma.saaSInvoice.count({ where }),
            prisma.saaSInvoice.aggregate({
                where: { ...overviewWhere, status: "PAID" },
                _sum: { amount: true },
            }),
            prisma.saaSInvoice.count({
                where: { ...overviewWhere, status: "PAID" },
            }),
            prisma.saaSInvoice.count({
                where: { ...overviewWhere, status: "PENDING" },
            }),
            prisma.saaSInvoice.count({
                where: { ...overviewWhere, status: "FAILED" },
            }),
            prisma.merchantSubscription.findMany({
                where: subscriptionWhere,
                select: { merchantId: true }
            }),
            prisma.merchant.count({
                where: merchantWhere
            })
        ]);

        const activeMerchantIds = [...new Set(activeSubscriptions.map(s => s.merchantId))];
        const activeMerchants = activeMerchantIds.length;
        const expiredMerchants = Math.max(0, totalActiveMerchants - activeMerchants);

        const mappedItems = items.map(item => {
            const planType = item.plan?.durationInDays === 365 ? "YEARLY" : "MONTHLY";
            const merchantName = item.merchant?.name || item.merchant?.legalName || 'N/A';
            const merchantCode = item.merchant?.code || `M-${String(item.merchant?.merchantId || item.merchantId).slice(-6).toUpperCase()}`;

            return {
                ...item,
                merchant: item.merchant ? {
                    name: merchantName,
                    code: merchantCode,
                    logoUrl: item.merchant.logoUrl
                } : null,
                plan: item.plan ? {
                    name: item.plan.name,
                    planType
                } : null
            };
        });

        if (adminUserId) {
            await writeAdminAuditLog(prisma, {
                adminUser: adminUserId,
                module: "BILLINGS",
                action: "LIST_INVOICES",
                newValue: query,
                description: "Listed SaaS subscription invoices"
            });
        }

        return returnFormatter(true, "Invoices list fetched successfully", {
            items: mappedItems,
            pagination: {
                page,
                limit,
                totalRows: total,
                totalPages: Math.ceil(total / limit) || 1,
            },
            overview: {
                totalRevenue: toRound2(totalRevenueResult._sum.amount || 0),
                paidCount,
                pendingCount,
                failedCount,
                activeMerchants,
                expiredMerchants,
            }
        });
    } catch (error) {
        console.error("getInvoicesListHelper error:", error);
        return returnFormatter(false, "Failed to fetch invoices list", error);
    }
};

// Export data
export const exportInvoicesHelper = async (query, adminUserId = null) => {
    try {
        // Reusing list helper but asking for a very large limit, or implement streaming
        const result = await getInvoicesListHelper({ ...query, page: 1, limit: 10000 });
        if (!result.status) return result;

        if (adminUserId) {
            await writeAdminAuditLog(prisma, {
                adminUser: adminUserId,
                module: "BILLINGS",
                action: "EXPORT_INVOICES",
                newValue: query,
                description: "Exported SaaS subscription invoices list"
            });
        }

        return returnFormatter(true, "Invoices data for export fetched successfully", result.data.items);
    } catch (error) {
        console.error("exportInvoicesHelper error:", error);
        return returnFormatter(false, "Failed to export invoices", error);
    }
};
