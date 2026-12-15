import prisma from "../../../../../v1/config/db.js";
import { returnFormatter } from "../../../../../v1/formatters/common.formatter.js";
import {
    saasPlanV2CreateFormatter,
    saasPlanV2UpdateFormatter,
    formatPlanResponse
} from "../../../../formatters/admin/entitlement/plan/plan.formatter.js";
import { writeAdminAuditLog } from "../../../../../v1/helper/admin/audit/adminAudit.helper.js";
import { activateMerchantSubscriptionHelper } from "../../../../../v1/helper/merchant/subscription/merchantSubscription.helper.js";
import {
    planNameRequiredMessage,
    planSlugRequiredMessage,
    planServicesRequiredMessage,
    planServicesFormatMessage,
    planAlreadyExistsMessage,
    planNotFoundMessage,
    planCreatedSuccessMessage,
    planUpdatedSuccessMessage,
    planDetailSuccessMessage,
    planListSuccessMessage,
    planStatusToggleSuccessMessage,
    planDeletedSuccessMessage
} from "../../../../../v1/constants/planMessage.constant.js";

const saasPlanSelect = {
    id: true,
    name: true,
    slug: true,
    description: true,
    price: true,
    durationInDays: true,
    monthlyPrice: true,
    yearlyPrice: true,
    webAccess: true,
    appAccess: true,
    includedSmsTokens: true,
    includedGoogleTokens: true,
    includedStorageMb: true,
    includedCallMins: true,
    services: true,
    status: true,
    createdAt: true,
    updatedAt: true
};

const VALID_SERVICES = new Set(["LOCAL_RIDE", "RENTAL", "OUTSTATION", "AIRPORT", "PARCEL"]);

const validateServices = (services) => {
    if (!Array.isArray(services)) {
        return false;
    }
    return services.every(service => VALID_SERVICES.has(String(service).toUpperCase()));
};

export const createSaaSPlanHelper = async (body, adminUser = null) => {
    const payload = saasPlanV2CreateFormatter(body);

    if (!payload.name) {
        return returnFormatter(false, planNameRequiredMessage);
    }
    if (!payload.slug) {
        return returnFormatter(false, planSlugRequiredMessage);
    }
    if (!payload.services || payload.services.length === 0) {
        return returnFormatter(false, planServicesRequiredMessage);
    }
    if (!validateServices(payload.services)) {
        return returnFormatter(false, planServicesFormatMessage);
    }
    if (isNaN(payload.includedStorageMb) || payload.includedStorageMb < 0) {
        return returnFormatter(false, "Invalid storage allocation (includedStorageMb). It must be a non-negative integer.");
    }
    if (isNaN(payload.includedCallMins) || payload.includedCallMins < 0) {
        return returnFormatter(false, "Invalid call minutes allocation (includedCallMins). It must be a non-negative integer.");
    }

    const isWebOnly = Boolean(payload.webAccess && !payload.appAccess);

    if (isWebOnly) {
        // Business Rule: Web-only plans must NOT have monthly pricing
        if (payload.monthlyPrice !== undefined && payload.monthlyPrice !== null) {
            return returnFormatter(false, "Monthly pricing is not allowed for web-only plans. Web-only plans must be Yearly only.");
        }
        if (payload.yearlyPrice === undefined || isNaN(payload.yearlyPrice) || payload.yearlyPrice < 0) {
            return returnFormatter(false, "Yearly price is required for web-only plans.");
        }
        payload.monthlyPrice = null;
        payload.price = payload.yearlyPrice;
        payload.durationInDays = 365;
    } else {
        // Both web & app access (or app-only): must provide at least one price
        if (payload.monthlyPrice === undefined && payload.yearlyPrice === undefined) {
            return returnFormatter(false, "At least one price (monthlyPrice or yearlyPrice) must be provided.");
        }
        if (payload.monthlyPrice !== undefined && (isNaN(payload.monthlyPrice) || payload.monthlyPrice < 0)) {
            return returnFormatter(false, "Invalid monthly price. It must be a non-negative number.");
        }
        if (payload.yearlyPrice !== undefined && (isNaN(payload.yearlyPrice) || payload.yearlyPrice < 0)) {
            return returnFormatter(false, "Invalid yearly price. It must be a non-negative number.");
        }
        payload.price = payload.monthlyPrice !== undefined ? payload.monthlyPrice : payload.yearlyPrice;
        payload.durationInDays = payload.monthlyPrice !== undefined ? 30 : 365;
    }

    // Check duplicate name or slug
    const existingPlan = await prisma.saaSPlan.findFirst({
        where: {
            OR: [
                { name: payload.name },
                { slug: payload.slug }
            ]
        }
    });

    if (existingPlan) {
        return returnFormatter(false, planAlreadyExistsMessage);
    }

    const plan = await prisma.saaSPlan.create({
        data: {
            name: payload.name,
            slug: payload.slug,
            description: payload.description,
            price: payload.price,
            durationInDays: payload.durationInDays,
            monthlyPrice: payload.monthlyPrice,
            yearlyPrice: payload.yearlyPrice,
            webAccess: payload.webAccess,
            appAccess: payload.appAccess,
            includedSmsTokens: payload.includedSmsTokens,
            includedGoogleTokens: payload.includedGoogleTokens,
            includedStorageMb: payload.includedStorageMb,
            includedCallMins: payload.includedCallMins,
            services: payload.services.map(s => String(s).toUpperCase()),
            status: payload.status
        },
        select: saasPlanSelect
    });

    const formattedPlan = formatPlanResponse(plan);

    await writeAdminAuditLog(prisma, {
        adminUser,
        module: "BILLINGS",
        action: "CREATE_SAAS_PLAN_V2",
        entityId: plan.id,
        oldValue: null,
        newValue: formattedPlan,
        description: `Created new SaaS Plan (v2): "${plan.name}" with Monthly/Yearly varieties`
    });

    return returnFormatter(true, planCreatedSuccessMessage, formattedPlan);
};

