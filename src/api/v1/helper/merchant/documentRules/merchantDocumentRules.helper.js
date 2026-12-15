import { z } from 'zod';
import prisma from '../../../config/db.js';
import { returnFormatter } from '../../../formatters/common.formatter.js';
import {
    formatMerchantDocumentRule,
} from '../../../formatters/merchant/document/merchantDocument.formatter.js';
import {
    merchantDocumentRuleAlreadyActiveMessage,
    merchantDocumentRuleAlreadyInactiveMessage,
    merchantDocumentRuleCreateSuccessMessage,
    merchantDocumentRuleDeleteSuccessMessage,
    merchantDocumentRuleDetailSuccessMessage,
    merchantDocumentRuleDuplicateNameMessage,
    merchantDocumentRuleHasSubmissionsMessage,
    merchantDocumentRuleInvalidMessage,
    merchantDocumentRuleInvalidTargetTypeMessage,
    merchantDocumentRuleItemKeyRequiredMessage,
    merchantDocumentRuleItemTitleRequiredMessage,
    merchantDocumentRuleItemsRequiredMessage,
    merchantDocumentRuleListSuccessMessage,
    merchantDocumentRuleNameRequiredMessage,
    merchantDocumentRuleNoUpdateDataMessage,
    merchantDocumentRuleNotFoundMessage,
    merchantDocumentRuleStatusUpdateSuccessMessage,
    merchantDocumentRuleTargetTypeRequiredMessage,
    merchantDocumentRuleUpdateSuccessMessage,
} from '../../../constants/merchantDocumentMessage.constant.js';
import { writeMerchantAuditLog } from '../audit/merchantAudit.helper.js';
import { buildInclusiveDateRange } from '../../../utils/dateRange.util.js';

const merchantDocumentTargetTypes = ['DRIVER', 'VEHICLE'];

const generateDocumentKey = (title) => {
    if (!title) return '';
    return title
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '');
};

const createRuleSchema = z.object({
    title: z.string().trim().min(1, merchantDocumentRuleItemTitleRequiredMessage),
    documentKey: z.string().trim().optional(),
    targetType: z.enum(['DRIVER', 'VEHICLE'], {
        required_error: merchantDocumentRuleTargetTypeRequiredMessage,
    }),
    vehicleCategoryId: z.string().trim().optional().nullable(),
    isActive: z.boolean().optional(),
    isRequired: z.boolean().optional(),
    isEditable: z.boolean().optional(),
    documentNumberRequired: z.boolean().optional(),
    frontImageRequired: z.boolean().optional(),
    backImageRequired: z.boolean().optional(),
    expiryRequired: z.boolean().optional(),
    sortOrder: z.number().int().min(0).optional(),
});

const updateRuleSchema = z.object({
    title: z.string().trim().min(1, merchantDocumentRuleItemTitleRequiredMessage).optional(),
    documentKey: z.string().trim().optional(),
    targetType: z.enum(['DRIVER', 'VEHICLE']).optional(),
    vehicleCategoryId: z.string().trim().optional().nullable(),
    isActive: z.boolean().optional(),
    isRequired: z.boolean().optional(),
    isEditable: z.boolean().optional(),
    documentNumberRequired: z.boolean().optional(),
    frontImageRequired: z.boolean().optional(),
    backImageRequired: z.boolean().optional(),
    expiryRequired: z.boolean().optional(),
    sortOrder: z.number().int().min(0).optional(),
});

const ruleIdSchema = z.string().trim().min(1, merchantDocumentRuleNotFoundMessage);

const normalizeRulePayload = (body = {}) => {
    const targetType = body.targetType || body.type || body.appliesTo;
    const documentKey = body.documentKey || body.key;
    const title = body.title || body.name;

    return {
        title: title ? String(title).trim() : title,
        documentKey: documentKey ? String(documentKey).trim() : undefined,
        targetType: targetType ? String(targetType).trim().toUpperCase() : targetType,
        vehicleCategoryId: body.vehicleCategoryId || null,
        isActive: body.isActive,
        isRequired: body.isRequired,
        isEditable: body.isEditable ?? body.isEditableByEntity,
        documentNumberRequired: body.documentNumberRequired ?? body.numberRequired,
        frontImageRequired: body.frontImageRequired,
        backImageRequired: body.backImageRequired,
        expiryRequired: body.expiryRequired,
        sortOrder: body.sortOrder === undefined || body.sortOrder === null || body.sortOrder === ''
            ? undefined
            : Number(body.sortOrder),
    };
};

