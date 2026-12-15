import prisma from "../../../../config/db.js";
import { returnFormatter } from "../../../../formatters/common.formatter.js";
import { writeMerchantAuditLog } from "../../audit/merchantAudit.helper.js";

const writeAdminAuditLog = async (tx, payload = {}) => {
    const adminUser = payload.adminUser;
    const performedBy = typeof adminUser === 'string' ? adminUser : adminUser?.uid || null;
    let merchantId = adminUser?.merchantId || null;

    if (!merchantId && performedBy) {
        const dbUser = await prisma.user.findUnique({
            where: { uid: performedBy },
            select: { merchantId: true }
        });
        merchantId = dbUser?.merchantId || null;
    }

    return writeMerchantAuditLog(tx, {
        merchantId,
        action: payload.action,
        entityId: payload.entityId,
        oldValue: payload.oldValue,
        newValue: payload.newValue,
        performedBy,
    });
};
import {
    invalidMilestoneCoinsMessage,
    invalidMilestoneMetricTypeMessage,
    invalidMilestoneOwnerTypeMessage,
    invalidMilestoneRuleIdMessage,
    invalidMilestoneThresholdMessage,
    milestoneHistoryFetchSuccessMessage,
    milestoneRuleCreateSuccessMessage,
    milestoneRuleDeleteSuccessMessage,
    milestoneRuleListSuccessMessage,
    milestoneRuleNotFoundMessage,
    milestoneRuleUpdateSuccessMessage,
} from "../../../../constants/adminMessage.constant.js";
import { getMilestoneAchievementHistory } from "../../../common/milestone/milestone.helper.js";

const validOwnerTypes = new Set(["USER", "DRIVER"]);
const validMetricTypes = new Set(["COMPLETED_RIDES"]);

const normalizeString = (value) => String(value || "").trim().toUpperCase();
const normalizeMilestoneWriteData = (data = {}) => ({
    ...data,
    ownerType: data.ownerType === undefined ? undefined : normalizeString(data.ownerType),
    metricType: data.metricType === undefined ? undefined : normalizeString(data.metricType),
});
const normalizeInteger = (value) => {
    if (value === undefined || value === null || value === "") return undefined;

    const parsed = Number(value);
    return Number.isInteger(parsed) ? parsed : Number.NaN;
};

const formatMilestoneRule = (rule) => ({
    id: rule.id,
    name: rule.name || "Milestone Rule",
    ownerType: rule.ownerType,
    metricType: rule.metricType,
    threshold: Number(rule.threshold || 0),
    coins: Number(rule.coins || 0),
    duration: Number(rule.duration || 0),
    isActive: Boolean(rule.isActive),
    createdAt: rule.createdAt,
    updatedAt: rule.updatedAt,
});

const validateMilestonePayload = (body, { partial = false } = {}) => {
    const payload = {
        name: body?.name === undefined ? undefined : String(body.name).trim(),
        ownerType: body?.ownerType === undefined ? undefined : normalizeString(body.ownerType),
        metricType: body?.metricType === undefined ? undefined : normalizeString(body.metricType),
        threshold: normalizeInteger(body?.threshold),
        coins: normalizeInteger(body?.coins),
        duration: normalizeInteger(body?.duration),
        isActive: body?.isActive,
    };

    if (!partial || payload.name !== undefined) {
        if (payload.name !== undefined && (typeof payload.name !== "string" || payload.name.trim() === "")) {
            return returnFormatter(false, "Invalid milestone name. Cannot be empty.");
        }
    }

    if (!partial || payload.ownerType !== undefined) {
        if (!validOwnerTypes.has(payload.ownerType)) {
            return returnFormatter(false, invalidMilestoneOwnerTypeMessage);
        }
    }

    if (!partial || payload.metricType !== undefined) {
        if (!validMetricTypes.has(payload.metricType)) {
            return returnFormatter(false, invalidMilestoneMetricTypeMessage);
        }
    }

    if (!partial || payload.threshold !== undefined) {
        if (!Number.isInteger(payload.threshold) || payload.threshold < 1) {
            return returnFormatter(false, invalidMilestoneThresholdMessage);
        }
    }

    if (!partial || payload.coins !== undefined) {
        if (!Number.isInteger(payload.coins) || payload.coins < 0) {
            return returnFormatter(false, invalidMilestoneCoinsMessage);
        }
    }

    if (!partial || payload.duration !== undefined) {
        if (payload.duration !== undefined && (!Number.isInteger(payload.duration) || payload.duration < 0)) {
            return returnFormatter(false, "Invalid milestone duration. Must be a non-negative integer.");
        }
    }

    if (payload.isActive !== undefined) {
        payload.isActive = Boolean(payload.isActive);
    }

    return returnFormatter(true, "", payload);
};

