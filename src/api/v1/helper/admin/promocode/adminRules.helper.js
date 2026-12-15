import prisma from "../../../config/db.js";
import { writeAdminAuditLog } from "../audit/adminAudit.helper.js";

import {
    addRuleSuccessMessage,
    ruleFetchMessage,
    ruleUpdateMessage,
    ruleDeleteMessage,
    ruleNotFoundMessage,
    ruleAlreadyExistMessage
} from "../../../constants/adminMessage.constant.js";

import { returnFormatter } from "../../../formatters/common.formatter.js";
import { buildPagination, parseListQuery } from "../../common/listQuery.helper.js";

import {
    ruleFormatter,
    updateRuleFormatter
} from "../../../formatters/admin/promocode/adminRules.formatter.js";


// ---------------------------- add Rule ------------------------------

export async function addRule(requestData, adminUser = null) {
    try {
        const formattedData = ruleFormatter(requestData);

        const exist = await prisma.adminRule.findFirst({
            where: {
                name: formattedData.name,
                ruleType: formattedData.ruleType
            }
        });

        if (exist) {
            return returnFormatter(false, ruleAlreadyExistMessage);
        }

        if (formattedData.promoCodeId) {
            const promoCodeData = await prisma.promoCode.findUnique({
                where: { id: formattedData.promoCodeId }
            });

            if (!promoCodeData) {
                return returnFormatter(false, "Promo code not found");
            }
        }

        const newRule = await prisma.adminRule.create({
            data: formattedData
        });

        await writeAdminAuditLog(prisma, {
            adminUser,
            module: "PROMOTIONS",
            action: "CREATE_ADMIN_RULE",
            entityId: newRule.id,
            oldValue: null,
            newValue: newRule
        });

        return returnFormatter(true, addRuleSuccessMessage, newRule);
    } catch (error) {
        return returnFormatter(false, error.message);
    }
}


// ---------------------------- update Rule ------------------------------

export async function updateRule(requestData, adminUser = null) {
    try {
        const { id } = requestData.body;

        const ruleData = await prisma.adminRule.findUnique({
            where: { id }
        });

        if (!ruleData) {
            return returnFormatter(false, ruleNotFoundMessage);
        }

        const formattedData = updateRuleFormatter(requestData);

        const updatedRule = await prisma.adminRule.update({
            where: { id },
            data: formattedData
        });

        await writeAdminAuditLog(prisma, {
            adminUser,
            module: "PROMOTIONS",
            action: "UPDATE_ADMIN_RULE",
            entityId: updatedRule.id,
            oldValue: ruleData,
            newValue: updatedRule
        });

        return returnFormatter(true, ruleUpdateMessage, updatedRule);
    } catch (error) {
        return returnFormatter(false, error.message);
    }
}


// ---------------------------- get Rule ------------------------------

export async function getRuleInfo(id) {
    try {
        const ruleData = await prisma.adminRule.findUnique({
            where: { id },
            include: {
                promoCode: true
            }
        });

        if (!ruleData) {
            return returnFormatter(false, ruleNotFoundMessage);
        }

        return returnFormatter(true, ruleFetchMessage, ruleData);
    } catch (error) {
        return returnFormatter(false, error.message);
    }
}


// ---------------------------- get All Rule ------------------------------

const ruleTypes = new Set(["PROMO", "SURGE", "COMMISSION", "PRICING"]);

export async function getAllRuleInfo(query = {}) {
    try {
        const { page, limit, search, skip, fromDate, toDate } = parseListQuery(query);
        const normalizedSearch = search.toUpperCase();
        const where = {
            ...(search ? {
                OR: [
                    { name: { contains: search, mode: "insensitive" } },
                    ...(ruleTypes.has(normalizedSearch) ? [{ ruleType: normalizedSearch }] : []),
                    { promoCode: { is: { code: { contains: search, mode: "insensitive" } } } },
                ],
            } : {}),
            ...(fromDate || toDate ? {
                createdAt: {
                    ...(fromDate ? { gte: fromDate } : {}),
                    ...(toDate ? { lte: toDate } : {}),
                }
            } : {}),
        };

        const [total, ruleData] = await Promise.all([
            prisma.adminRule.count({ where }),
            prisma.adminRule.findMany({
                where,
                include: {
                    promoCode: true
                },
                skip,
                take: limit,
                orderBy: {
                    createdAt: "desc"
                }
            }),
        ]);

        return returnFormatter(true, ruleFetchMessage, {
            items: ruleData,
            pagination: buildPagination({ page, limit, total }),
        });
    } catch (error) {
        return returnFormatter(false, error.message);
    }
}


// ---------------------------- delete Rule ------------------------------

export async function deleteRuleInfo(id, adminUser = null) {
    try {
        const ruleData = await prisma.adminRule.findUnique({
            where: { id }
        });

        if (!ruleData) {
            return returnFormatter(false, ruleNotFoundMessage);
        }

        await prisma.adminRule.delete({
            where: { id }
        });

        await writeAdminAuditLog(prisma, {
            adminUser,
            module: "PROMOTIONS",
            action: "DELETE_ADMIN_RULE",
            entityId: ruleData.id,
            oldValue: ruleData,
            newValue: null
        });

        return returnFormatter(true, ruleDeleteMessage);
    } catch (error) {
        return returnFormatter(false, error.message);
    }
}