const getRuleInclude = {
    items: {
        orderBy: [
            { sortOrder: 'asc' },
            { createdAt: 'asc' },
        ],
    },
};

const validateRuleItems = (items = []) => {
    const seenKeys = new Set();

    for (const item of items) {
        if (!item.documentKey) {
            return merchantDocumentRuleItemKeyRequiredMessage;
        }

        if (!item.title) {
            return merchantDocumentRuleItemTitleRequiredMessage;
        }

        const normalizedKey = item.documentKey.toLowerCase();
        if (seenKeys.has(normalizedKey)) {
            return 'Duplicate document key found in rule items.';
        }

        seenKeys.add(normalizedKey);
    }

    return null;
};

const buildRuleWhere = (merchantId, search = '', targetType = null, fromDate = undefined, toDate = undefined) => {
    const where = {
        merchantId,
        ...(targetType ? { targetType } : {}),
    };

    const createdRange = buildInclusiveDateRange(fromDate, toDate);
    if (createdRange) {
        where.createdAt = createdRange;
    }

    if (search) {
        where.OR = [
            {
                name: {
                    contains: search,
                    mode: 'insensitive',
                },
            },
            {
                items: {
                    some: {
                        OR: [
                            {
                                title: {
                                    contains: search,
                                    mode: 'insensitive',
                                },
                            },
                            {
                                documentKey: {
                                    contains: search,
                                    mode: 'insensitive',
                                },
                            },
                        ],
                    },
                },
            },
        ];
    }

    return where;
};

const ensureMerchantDocumentRule = async (merchantId, ruleId) => {
    const rule = await prisma.merchantDocumentRule.findFirst({
        where: {
            ruleId,
            merchantId,
        },
        include: getRuleInclude,
    });

    if (!rule) {
        return returnFormatter(false, merchantDocumentRuleNotFoundMessage, null);
    }

    return returnFormatter(true, merchantDocumentRuleDetailSuccessMessage, rule);
};

const buildRuleData = (payload = {}, merchantId = null) => ({
    name: payload.name?.trim(),
    targetType: payload.targetType,
    vehicleCategoryId: payload.vehicleCategoryId || null,
    isActive: payload.isActive ?? true,
    ...(merchantId ? { merchantId } : {}),
});

const buildRuleItemData = (items = []) => items.map((item) => ({
    documentKey: item.documentKey,
    title: item.title,
    isRequired: item.isRequired ?? true,
    isEditable: item.isEditable ?? true,
    documentNumberRequired: item.documentNumberRequired ?? false,
    frontImageRequired: item.frontImageRequired ?? true,
    backImageRequired: item.backImageRequired ?? false,
    expiryRequired: item.expiryRequired ?? false,
    sortOrder: item.sortOrder ?? null,
}));

const hasSubmissions = async (merchantId, ruleId) => {
    const [driverCount, vehicleCount] = await Promise.all([
        prisma.merchantDriverDocument.count({
            where: {
                merchantId,
                ruleId,
            },
        }),
        prisma.merchantVehicleDocument.count({
            where: {
                merchantId,
                ruleId,
            },
        }),
    ]);

    return driverCount + vehicleCount > 0;
};

export const getAllMerchantDocumentRulesHelper = async (query, merchantId) => {
    try {
        const page = Math.max(Number(query?.page || 1), 1);
        const limit = Math.max(Number(query?.limit || 10), 1);
        const search = String(query?.search || '').trim();
        const targetType = merchantDocumentTargetTypes.includes(String(query?.targetType || query?.type || '').trim().toUpperCase())
            ? String(query?.targetType || query?.type || '').trim().toUpperCase()
            : null;

        let fromDate = undefined;
        let toDate = undefined;

        if (query?.fromDate) {
            const parsed = new Date(query.fromDate);
            if (!Number.isNaN(parsed.getTime())) {
                parsed.setHours(0, 0, 0, 0);
                fromDate = parsed;
            }
        }

        if (query?.toDate) {
            const parsed = new Date(query.toDate);
            if (!Number.isNaN(parsed.getTime())) {
                parsed.setHours(23, 59, 59, 999);
                toDate = parsed;
            }
        }

        const where = buildRuleWhere(merchantId, search, targetType, fromDate, toDate);

        const [items, total] = await Promise.all([
            prisma.merchantDocumentRule.findMany({
                where,
                include: getRuleInclude,
                orderBy: [
                    { createdAt: 'desc' },
                ],
                skip: (page - 1) * limit,
                take: limit,
            }),
            prisma.merchantDocumentRule.count({ where }),
        ]);

        return returnFormatter(true, merchantDocumentRuleListSuccessMessage, {
            items: items.map(formatMerchantDocumentRule),
            pagination: {
                page,
                limit,
                total,
                totalPages: Math.ceil(total / limit) || 1,
            },
        });
    } catch (error) {
        console.error('getAllMerchantDocumentRulesHelper error:', error);
        return returnFormatter(false, merchantDocumentRuleInvalidMessage, error);
    }
};

