import prisma from "../../../config/db.js";
import { returnFormatter } from "../../../formatters/common.formatter.js";
import { saasPlanCreateFormatter, saasPlanUpdateFormatter } from "../../../formatters/admin/plan/plan.formatter.js";
import { writeAdminAuditLog } from "../audit/adminAudit.helper.js";
import {
    planNameRequiredMessage,
    planSlugRequiredMessage,
    planPriceRequiredMessage,
    planDurationRequiredMessage,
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
} from "../../../constants/planMessage.constant.js";

const saasPlanSelect = {
    id: true,
    name: true,
    slug: true,
    description: true,
    price: true,
    monthlyPrice: true,
    yearlyPrice: true,
    durationInDays: true,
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
    const payload = saasPlanCreateFormatter(body);

    if (!payload.name) {
        return returnFormatter(false, planNameRequiredMessage);
    }
    if (!payload.slug) {
        return returnFormatter(false, planSlugRequiredMessage);
    }

    const isWebOnly = Boolean(payload.webAccess && !payload.appAccess);
    if (isWebOnly) {
        if (payload.monthlyPrice !== null && payload.monthlyPrice !== undefined) {
            return returnFormatter(false, "Monthly pricing is not allowed for web-only plans. Web-only plans must be yearly.");
        }
        if (payload.yearlyPrice === null || payload.yearlyPrice === undefined || isNaN(payload.yearlyPrice)) {
            return returnFormatter(false, "Yearly price is required for web-only plans.");
        }
        if (payload.price === undefined || isNaN(payload.price)) {
            payload.price = payload.yearlyPrice;
        }
        if (!payload.durationInDays || isNaN(payload.durationInDays)) {
            payload.durationInDays = 365;
        }
    } else {
        if (payload.price === undefined || isNaN(payload.price)) {
            if (payload.monthlyPrice !== null && payload.monthlyPrice !== undefined) {
                payload.price = payload.monthlyPrice;
            } else if (payload.yearlyPrice !== null && payload.yearlyPrice !== undefined) {
                payload.price = payload.yearlyPrice;
            } else {
                return returnFormatter(false, planPriceRequiredMessage);
            }
        }
        if (!payload.durationInDays || isNaN(payload.durationInDays)) {
            payload.durationInDays = 30;
        }
    }

    if (!payload.services || payload.services.length === 0) {
        return returnFormatter(false, planServicesRequiredMessage);
    }
    if (!validateServices(payload.services)) {
        return returnFormatter(false, planServicesFormatMessage);
    }

    // Check duplicate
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
            ...payload,
            services: payload.services.map(s => String(s).toUpperCase())
        },
        select: saasPlanSelect
    });

    await writeAdminAuditLog(prisma, {
        adminUser,
        module: "BILLINGS",
        action: "CREATE_SAAS_PLAN",
        entityId: plan.id,
        oldValue: null,
        newValue: plan,
        description: `Created new SaaS Plan: "${plan.name}"`
    });

    return returnFormatter(true, planCreatedSuccessMessage, plan);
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
    if (status) {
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

    if (adminUser) {
        await writeAdminAuditLog(prisma, {
            adminUser,
            module: "BILLINGS",
            action: "LIST_PLANS",
            newValue: query,
            description: "Listed SaaS subscription plans"
        });
    }

    return returnFormatter(true, planListSuccessMessage, {
        items,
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

    if (adminUser) {
        await writeAdminAuditLog(prisma, {
            adminUser,
            module: "BILLINGS",
            action: "VIEW_PLAN_DETAILS",
            entityId: id,
            description: `Viewed details of SaaS Plan: "${plan.name}"`
        });
    }

    return returnFormatter(true, planDetailSuccessMessage, plan);
};

export const updateSaaSPlanHelper = async (id, body, adminUser = null) => {
    const existingPlan = await prisma.saaSPlan.findUnique({
        where: { id }
    });

    if (!existingPlan) {
        return returnFormatter(false, planNotFoundMessage);
    }

    const payload = saasPlanUpdateFormatter(body);

    if (payload.name === "") {
        return returnFormatter(false, planNameRequiredMessage);
    }
    if (payload.slug === "") {
        return returnFormatter(false, planSlugRequiredMessage);
    }
    if (payload.price !== undefined && isNaN(payload.price)) {
        return returnFormatter(false, planPriceRequiredMessage);
    }
    if (payload.durationInDays !== undefined && isNaN(payload.durationInDays)) {
        return returnFormatter(false, planDurationRequiredMessage);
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

    const effectiveWebAccess = payload.webAccess !== undefined ? payload.webAccess : existingPlan.webAccess;
    const effectiveAppAccess = payload.appAccess !== undefined ? payload.appAccess : existingPlan.appAccess;
    const isWebOnly = Boolean(effectiveWebAccess && !effectiveAppAccess);

    if (isWebOnly) {
        const monthly = payload.monthlyPrice !== undefined ? payload.monthlyPrice : existingPlan.monthlyPrice;
        if (monthly !== null && monthly !== undefined) {
            return returnFormatter(false, "Monthly pricing is not allowed for web-only plans. Web-only plans must be yearly.");
        }
    }

    // Check unique conflict for name/slug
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

    await writeAdminAuditLog(prisma, {
        adminUser,
        module: "BILLINGS",
        action: "UPDATE_SAAS_PLAN",
        entityId: id,
        oldValue: existingPlan,
        newValue: updatedPlan,
        description: `Updated SaaS Plan details for: "${updatedPlan.name}"`
    });

    return returnFormatter(true, planUpdatedSuccessMessage, updatedPlan);
};

export const toggleSaaSPlanStatusHelper = async (id, adminUser = null) => {
    const existingPlan = await prisma.saaSPlan.findUnique({
        where: { id }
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

    await writeAdminAuditLog(prisma, {
        adminUser,
        module: "BILLINGS",
        action: "TOGGLE_SAAS_PLAN_STATUS",
        entityId: id,
        oldValue: existingPlan,
        newValue: updatedPlan,
        description: `Toggled status of SaaS Plan "${updatedPlan.name}" to ${newStatus}`
    });

    return returnFormatter(true, planStatusToggleSuccessMessage, updatedPlan);
};

export const deleteSaaSPlanHelper = async (id, adminUser = null) => {
    const existingPlan = await prisma.saaSPlan.findUnique({
        where: { id }
    });

    if (!existingPlan) {
        return returnFormatter(false, planNotFoundMessage);
    }

    // Check if any active subscriptions are using this plan
    const activeSubscription = await prisma.merchantSubscription.findFirst({
        where: {
            planId: id,
            status: "ACTIVE"
        }
    });

    if (activeSubscription) {
        // If it's active in subscriptions, we can just deactivate it instead of deletion to preserve history
        const deactivatedPlan = await prisma.saaSPlan.update({
            where: { id },
            data: { status: "INACTIVE" },
            select: saasPlanSelect
        });

        await writeAdminAuditLog(prisma, {
            adminUser,
            module: "BILLINGS",
            action: "TOGGLE_SAAS_PLAN_STATUS",
            entityId: id,
            oldValue: existingPlan,
            newValue: deactivatedPlan,
            description: `Deactivated SaaS Plan "${deactivatedPlan.name}" (instead of deletion due to active subscribers)`
        });

        return returnFormatter(true, "Plan cannot be deleted as it has active subscribers. Status changed to INACTIVE instead.", deactivatedPlan);
    }

    await prisma.saaSPlan.delete({
        where: { id }
    });

    await writeAdminAuditLog(prisma, {
        adminUser,
        module: "BILLINGS",
        action: "DELETE_SAAS_PLAN",
        entityId: id,
        oldValue: existingPlan,
        newValue: null,
        description: `Deleted SaaS Plan: "${existingPlan.name}"`
    });

    return returnFormatter(true, planDeletedSuccessMessage, {});
};

export const getPlanServiceOptionsHelper = async (adminUser = null) => {
    if (adminUser) {
        await writeAdminAuditLog(prisma, {
            adminUser,
            module: "BILLINGS",
            action: "VIEW_PLAN_SERVICE_OPTIONS",
            description: "Viewed SaaS plan available service configurations"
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
