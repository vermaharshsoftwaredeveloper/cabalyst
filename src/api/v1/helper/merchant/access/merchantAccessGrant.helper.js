import { MerchantFeatureKey } from '@prisma/client';

import prisma from '../../../config/db.js';
import { returnFormatter } from '../../../formatters/common.formatter.js';
import { MERCHANT_ROLES } from '../../../constants/merchant.constant.js';
import {
    merchantAccessGrantCreatedSuccessMessage,
    merchantAccessGrantDetailSuccessMessage,
    merchantAccessGrantDuplicateMessage,
    merchantAccessGrantEmptyOperationsMessage,
    merchantAccessGrantInvalidFeatureMessage,
    merchantAccessGrantListSuccessMessage,
    merchantAccessGrantMerchantRequiredMessage,
    merchantAccessGrantNotAllowedMessage,
    merchantAccessGrantNotFoundMessage,
    merchantAccessGrantOwnerOnlyMessage,
    merchantAccessGrantRevokedSuccessMessage,
    merchantAccessGrantUpdatedSuccessMessage,
    merchantAccessGrantUserRequiredMessage,
    merchantAccessAuditLogDetailSuccessMessage,
    merchantAccessAuditLogListSuccessMessage,
    merchantAccessAuditLogNotFoundMessage,
} from '../../../constants/merchantPortalMessage.constant.js';
import { loadMerchantAccessSnapshot } from './merchantAccess.helper.js';

const MERCHANT_ROLE_SET = new Set(MERCHANT_ROLES);
const MERCHANT_FEATURE_KEY_SET = new Set(Object.values(MerchantFeatureKey));

const normalizeStringList = (values = []) =>
    [...new Set((Array.isArray(values) ? values : []).map((value) => String(value || '').trim()).filter(Boolean))];

const normalizeFeatureKey = (featureKey = '') => String(featureKey || '').trim().toUpperCase();

const normalizeOperations = (operations = []) => normalizeStringList(operations);

const isMerchantOwner = (user) => String(user?.userRole || '').toUpperCase() === 'MERCHANT_OWNER';

const formatUserPreview = (user = null) => {
    if (!user) {
        return null;
    }

    return {
        uid: user.uid,
        displayId: user.displayId || null,
        fullName: user.fullName || null,
        email: user.email || null,
        phoneNo: user.phoneNo || null,
        userRole: user.userRole || null,
    };
};

const formatGrantItem = (grant = null, user = null, grantedByUser = null) => {
    if (!grant) {
        return null;
    }

    return {
        id: grant.id,
        merchantId: grant.merchantId,
        userId: grant.userId,
        featureKey: grant.featureKey,
        operations: normalizeOperations(grant.operations),
        isActive: Boolean(grant.isActive),
        grantedBy: grant.grantedBy || null,
        createdAt: grant.createdAt || null,
        updatedAt: grant.updatedAt || null,
        user: formatUserPreview(user),
        grantedByUser: formatUserPreview(grantedByUser),
    };
};

const formatAuditItem = (log = null, targetUser = null, performedByUser = null) => {
    if (!log) {
        return null;
    }

    return {
        id: log.id,
        merchantId: log.merchantId,
        targetUserId: log.targetUserId || null,
        featureKey: log.featureKey || null,
        action: log.action,
        oldValue: log.oldValue ?? null,
        newValue: log.newValue ?? null,
        performedBy: log.performedBy || null,
        createdAt: log.createdAt || null,
        targetUser: formatUserPreview(targetUser),
        performedByUser: formatUserPreview(performedByUser),
    };
};

const getListPagination = (query = {}) => {
    const page = Math.max(Number(query.page) || 1, 1);
    const limit = Math.min(Math.max(Number(query.limit) || 20, 1), 100);

    return {
        page,
        limit,
        skip: (page - 1) * limit,
        take: limit,
    };
};