export const getMerchantDocumentRuleDetailsHelper = async (ruleId, merchantId) => {
    try {
        const parsedId = ruleIdSchema.safeParse(ruleId);
        if (!parsedId.success) {
            return returnFormatter(false, merchantDocumentRuleNotFoundMessage, parsedId.error.issues);
        }

        const result = await ensureMerchantDocumentRule(merchantId, ruleId);
        if (!result.status) return result;

        return returnFormatter(true, merchantDocumentRuleDetailSuccessMessage, formatMerchantDocumentRule(result.data));
    } catch (error) {
        console.error('getMerchantDocumentRuleDetailsHelper error:', error);
        return returnFormatter(false, merchantDocumentRuleInvalidMessage, error);
    }
};

export const createMerchantDocumentRuleHelper = async (body, adminUser, merchantId) => {
    try {
        const payloadResult = createRuleSchema.safeParse(normalizeRulePayload(body));
        if (!payloadResult.success) {
            return returnFormatter(false, payloadResult.error.issues?.[0]?.message || merchantDocumentRuleInvalidMessage, payloadResult.error.issues);
        }

        const payload = payloadResult.data;
        const documentKey = payload.documentKey || generateDocumentKey(payload.title) || ('DOC_' + Date.now());

        // Check if a rule item with the same document key already exists for this merchant and target type
        const existingItem = await prisma.merchantDocumentRuleItem.findFirst({
            where: {
                rule: {
                    merchantId,
                    targetType: payload.targetType,
                },
                documentKey: {
                    equals: documentKey,
                    mode: 'insensitive',
                },
            },
        });

        if (existingItem) {
            return returnFormatter(false, 'Document rule with this key already exists.', null);
        }

        const existingRule = await prisma.merchantDocumentRule.findFirst({
            where: {
                merchantId,
                name: {
                    equals: payload.title,
                    mode: 'insensitive',
                },
                targetType: payload.targetType,
            },
        });

        if (existingRule) {
            return returnFormatter(false, merchantDocumentRuleDuplicateNameMessage, null);
        }

        const created = await prisma.$transaction(async (tx) => {
            const rule = await tx.merchantDocumentRule.create({
                data: {
                    merchantId,
                    name: payload.title,
                    targetType: payload.targetType,
                    vehicleCategoryId: payload.vehicleCategoryId || null,
                    isActive: payload.isActive ?? true,
                },
            });

            await tx.merchantDocumentRuleItem.create({
                data: {
                    ruleId: rule.ruleId,
                    documentKey: documentKey,
                    title: payload.title,
                    isRequired: payload.isRequired ?? true,
                    isEditable: payload.isEditable ?? true,
                    documentNumberRequired: payload.documentNumberRequired ?? false,
                    frontImageRequired: payload.frontImageRequired ?? true,
                    backImageRequired: payload.backImageRequired ?? false,
                    expiryRequired: payload.expiryRequired ?? false,
                    sortOrder: payload.sortOrder ?? 0,
                },
            });

            await writeMerchantAuditLog(tx, {
                merchantId,
                action: 'CREATE_DOCUMENT_RULE',
                entityId: rule.ruleId,
                oldValue: null,
                newValue: payload,
                performedBy: adminUser?.uid || adminUser || null,
            });

            return tx.merchantDocumentRule.findUnique({
                where: { ruleId: rule.ruleId },
                include: getRuleInclude,
            });
        });

        return returnFormatter(true, merchantDocumentRuleCreateSuccessMessage, formatMerchantDocumentRule(created));
    } catch (error) {
        console.error('createMerchantDocumentRuleHelper error:', error);
        return returnFormatter(false, merchantDocumentRuleInvalidMessage, error);
    }
};