export const getAllSaaSPlansHelper = async (query = {}, adminUser = null) => {
    const page = Math.max(Number(query.page || 1), 1);
    const limit = Math.max(Number(query.limit || 10), 1);
    const skip = (page - 1) * limit;
    const search = String(query.search || "").trim();
    const status = query.status ? String(query.status).toUpperCase() : null;
    const fromDate = query.fromDate && !Number.isNaN(new Date(query.fromDate).getTime()) ? new Date(query.fromDate) : undefined;
    const toDate = query.toDate && !Number.isNaN(new Date(query.toDate).getTime()) ? new Date(query.toDate) : undefined;

    const where = {};
    if (status && status !== "ALL") {
        where.status = status;
    }
    if (search) {
        where.OR = [
            { name: { contains: search, mode: "insensitive" } },
            { slug: { contains: search, mode: "insensitive" } },
            { description: { contains: search, mode: "insensitive" } }
        ];
    }
    if (fromDate || toDate) {
        where.createdAt = {
            ...(fromDate ? { gte: fromDate } : {}),
            ...(toDate ? { lte: toDate } : {})
        };
    }

    const [items, total] = await Promise.all([
        prisma.saaSPlan.findMany({
            where,
            skip,
            take: limit,
            select: saasPlanSelect,
            orderBy: { createdAt: "desc" }
        }),
        prisma.saaSPlan.count({ where })
    ]);

    const formattedItems = items.map(formatPlanResponse);

    if (adminUser) {
        await writeAdminAuditLog(prisma, {
            adminUser,
            module: "BILLINGS",
            action: "LIST_PLANS_V2",
            newValue: query,
            description: "Listed SaaS subscription plans (v2)"
        });
    }

    return returnFormatter(true, planListSuccessMessage, {
        items: formattedItems,
        pagination: {
            page,
            limit,
            total,
            totalPages: Math.ceil(total / limit) || 1
        }
    });
};

export const getSaaSPlanDetailsHelper = async (id, adminUser = null) => {
    const plan = await prisma.saaSPlan.findUnique({
        where: { id },
        select: saasPlanSelect
    });

    if (!plan) {
        return returnFormatter(false, planNotFoundMessage);
    }

    const formattedPlan = formatPlanResponse(plan);

    if (adminUser) {
        await writeAdminAuditLog(prisma, {
            adminUser,
            module: "BILLINGS",
            action: "VIEW_PLAN_DETAILS_V2",
            entityId: id,
            description: `Viewed details of SaaS Plan (v2): "${plan.name}"`
        });
    }

    return returnFormatter(true, planDetailSuccessMessage, formattedPlan);
};