const validateGrantContext = async (merchantId, actorUser) => {
    if (!merchantId) {
        return returnFormatter(false, merchantAccessGrantMerchantRequiredMessage, null);
    }

    if (!actorUser?.uid) {
        return returnFormatter(false, merchantAccessGrantNotAllowedMessage, null);
    }

    if (!isMerchantOwner(actorUser)) {
        return returnFormatter(false, merchantAccessGrantOwnerOnlyMessage, null);
    }

    const snapshot = await loadMerchantAccessSnapshot(merchantId, actorUser.uid, actorUser.userRole);

    if (!snapshot?.merchant) {
        return returnFormatter(false, merchantAccessGrantMerchantRequiredMessage, null);
    }

    return returnFormatter(true, null, snapshot);
};

const validateFeatureAccess = (snapshot, featureKey, operations) => {
    const normalizedFeatureKey = normalizeFeatureKey(featureKey);

    if (!normalizedFeatureKey || !MERCHANT_FEATURE_KEY_SET.has(normalizedFeatureKey)) {
        return returnFormatter(false, merchantAccessGrantInvalidFeatureMessage, null);
    }

    const featureAccess = snapshot?.features?.[normalizedFeatureKey];

    if (!featureAccess?.enabled) {
        return returnFormatter(false, merchantAccessGrantNotAllowedMessage, null);
    }

    const normalizedOperations = normalizeOperations(operations);

    if (!normalizedOperations.length) {
        return returnFormatter(false, merchantAccessGrantEmptyOperationsMessage, null);
    }

    const allowedOperations = new Set(normalizeOperations(featureAccess.operations));
    const invalidOperations = normalizedOperations.filter((operation) => !allowedOperations.has(operation));

    if (invalidOperations.length) {
        return returnFormatter(false, merchantAccessGrantNotAllowedMessage, invalidOperations);
    }

    return returnFormatter(true, null, {
        featureKey: normalizedFeatureKey,
        operations: normalizedOperations,
    });
};

const validateTargetUser = async (merchantId, userId) => {
    if (!userId) {
        return returnFormatter(false, merchantAccessGrantUserRequiredMessage, null);
    }

    const user = await prisma.user.findFirst({
        where: {
            uid: userId,
            merchantId,
            isDeleted: false,
        },
        select: {
            uid: true,
            displayId: true,
            fullName: true,
            email: true,
            phoneNo: true,
            userRole: true,
            merchantId: true,
        },
    });

    if (!user || !MERCHANT_ROLE_SET.has(String(user.userRole || '').toUpperCase()) || isMerchantOwner(user)) {
        return returnFormatter(false, merchantAccessGrantUserRequiredMessage, null);
    }

    return returnFormatter(true, null, user);
};

const loadGrantById = async (grantId, merchantId) => {
    if (!grantId || !merchantId) {
        return null;
    }

    return prisma.merchantAccessGrant.findFirst({
        where: {
            id: grantId,
            merchantId,
        },
        include: {
            user: {
                select: {
                    uid: true,
                    displayId: true,
                    fullName: true,
                    email: true,
                    phoneNo: true,
                    userRole: true,
                },
            },
            grantedByUser: {
                select: {
                    uid: true,
                    displayId: true,
                    fullName: true,
                    email: true,
                    phoneNo: true,
                    userRole: true,
                },
            },
        },
    });
};

const writeAccessAuditLog = async (tx, { merchantId, targetUserId = null, featureKey = null, action, oldValue = null, newValue = null, performedBy = null }) => {
    await tx.merchantAccessAuditLog.create({
        data: {
            merchantId,
            targetUserId,
            featureKey,
            action,
            oldValue,
            newValue,
            performedBy,
        },
    });
};