export const updateMerchantDocumentRuleHelper = async (ruleId, body, adminUser, merchantId) => {
    try {
        const parsedId = ruleIdSchema.safeParse(ruleId);
        if (!parsedId.success) {
            return returnFormatter(false, merchantDocumentRuleNotFoundMessage, parsedId.error.issues);
        }

        const payloadResult = updateRuleSchema.safeParse(normalizeRulePayload(body));
        if (!payloadResult.success) {
            return returnFormatter(false, payloadResult.error.issues?.[0]?.message || merchantDocumentRuleInvalidMessage, payloadResult.error.issues);
        }

        const payload = payloadResult.data;
        const existingResult = await ensureMerchantDocumentRule(merchantId, ruleId);
        if (!existingResult.status) return existingResult;

        // Check if there is anything to update
        const hasUpdates = Object.keys(payload).some(key => payload[key] !== undefined);
        if (!hasUpdates) {
            return returnFormatter(false, merchantDocumentRuleNoUpdateDataMessage, null);
        }

        const title = payload.title ?? existingResult.data.name;
        const targetType = payload.targetType ?? existingResult.data.targetType;

        // Check duplicate name
        if (payload.title !== undefined || payload.targetType !== undefined) {
            const duplicate = await prisma.merchantDocumentRule.findFirst({
                where: {
                    merchantId,
                    targetType,
                    name: {
                        equals: title,
                        mode: 'insensitive',
                    },
                    ruleId: {
                        not: ruleId,
                    },
                },
            });

            if (duplicate) {
                return returnFormatter(false, merchantDocumentRuleDuplicateNameMessage, null);
            }
        }

        // Check duplicate key
        if (payload.documentKey !== undefined || payload.targetType !== undefined) {
            const documentKey = payload.documentKey ?? existingResult.data.items[0]?.documentKey;
            if (documentKey) {
                const duplicateKey = await prisma.merchantDocumentRuleItem.findFirst({
                    where: {
                        rule: {
                            merchantId,
                            targetType,
                            ruleId: {
                                not: ruleId,
                            },
                        },
                        documentKey: {
                            equals: documentKey,
                            mode: 'insensitive',
                        },
                    },
                });

                if (duplicateKey) {
                    return returnFormatter(false, 'Document rule with this key already exists.', null);
                }
            }
        }

        const updated = await prisma.$transaction(async (tx) => {
            const rule = await tx.merchantDocumentRule.update({
                where: { ruleId },
                data: {
                    ...(payload.title !== undefined ? { name: payload.title.trim() } : {}),
                    ...(payload.targetType !== undefined ? { targetType: payload.targetType } : {}),
                    ...(payload.vehicleCategoryId !== undefined ? { vehicleCategoryId: payload.vehicleCategoryId || null } : {}),
                    ...(payload.isActive !== undefined ? { isActive: payload.isActive } : {}),
                },
            });

            const existingItem = existingResult.data.items[0];
            if (existingItem) {
                await tx.merchantDocumentRuleItem.update({
                    where: { ruleItemId: existingItem.ruleItemId },
                    data: {
                        ...(payload.documentKey !== undefined ? { documentKey: payload.documentKey } : {}),
                        ...(payload.title !== undefined ? { title: payload.title } : {}),
                        ...(payload.isRequired !== undefined ? { isRequired: payload.isRequired } : {}),
                        ...(payload.isEditable !== undefined ? { isEditable: payload.isEditable } : {}),
                        ...(payload.documentNumberRequired !== undefined ? { documentNumberRequired: payload.documentNumberRequired } : {}),
                        ...(payload.frontImageRequired !== undefined ? { frontImageRequired: payload.frontImageRequired } : {}),
                        ...(payload.backImageRequired !== undefined ? { backImageRequired: payload.backImageRequired } : {}),
                        ...(payload.expiryRequired !== undefined ? { expiryRequired: payload.expiryRequired } : {}),
                        ...(payload.sortOrder !== undefined ? { sortOrder: payload.sortOrder } : {}),
                    },
                });
            } else {
                await tx.merchantDocumentRuleItem.create({
                    data: {
                        ruleId,
                        documentKey: payload.documentKey || generateDocumentKey(payload.title || rule.name) || ('DOC_' + Date.now()),
                        title: payload.title || rule.name,
                        isRequired: payload.isRequired ?? true,
                        isEditable: payload.isEditable ?? true,
                        documentNumberRequired: payload.documentNumberRequired ?? false,
                        frontImageRequired: payload.frontImageRequired ?? true,
                        backImageRequired: payload.backImageRequired ?? false,
                        expiryRequired: payload.expiryRequired ?? false,
                        sortOrder: payload.sortOrder ?? 0,
                    },
                });
            }

            await writeMerchantAuditLog(tx, {
                merchantId,
                action: 'UPDATE_DOCUMENT_RULE',
                entityId: ruleId,
                oldValue: existingResult.data,
                newValue: payload,
                performedBy: adminUser?.uid || adminUser || null,
            });

            return tx.merchantDocumentRule.findUnique({
                where: { ruleId },
                include: getRuleInclude,
            });
        });

        return returnFormatter(true, merchantDocumentRuleUpdateSuccessMessage, formatMerchantDocumentRule(updated));
    } catch (error) {
        console.error('updateMerchantDocumentRuleHelper error:', error);
        return returnFormatter(false, merchantDocumentRuleInvalidMessage, error);
    }
};