export const listMilestoneRulesHelper = async (query = {}, merchantId = null) => {
    if (!merchantId) {
        return returnFormatter(false, milestoneRuleNotFoundMessage);
    }

    const page = Number(query.page) > 0 ? Number(query.page) : 1;
    const limit = Number(query.limit) > 0 ? Number(query.limit) : 10;
    const skip = (page - 1) * limit;

    const ownerType = query?.ownerType ? normalizeString(query.ownerType) : "";
    const metricType = query?.metricType ? normalizeString(query.metricType) : "";
    const isActive = query?.isActive === undefined ? undefined : String(query.isActive).toLowerCase() === "true";

    if (ownerType && !validOwnerTypes.has(ownerType)) {
        return returnFormatter(false, invalidMilestoneOwnerTypeMessage);
    }

    if (metricType && !validMetricTypes.has(metricType)) {
        return returnFormatter(false, invalidMilestoneMetricTypeMessage);
    }

    const where = { merchantId };

    if (ownerType) where.ownerType = ownerType;
    if (metricType) where.metricType = metricType;
    if (isActive !== undefined) where.isActive = isActive;

    const [rules, total] = await Promise.all([
        prisma.adminMilestoneRule.findMany({
            where,
            orderBy: [
                { ownerType: "asc" },
                { threshold: "asc" },
            ],
            skip,
            take: limit,
        }),
        prisma.adminMilestoneRule.count({ where }),
    ]);

    return returnFormatter(true, milestoneRuleListSuccessMessage, {
        items: rules.map(formatMilestoneRule),
        total: total,
        pagination: {
            page,
            limit,
            total,
            totalPages: Math.max(1, Math.ceil(total / limit)),
        },
    });
};

export const createMilestoneRuleHelper = async (body, adminUser = null, merchantId = null) => {
    if (!merchantId) {
        return returnFormatter(false, milestoneRuleNotFoundMessage);
    }

    const validation = validateMilestonePayload(body);

    if (!validation.status) {
        return validation;
    }

    const rule = await prisma.adminMilestoneRule.create({
        data: normalizeMilestoneWriteData({
            ...validation.data,
            merchantId,
        }),
    });

    await writeAdminAuditLog(prisma, {
        adminUser,
        module: "PROMOTIONS",
        action: "CREATE_MILESTONE_RULE",
        entityId: rule.id,
        oldValue: null,
        newValue: rule,
    });

    return returnFormatter(true, milestoneRuleCreateSuccessMessage, formatMilestoneRule(rule));
};

export const updateMilestoneRuleHelper = async (id, body, adminUser = null, merchantId = null) => {
    if (!id) {
        return returnFormatter(false, invalidMilestoneRuleIdMessage);
    }
    if (!merchantId) {
        return returnFormatter(false, milestoneRuleNotFoundMessage);
    }

    const validation = validateMilestonePayload(body, { partial: true });

    if (!validation.status) {
        return validation;
    }

    const data = Object.fromEntries(
        Object.entries(validation.data).filter(([, value]) => value !== undefined),
    );

    if (!Object.keys(data).length) {
        return returnFormatter(false, milestoneRuleNotFoundMessage);
    }

    const existingRule = await prisma.adminMilestoneRule.findFirst({
        where: { id, merchantId },
        select: { id: true },
    });

    if (!existingRule) {
        return returnFormatter(false, milestoneRuleNotFoundMessage);
    }

    const rule = await prisma.adminMilestoneRule.update({
        where: { id },
        data: normalizeMilestoneWriteData(data),
    });

    await writeAdminAuditLog(prisma, {
        adminUser,
        module: "PROMOTIONS",
        action: "UPDATE_MILESTONE_RULE",
        entityId: rule.id,
        oldValue: existingRule,
        newValue: rule,
    });

    return returnFormatter(true, milestoneRuleUpdateSuccessMessage, formatMilestoneRule(rule));
};