export const listMerchantAccessGrantsHelper = async (query = {}, merchantId = null) => {
    try {
        if (!merchantId) {
            return returnFormatter(false, merchantAccessGrantMerchantRequiredMessage, null);
        }

        const { page, limit, skip, take } = getListPagination(query);
        const search = String(query.search || '').trim();
        const featureKey = normalizeFeatureKey(query.featureKey || '');
        const isActive = query.isActive === undefined || query.isActive === null || query.isActive === ''
            ? null
            : String(query.isActive).toLowerCase() === 'true';

        const where = {
            merchantId,
            ...(featureKey ? { featureKey } : {}),
            ...(isActive === null ? {} : { isActive }),
            ...(query.userId ? { userId: String(query.userId).trim() } : {}),
            ...(search
                ? {
                    user: {
                        is: {
                            OR: [
                                { fullName: { contains: search, mode: 'insensitive' } },
                                { email: { contains: search, mode: 'insensitive' } },
                                { phoneNo: { contains: search, mode: 'insensitive' } },
                                { displayId: { contains: search, mode: 'insensitive' } },
                            ],
                        },
                    },
                }
                : {}),
        };

        if (query.fromDate || query.toDate) {
            const dateFilter = {};
            if (query.fromDate) {
                dateFilter.gte = new Date(query.fromDate);
            }
            if (query.toDate) {
                const toDateVal = new Date(query.toDate);
                if (String(query.toDate).length <= 10) {
                    toDateVal.setHours(23, 59, 59, 999);
                }
                dateFilter.lte = toDateVal;
            }
            where.createdAt = dateFilter;
        }

        const [rows, totalRows] = await Promise.all([
            prisma.merchantAccessGrant.findMany({
                where,
                include: {
                    user: {
                        select: {
                            uid: true,
                            displayId: true,
                            fullName: true,
                            email: true,
                            phoneNo: true,
                            userRole: true,
                        },
                    },
                    grantedByUser: {
                        select: {
                            uid: true,
                            displayId: true,
                            fullName: true,
                            email: true,
                            phoneNo: true,
                            userRole: true,
                        },
                    },
                },
                orderBy: [{ updatedAt: 'desc' }],
                skip,
                take,
            }),
            prisma.merchantAccessGrant.count({ where }),
        ]);

        return returnFormatter(true, merchantAccessGrantListSuccessMessage, {
            items: rows.map((grant) => formatGrantItem(grant, grant.user, grant.grantedByUser)),
            pagination: {
                totalRows,
                page,
                limit,
                totalPages: Math.ceil(totalRows / limit) || 1,
            },
        });
    } catch (error) {
        console.error('listMerchantAccessGrantsHelper error:', error);
        return returnFormatter(false, merchantAccessGrantListSuccessMessage, error);
    }
};

export const getMerchantAccessGrantByIdHelper = async (grantId, merchantId = null) => {
    try {
        const grant = await loadGrantById(grantId, merchantId);

        if (!grant) {
            return returnFormatter(false, merchantAccessGrantNotFoundMessage, null);
        }

        return returnFormatter(true, merchantAccessGrantDetailSuccessMessage, {
            item: formatGrantItem(grant, grant.user, grant.grantedByUser),
        });
    } catch (error) {
        console.error('getMerchantAccessGrantByIdHelper error:', error);
        return returnFormatter(false, merchantAccessGrantNotFoundMessage, error);
    }
};