export const updateSaaSPlanHelper = async (id, body, adminUser = null) => {
    const existingPlan = await prisma.saaSPlan.findUnique({
        where: { id }
    });

    if (!existingPlan) {
        return returnFormatter(false, planNotFoundMessage);
    }

    const payload = saasPlanV2UpdateFormatter(body);

    if (payload.includedStorageMb !== undefined && (isNaN(payload.includedStorageMb) || payload.includedStorageMb < 0)) {
        return returnFormatter(false, "Invalid storage allocation (includedStorageMb). It must be a non-negative integer.");
    }
    if (payload.includedCallMins !== undefined && (isNaN(payload.includedCallMins) || payload.includedCallMins < 0)) {
        return returnFormatter(false, "Invalid call minutes allocation (includedCallMins). It must be a non-negative integer.");
    }

    if (payload.name === "") {
        return returnFormatter(false, planNameRequiredMessage);
    }
    if (payload.slug === "") {
        return returnFormatter(false, planSlugRequiredMessage);
    }
    if (payload.services !== undefined) {
        if (payload.services.length === 0) {
            return returnFormatter(false, planServicesRequiredMessage);
        }
        if (!validateServices(payload.services)) {
            return returnFormatter(false, planServicesFormatMessage);
        }
        payload.services = payload.services.map(s => String(s).toUpperCase());
    }

    const finalWebAccess = payload.webAccess !== undefined ? payload.webAccess : existingPlan.webAccess;
    const finalAppAccess = payload.appAccess !== undefined ? payload.appAccess : existingPlan.appAccess;
    const isWebOnly = Boolean(finalWebAccess && !finalAppAccess);

    if (isWebOnly) {
        if (payload.monthlyPrice !== undefined && payload.monthlyPrice !== null) {
            return returnFormatter(false, "Monthly pricing is not allowed for web-only plans. Web-only plans must be Yearly only.");
        }
        payload.monthlyPrice = null;

        const effectiveYearlyPrice = payload.yearlyPrice !== undefined ? payload.yearlyPrice : existingPlan.yearlyPrice;
        if (effectiveYearlyPrice === null || effectiveYearlyPrice === undefined || isNaN(effectiveYearlyPrice) || effectiveYearlyPrice < 0) {
            return returnFormatter(false, "Yearly price is required for web-only plans.");
        }
        payload.price = effectiveYearlyPrice;
        payload.durationInDays = 365;
    } else {
        if (payload.monthlyPrice !== undefined && payload.monthlyPrice !== null && (isNaN(payload.monthlyPrice) || payload.monthlyPrice < 0)) {
            return returnFormatter(false, "Invalid monthly price. It must be a non-negative number.");
        }
        if (payload.yearlyPrice !== undefined && payload.yearlyPrice !== null && (isNaN(payload.yearlyPrice) || payload.yearlyPrice < 0)) {
            return returnFormatter(false, "Invalid yearly price. It must be a non-negative number.");
        }

        const effectiveMonthly = payload.monthlyPrice !== undefined ? payload.monthlyPrice : existingPlan.monthlyPrice;
        const effectiveYearly = payload.yearlyPrice !== undefined ? payload.yearlyPrice : existingPlan.yearlyPrice;

        if (!effectiveMonthly && !effectiveYearly) {
            return returnFormatter(false, "At least one price (monthlyPrice or yearlyPrice) must be provided.");
        }
        payload.price = effectiveMonthly !== null && effectiveMonthly !== undefined ? effectiveMonthly : effectiveYearly;
        payload.durationInDays = effectiveMonthly !== null && effectiveMonthly !== undefined ? 30 : 365;
    }

    if (payload.name || payload.slug) {
        const conflict = await prisma.saaSPlan.findFirst({
            where: {
                id: { not: id },
                OR: [
                    payload.name ? { name: payload.name } : null,
                    payload.slug ? { slug: payload.slug } : null
                ].filter(Boolean)
            }
        });

        if (conflict) {
            return returnFormatter(false, planAlreadyExistsMessage);
        }
    }

    const updatedPlan = await prisma.saaSPlan.update({
        where: { id },
        data: payload,
        select: saasPlanSelect
    });

    const formattedPlan = formatPlanResponse(updatedPlan);

    await writeAdminAuditLog(prisma, {
        adminUser,
        module: "BILLINGS",
        action: "UPDATE_SAAS_PLAN_V2",
        entityId: id,
        oldValue: formatPlanResponse(existingPlan),
        newValue: formattedPlan,
        description: `Updated SaaS Plan details (v2) for: "${updatedPlan.name}"`
    });

    return returnFormatter(true, planUpdatedSuccessMessage, formattedPlan);
};