export const updateMerchantDocumentRuleStatusHelper = async (ruleId, isActive, adminUser, merchantId) => {
    try {
        const parsedId = ruleIdSchema.safeParse(ruleId);
        if (!parsedId.success) {
            return returnFormatter(false, merchantDocumentRuleNotFoundMessage, parsedId.error.issues);
        }

        if (typeof isActive !== 'boolean') {
            return returnFormatter(false, merchantDocumentRuleInvalidMessage, null);
        }

        const existingResult = await ensureMerchantDocumentRule(merchantId, ruleId);
        if (!existingResult.status) return existingResult;

        if (existingResult.data.isActive === isActive) {
            return returnFormatter(
                false,
                isActive ? merchantDocumentRuleAlreadyActiveMessage : merchantDocumentRuleAlreadyInactiveMessage,
                null,
            );
        }

        const updated = await prisma.$transaction(async (tx) => {
            const rule = await tx.merchantDocumentRule.update({
                where: { ruleId },
                data: { isActive },
            });

            await writeMerchantAuditLog(tx, {
                merchantId,
                action: 'UPDATE_DOCUMENT_RULE_STATUS',
                entityId: ruleId,
                oldValue: existingResult.data,
                newValue: rule,
                performedBy: adminUser?.uid || adminUser || null,
            });

            return tx.merchantDocumentRule.findUnique({
                where: { ruleId },
                include: getRuleInclude,
            });
        });

        return returnFormatter(true, merchantDocumentRuleStatusUpdateSuccessMessage, formatMerchantDocumentRule(updated));
    } catch (error) {
        console.error('updateMerchantDocumentRuleStatusHelper error:', error);
        return returnFormatter(false, merchantDocumentRuleInvalidMessage, error);
    }
};

export const deleteMerchantDocumentRuleHelper = async (ruleId, adminUser, merchantId) => {
    try {
        const parsedId = ruleIdSchema.safeParse(ruleId);
        if (!parsedId.success) {
            return returnFormatter(false, merchantDocumentRuleNotFoundMessage, parsedId.error.issues);
        }

        const existingResult = await ensureMerchantDocumentRule(merchantId, ruleId);
        if (!existingResult.status) return existingResult;

        const submissionsExist = await hasSubmissions(merchantId, ruleId);
        if (submissionsExist) {
            return returnFormatter(false, merchantDocumentRuleHasSubmissionsMessage, null);
        }

        await prisma.$transaction(async (tx) => {
            await tx.merchantDocumentRuleItem.deleteMany({
                where: { ruleId },
            });

            await tx.merchantDocumentRule.delete({
                where: { ruleId },
            });

            await writeMerchantAuditLog(tx, {
                merchantId,
                action: 'DELETE_DOCUMENT_RULE',
                entityId: ruleId,
                oldValue: existingResult.data,
                newValue: null,
                performedBy: adminUser?.uid || adminUser || null,
            });
        });

        return returnFormatter(true, merchantDocumentRuleDeleteSuccessMessage, existingResult.data);
    } catch (error) {
        console.error('deleteMerchantDocumentRuleHelper error:', error);
        if (error?.code === 'P2003') {
            return returnFormatter(false, merchantDocumentRuleHasSubmissionsMessage, null);
        }
        return returnFormatter(false, merchantDocumentRuleInvalidMessage, error);
    }
};