export const createMerchantAccessGrantHelper = async (body = {}, actorUser = null, merchantId = null) => {
    try {
        const contextValidation = await validateGrantContext(merchantId, actorUser);
        if (!contextValidation.status) {
            return contextValidation;
        }

        const snapshot = contextValidation.data;
        const targetUserValidation = await validateTargetUser(merchantId, body.userId);
        if (!targetUserValidation.status) {
            return targetUserValidation;
        }

        const targetUser = targetUserValidation.data;
        const featureValidation = validateFeatureAccess(snapshot, body.featureKey, body.operations);
        if (!featureValidation.status) {
            return featureValidation;
        }

        const { featureKey, operations } = featureValidation.data;

        const existingGrant = await prisma.merchantAccessGrant.findUnique({
            where: {
                merchantId_userId_featureKey: {
                    merchantId,
                    userId: targetUser.uid,
                    featureKey,
                },
            },
        });

        if (existingGrant?.isActive) {
            return returnFormatter(false, merchantAccessGrantDuplicateMessage, null);
        }

        const result = await prisma.$transaction(async (tx) => {
            const grant = existingGrant
                ? await tx.merchantAccessGrant.update({
                    where: {
                        id: existingGrant.id,
                    },
                    data: {
                        operations,
                        isActive: true,
                        grantedBy: actorUser.uid,
                    },
                    include: {
                        user: {
                            select: {
                                uid: true,
                                displayId: true,
                                fullName: true,
                                email: true,
                                phoneNo: true,
                                userRole: true,
                            },
                        },
                        grantedByUser: {
                            select: {
                                uid: true,
                                displayId: true,
                                fullName: true,
                                email: true,
                                phoneNo: true,
                                userRole: true,
                            },
                        },
                    },
                })
                : await tx.merchantAccessGrant.create({
                    data: {
                        merchantId,
                        userId: targetUser.uid,
                        featureKey,
                        operations,
                        isActive: true,
                        grantedBy: actorUser.uid,
                    },
                    include: {
                        user: {
                            select: {
                                uid: true,
                                displayId: true,
                                fullName: true,
                                email: true,
                                phoneNo: true,
                                userRole: true,
                            },
                        },
                        grantedByUser: {
                            select: {
                                uid: true,
                                displayId: true,
                                fullName: true,
                                email: true,
                                phoneNo: true,
                                userRole: true,
                            },
                        },
                    },
                });

            await writeAccessAuditLog(tx, {
                merchantId,
                targetUserId: targetUser.uid,
                featureKey,
                action: existingGrant ? 'ACCESS_GRANT_REACTIVATED' : 'ACCESS_GRANT_CREATED',
                oldValue: existingGrant || null,
                newValue: grant,
                performedBy: actorUser.uid,
            });

            return grant;
        });

        return returnFormatter(true, merchantAccessGrantCreatedSuccessMessage, {
            item: formatGrantItem(result, result.user, result.grantedByUser),
        });
    } catch (error) {
        console.error('createMerchantAccessGrantHelper error:', error);
        return returnFormatter(false, merchantAccessGrantCreatedSuccessMessage, error);
    }
};