export const toggleSaaSPlanStatusHelper = async (id, adminUser = null) => {
    const existingPlan = await prisma.saaSPlan.findUnique({
        where: { id },
        select: saasPlanSelect
    });

    if (!existingPlan) {
        return returnFormatter(false, planNotFoundMessage);
    }

    const newStatus = existingPlan.status === "ACTIVE" ? "INACTIVE" : "ACTIVE";

    const updatedPlan = await prisma.saaSPlan.update({
        where: { id },
        data: { status: newStatus },
        select: saasPlanSelect
    });

    const formattedPlan = formatPlanResponse(updatedPlan);

    await writeAdminAuditLog(prisma, {
        adminUser,
        module: "BILLINGS",
        action: "TOGGLE_SAAS_PLAN_STATUS_V2",
        entityId: id,
        oldValue: formatPlanResponse(existingPlan),
        newValue: formattedPlan,
        description: `Toggled status of SaaS Plan (v2) "${updatedPlan.name}" to ${newStatus}`
    });

    return returnFormatter(true, planStatusToggleSuccessMessage, formattedPlan);
};

export const deleteSaaSPlanHelper = async (id, adminUser = null) => {
    const existingPlan = await prisma.saaSPlan.findUnique({
        where: { id },
        select: saasPlanSelect
    });

    if (!existingPlan) {
        return returnFormatter(false, planNotFoundMessage);
    }

    const activeSubscription = await prisma.merchantSubscription.findFirst({
        where: {
            planId: id,
            status: "ACTIVE"
        }
    });

    if (activeSubscription) {
        const deactivatedPlan = await prisma.saaSPlan.update({
            where: { id },
            data: { status: "INACTIVE" },
            select: saasPlanSelect
        });

        const formattedPlan = formatPlanResponse(deactivatedPlan);

        await writeAdminAuditLog(prisma, {
            adminUser,
            module: "BILLINGS",
            action: "TOGGLE_SAAS_PLAN_STATUS_V2",
            entityId: id,
            oldValue: formatPlanResponse(existingPlan),
            newValue: formattedPlan,
            description: `Deactivated SaaS Plan (v2) "${deactivatedPlan.name}" (instead of deletion due to active subscribers)`
        });

        return returnFormatter(true, "Plan cannot be deleted as it has active subscribers. Status changed to INACTIVE instead.", formattedPlan);
    }

    await prisma.saaSPlan.delete({
        where: { id }
    });

    await writeAdminAuditLog(prisma, {
        adminUser,
        module: "BILLINGS",
        action: "DELETE_SAAS_PLAN_V2",
        entityId: id,
        oldValue: formatPlanResponse(existingPlan),
        newValue: null,
        description: `Deleted SaaS Plan (v2): "${existingPlan.name}"`
    });

    return returnFormatter(true, planDeletedSuccessMessage, {});
};

export const getPlanServiceOptionsHelper = async (adminUser = null) => {
    if (adminUser) {
        await writeAdminAuditLog(prisma, {
            adminUser,
            module: "BILLINGS",
            action: "VIEW_PLAN_SERVICE_OPTIONS_V2",
            description: "Viewed SaaS plan available service configurations (v2)"
        });
    }

    return returnFormatter(true, "Plan service options fetched successfully", {
        services: {
            localRide: "LOCAL_RIDE",
            rental: "RENTAL",
            outstation: "OUTSTATION",
            airport: "AIRPORT",
            parcel: "PARCEL"
        }
    });
};

export const activateSubscriptionHelper = async (body, adminUser = null) => {
    const { merchantId, planId, billingCycle } = body;
    return activateMerchantSubscriptionHelper(merchantId, planId, adminUser, billingCycle);
};