export const deleteMilestoneRuleHelper = async (id, adminUser = null, merchantId = null) => {
    if (!id) {
        return returnFormatter(false, invalidMilestoneRuleIdMessage);
    }
    if (!merchantId) {
        return returnFormatter(false, milestoneRuleNotFoundMessage);
    }

    const existingRule = await prisma.adminMilestoneRule.findFirst({
        where: { id, merchantId },
        select: { id: true },
    });

    if (!existingRule) {
        return returnFormatter(false, milestoneRuleNotFoundMessage);
    }

    await prisma.adminMilestoneRule.delete({
        where: { id },
    });

    await writeAdminAuditLog(prisma, {
        adminUser,
        module: "PROMOTIONS",
        action: "DELETE_MILESTONE_RULE",
        entityId: existingRule.id,
        oldValue: existingRule,
        newValue: null,
    });

    return returnFormatter(true, milestoneRuleDeleteSuccessMessage, null);
};

export const getMilestoneHistoryHelper = async (query = {}, merchantId = null) => {
    const history = await getMilestoneAchievementHistory({
        merchantId,
        ownerType: query?.ownerType?.trim() || undefined,
        metricType: query?.metricType?.trim() || undefined,
        ruleId: query?.ruleId?.trim() || undefined,
        userId: query?.userId?.trim() || undefined,
        search: query?.search?.trim() || undefined,
        fromDate: query?.fromDate?.trim() || query?.dateFrom?.trim() || undefined,
        toDate: query?.toDate?.trim() || query?.dateTo?.trim() || undefined,
        coinsMin: query?.coinsMin?.trim() || query?.minCoins?.trim() || undefined,
        coinsMax: query?.coinsMax?.trim() || query?.maxCoins?.trim() || undefined,
        page: query?.page,
        limit: query?.limit,
    });

    return returnFormatter(true, milestoneHistoryFetchSuccessMessage, history);
};

export const getMilestoneRuleDetailsHelper = async (id, merchantId = null) => {
    if (!id) {
        return returnFormatter(false, invalidMilestoneRuleIdMessage);
    }
    if (!merchantId) {
        return returnFormatter(false, milestoneRuleNotFoundMessage);
    }

    const rule = await prisma.adminMilestoneRule.findFirst({
        where: { id, merchantId },
    });

    if (!rule) {
        return returnFormatter(false, milestoneRuleNotFoundMessage);
    }

    return returnFormatter(true, "Milestone rule details fetched successfully", formatMilestoneRule(rule));
};

export const updateMilestoneRuleStatusHelper = async (id, isActive, adminUser = null, merchantId = null) => {
    if (!id) {
        return returnFormatter(false, invalidMilestoneRuleIdMessage);
    }
    if (!merchantId) {
        return returnFormatter(false, milestoneRuleNotFoundMessage);
    }

    const existingRule = await prisma.adminMilestoneRule.findFirst({
        where: { id, merchantId },
        select: { id: true, isActive: true },
    });

    if (!existingRule) {
        return returnFormatter(false, milestoneRuleNotFoundMessage);
    }

    const rule = await prisma.adminMilestoneRule.update({
        where: { id },
        data: { isActive: Boolean(isActive) },
    });

    await writeAdminAuditLog(prisma, {
        adminUser,
        module: "PROMOTIONS",
        action: "UPDATE_MILESTONE_RULE_STATUS",
        entityId: rule.id,
        oldValue: existingRule,
        newValue: rule,
    });

    return returnFormatter(true, "Milestone rule status updated successfully", formatMilestoneRule(rule));
};

export const getMilestoneUsageHistoryHelper = async (milestoneId, query = {}, merchantId = null) => {
    if (!milestoneId) {
        return returnFormatter(false, invalidMilestoneRuleIdMessage);
    }
    const history = await getMilestoneAchievementHistory({
        merchantId,
        ruleId: milestoneId,
        userId: query?.userId?.trim() || undefined,
        search: query?.search?.trim() || undefined,
        fromDate: query?.fromDate?.trim() || query?.dateFrom?.trim() || undefined,
        toDate: query?.toDate?.trim() || query?.dateTo?.trim() || undefined,
        coinsMin: query?.coinsMin?.trim() || query?.minCoins?.trim() || undefined,
        coinsMax: query?.coinsMax?.trim() || query?.maxCoins?.trim() || undefined,
        page: query?.page,
        limit: query?.limit,
    });

    return returnFormatter(true, milestoneHistoryFetchSuccessMessage, history);
};