export const updateMerchantAccessGrantHelper = async (grantId, body = {}, actorUser = null, merchantId = null) => {
    try {
        const contextValidation = await validateGrantContext(merchantId, actorUser);
        if (!contextValidation.status) {
            return contextValidation;
        }

        const snapshot = contextValidation.data;
        const existingGrant = await loadGrantById(grantId, merchantId);

        if (!existingGrant) {
            return returnFormatter(false, merchantAccessGrantNotFoundMessage, null);
        }

        const targetUserValidation = await validateTargetUser(merchantId, body.userId || existingGrant.userId);
        if (!targetUserValidation.status) {
            return targetUserValidation;
        }

        const targetUser = targetUserValidation.data;
        const requestedFeatureKey = body.featureKey || existingGrant.featureKey;
        const requestedOperations = body.operations ?? existingGrant.operations;
        const featureValidation = validateFeatureAccess(snapshot, requestedFeatureKey, requestedOperations);
        if (!featureValidation.status) {
            return featureValidation;
        }

        const { featureKey, operations } = featureValidation.data;

        const duplicateGrant = await prisma.merchantAccessGrant.findFirst({
            where: {
                merchantId,
                userId: targetUser.uid,
                featureKey,
                NOT: {
                    id: grantId,
                },
            },
        });

        if (duplicateGrant?.isActive) {
            return returnFormatter(false, merchantAccessGrantDuplicateMessage, null);
        }

        const result = await prisma.$transaction(async (tx) => {
            const grant = await tx.merchantAccessGrant.update({
                where: {
                    id: grantId,
                },
                data: {
                    userId: targetUser.uid,
                    featureKey,
                    operations,
                    ...(typeof body.isActive === 'boolean' ? { isActive: body.isActive } : {}),
                    grantedBy: actorUser.uid,
                },
                include: {
                    user: {
                        select: {
                            uid: true,
                            displayId: true,
                            fullName: true,
                            email: true,
                            phoneNo: true,
                            userRole: true,
                        },
                    },
                    grantedByUser: {
                        select: {
                            uid: true,
                            displayId: true,
                            fullName: true,
                            email: true,
                            phoneNo: true,
                            userRole: true,
                        },
                    },
                },
            });

            await writeAccessAuditLog(tx, {
                merchantId,
                targetUserId: targetUser.uid,
                featureKey,
                action: 'ACCESS_GRANT_UPDATED',
                oldValue: existingGrant,
                newValue: grant,
                performedBy: actorUser.uid,
            });

            return grant;
        });

        return returnFormatter(true, merchantAccessGrantUpdatedSuccessMessage, {
            item: formatGrantItem(result, result.user, result.grantedByUser),
        });
    } catch (error) {
        console.error('updateMerchantAccessGrantHelper error:', error);
        return returnFormatter(false, merchantAccessGrantUpdatedSuccessMessage, error);
    }
};

export const revokeMerchantAccessGrantHelper = async (grantId, actorUser = null, merchantId = null) => {
    try {
        const contextValidation = await validateGrantContext(merchantId, actorUser);
        if (!contextValidation.status) {
            return contextValidation;
        }

        const existingGrant = await loadGrantById(grantId, merchantId);

        if (!existingGrant) {
            return returnFormatter(false, merchantAccessGrantNotFoundMessage, null);
        }

        if (!existingGrant.isActive) {
            return returnFormatter(false, merchantAccessGrantNotFoundMessage, null);
        }

        const result = await prisma.$transaction(async (tx) => {
            const grant = await tx.merchantAccessGrant.update({
                where: {
                    id: grantId,
                },
                data: {
                    isActive: false,
                    grantedBy: actorUser.uid,
                },
                include: {
                    user: {
                        select: {
                            uid: true,
                            displayId: true,
                            fullName: true,
                            email: true,
                            phoneNo: true,
                            userRole: true,
                        },
                    },
                    grantedByUser: {
                        select: {
                            uid: true,
                            displayId: true,
                            fullName: true,
                            email: true,
                            phoneNo: true,
                            userRole: true,
                        },
                    },
                },
            });

            await writeAccessAuditLog(tx, {
                merchantId,
                targetUserId: grant.userId,
                featureKey: grant.featureKey,
                action: 'ACCESS_GRANT_REVOKED',
                oldValue: existingGrant,
                newValue: grant,
                performedBy: actorUser.uid,
            });

            return grant;
        });

        return returnFormatter(true, merchantAccessGrantRevokedSuccessMessage, {
            item: formatGrantItem(result, result.user, result.grantedByUser),
        });
    } catch (error) {
        console.error('revokeMerchantAccessGrantHelper error:', error);
        return returnFormatter(false, merchantAccessGrantRevokedSuccessMessage, error);
    }
};

