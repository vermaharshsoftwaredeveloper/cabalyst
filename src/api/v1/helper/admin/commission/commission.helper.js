import prisma from "../../../config/db.js";

import {
    addCommissionSuccessMessage,
    commissionFetchMessage,
    commissionUpdateMessage,
    commissionDeleteMessage,
    commissionNotFoundMessage,
    commissionAlreadyExistMessage
} from "../../../constants/adminMessage.constant.js";

import { returnFormatter } from "../../../formatters/common.formatter.js";
import { writeAdminAuditLog } from "../audit/adminAudit.helper.js";
import { buildPagination, parseListQuery } from "../../common/listQuery.helper.js";

import {
    commissionFormatter,
    updateCommissionFormatter
} from "../../../formatters/admin/commission/commission.formatter.js";


// ---------------------------- add Commission Rule ------------------------------

export async function addCommissionRule(requestData, adminUser = null) {
    try {
        const merchantId = requestData.merchantId || (requestData.user && requestData.user.merchantId);
        if (merchantId) {
            const merchant = await prisma.merchant.findUnique({
                where: { merchantId },
                include: { currentPlan: true }
            });
            if (merchant && merchant.revenueModel === 'SUBSCRIPTION') {
                return returnFormatter(false, 'Commission configuration is not allowed under a subscription-based merchant model.');
            }
        }

        const formattedData = commissionFormatter(requestData);

        const exist = await prisma.adminCommissionRule.findFirst({
            where: {
                name: formattedData.name
            }
        });

        if (exist) {
            return returnFormatter(false, commissionAlreadyExistMessage);
        }

        const newCommissionRule = await prisma.adminCommissionRule.create({
            data: formattedData
        });

        await writeAdminAuditLog(prisma, {
            adminUser,
            module: "PRICING",
            action: "CREATE_COMMISSION_RULE",
            entityId: newCommissionRule.id,
            oldValue: null,
            newValue: newCommissionRule
        });

        return returnFormatter(true, addCommissionSuccessMessage, newCommissionRule);
    } catch (error) {
        return returnFormatter(false, error.message);
    }
}


// ---------------------------- update Commission Rule ------------------------------

export async function updateCommissionRule(requestData, adminUser = null) {
    try {
        const merchantId = requestData.merchantId || (requestData.user && requestData.user.merchantId);
        if (merchantId) {
            const merchant = await prisma.merchant.findUnique({
                where: { merchantId },
                include: { currentPlan: true }
            });
            if (merchant && merchant.revenueModel === 'SUBSCRIPTION') {
                return returnFormatter(false, 'Commission configuration is not allowed under a subscription-based merchant model.');
            }
        }

        const { id } = requestData.body;

        const commissionRuleData = await prisma.adminCommissionRule.findUnique({
            where: { id }
        });

        if (!commissionRuleData) {
            return returnFormatter(false, commissionNotFoundMessage);
        }

        const formattedData = updateCommissionFormatter(requestData);

        const updatedCommissionRule = await prisma.adminCommissionRule.update({
            where: { id },
            data: formattedData
        });

        await writeAdminAuditLog(prisma, {
            adminUser,
            module: "PRICING",
            action: "UPDATE_COMMISSION_RULE",
            entityId: updatedCommissionRule.id,
            oldValue: commissionRuleData,
            newValue: updatedCommissionRule
        });

        return returnFormatter(true, commissionUpdateMessage, updatedCommissionRule);
    } catch (error) {
        return returnFormatter(false, error.message);
    }
}


// ---------------------------- get Commission Rule ------------------------------

export async function getCommissionRuleInfo(id) {
    try {
        const commissionRuleData = await prisma.adminCommissionRule.findUnique({
            where: { id },
            include: {
                city: true,
                vehicleCategory: true,
                driver: true
            }
        });

        if (!commissionRuleData) {
            return returnFormatter(false, commissionNotFoundMessage);
        }

        return returnFormatter(true, commissionFetchMessage, commissionRuleData);
    } catch (error) {
        return returnFormatter(false, error.message);
    }
}


// ---------------------------- get All Commission Rule ------------------------------

export async function getAllCommissionRuleInfo(query = {}) {
    try {
        const { page, limit, search, skip, fromDate, toDate } = parseListQuery(query);
        const where = {
            ...(search ? {
                OR: [
                    { name: { contains: search, mode: "insensitive" } },
                    { city: { is: { name: { contains: search, mode: "insensitive" } } } },
                    { vehicleCategory: { is: { name: { contains: search, mode: "insensitive" } } } },
                    { driver: { is: { firstName: { contains: search, mode: "insensitive" } } } },
                    { driver: { is: { lastName: { contains: search, mode: "insensitive" } } } },
                ],
            } : {}),
            ...(fromDate || toDate ? {
                createdAt: {
                    ...(fromDate ? { gte: fromDate } : {}),
                    ...(toDate ? { lte: toDate } : {}),
                }
            } : {}),
        };

        const [total, commissionRuleData] = await Promise.all([
            prisma.adminCommissionRule.count({ where }),
            prisma.adminCommissionRule.findMany({
                where,
                include: {
                    city: true,
                    vehicleCategory: true,
                    driver: true
                },
                skip,
                take: limit,
                orderBy: {
                    createdAt: "desc"
                }
            }),
        ]);

        return returnFormatter(true, commissionFetchMessage, {
            items: commissionRuleData,
            pagination: buildPagination({ page, limit, total }),
        });
    } catch (error) {
        return returnFormatter(false, error.message);
    }
}


// ---------------------------- delete Commission Rule ------------------------------

export async function deleteCommissionRuleInfo(id, adminUser = null) {
    try {
        const commissionRuleData = await prisma.adminCommissionRule.findUnique({
            where: { id }
        });

        if (!commissionRuleData) {
            return returnFormatter(false, commissionNotFoundMessage);
        }

        await prisma.adminCommissionRule.delete({
            where: { id }
        });

        await writeAdminAuditLog(prisma, {
            adminUser,
            module: "PRICING",
            action: "DELETE_COMMISSION_RULE",
            entityId: commissionRuleData.id,
            oldValue: commissionRuleData,
            newValue: null
        });

        return returnFormatter(true, commissionDeleteMessage);
    } catch (error) {
        return returnFormatter(false, error.message);
    }
}