export const listMerchantAccessAuditLogsHelper = async (query = {}, merchantId = null) => {
    try {
        if (!merchantId) {
            return returnFormatter(false, merchantAccessGrantMerchantRequiredMessage, null);
        }

        const { page, limit, skip, take } = getListPagination(query);
        const search = String(query.search || '').trim();
        const featureKey = normalizeFeatureKey(query.featureKey || '');
        const action = String(query.action || '').trim();
        const targetUserId = String(query.targetUserId || '').trim();

        const where = {
            merchantId,
            ...(featureKey ? { featureKey } : {}),
            ...(action ? { action } : {}),
            ...(targetUserId ? { targetUserId } : {}),
            ...(search
                ? {
                    OR: [
                        {
                            targetUser: {
                                is: {
                                    OR: [
                                        { fullName: { contains: search, mode: 'insensitive' } },
                                        { email: { contains: search, mode: 'insensitive' } },
                                        { phoneNo: { contains: search, mode: 'insensitive' } },
                                        { displayId: { contains: search, mode: 'insensitive' } },
                                    ],
                                },
                            },
                        },
                        {
                            performedByUser: {
                                is: {
                                    OR: [
                                        { fullName: { contains: search, mode: 'insensitive' } },
                                        { email: { contains: search, mode: 'insensitive' } },
                                        { phoneNo: { contains: search, mode: 'insensitive' } },
                                        { displayId: { contains: search, mode: 'insensitive' } },
                                    ],
                                },
                            },
                        },
                    ],
                }
                : {}),
        };

        if (query.fromDate || query.toDate) {
            const dateFilter = {};
            if (query.fromDate) {
                dateFilter.gte = new Date(query.fromDate);
            }
            if (query.toDate) {
                const toDateVal = new Date(query.toDate);
                if (String(query.toDate).length <= 10) {
                    toDateVal.setHours(23, 59, 59, 999);
                }
                dateFilter.lte = toDateVal;
            }
            where.createdAt = dateFilter;
        }

        const [rows, totalRows] = await Promise.all([
            prisma.merchantAccessAuditLog.findMany({
                where,
                include: {
                    targetUser: {
                        select: {
                            uid: true,
                            displayId: true,
                            fullName: true,
                            email: true,
                            phoneNo: true,
                            userRole: true,
                        },
                    },
                    performedByUser: {
                        select: {
                            uid: true,
                            displayId: true,
                            fullName: true,
                            email: true,
                            phoneNo: true,
                            userRole: true,
                        },
                    },
                },
                orderBy: [{ createdAt: 'desc' }],
                skip,
                take,
            }),
            prisma.merchantAccessAuditLog.count({ where }),
        ]);

        return returnFormatter(true, merchantAccessAuditLogListSuccessMessage, {
            items: rows.map((log) => formatAuditItem(log, log.targetUser, log.performedByUser)),
            pagination: {
                totalRows,
                page,
                limit,
                totalPages: Math.ceil(totalRows / limit) || 1,
            },
        });
    } catch (error) {
        console.error('listMerchantAccessAuditLogsHelper error:', error);
        return returnFormatter(false, merchantAccessAuditLogListSuccessMessage, error);
    }
};

export const getMerchantAccessAuditLogByIdHelper = async (logId, merchantId = null) => {
    try {
        if (!merchantId) {
            return returnFormatter(false, merchantAccessGrantMerchantRequiredMessage, null);
        }

        const log = await prisma.merchantAccessAuditLog.findFirst({
            where: {
                id: logId,
                merchantId,
            },
            include: {
                targetUser: {
                    select: {
                        uid: true,
                        displayId: true,
                        fullName: true,
                        email: true,
                        phoneNo: true,
                        userRole: true,
                    },
                },
                performedByUser: {
                    select: {
                        uid: true,
                        displayId: true,
                        fullName: true,
                        email: true,
                        phoneNo: true,
                        userRole: true,
                    },
                },
            },
        });

        if (!log) {
            return returnFormatter(false, merchantAccessAuditLogNotFoundMessage, null);
        }

        return returnFormatter(true, merchantAccessAuditLogDetailSuccessMessage, {
            item: formatAuditItem(log, log.targetUser, log.performedByUser),
        });
    } catch (error) {
        console.error('getMerchantAccessAuditLogByIdHelper error:', error);
        return returnFormatter(false, merchantAccessAuditLogNotFoundMessage, error);
    }
};
