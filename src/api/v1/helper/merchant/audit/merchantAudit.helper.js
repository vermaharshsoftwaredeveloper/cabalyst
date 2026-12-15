import prisma from '../../../config/db.js';
import { returnFormatter } from '../../../formatters/common.formatter.js';
import {
    merchantAuditLogDetailSuccessMessage,
    merchantAuditLogListSuccessMessage,
    merchantAuditLogNotFoundMessage,
} from '../../../constants/merchantPortalMessage.constant.js';

const safeAuditValue = (value) => {
    if (value === undefined) return undefined;

    try {
        return JSON.parse(JSON.stringify(value));
    } catch (error) {
        return { value: String(value) };
    }
};

const parsePagination = (query = {}) => {
    const page = Math.max(Number.parseInt(query.page, 10) || 1, 1);
    const limit = Math.min(Math.max(Number.parseInt(query.limit, 10) || 20, 1), 100);

    return { page, limit, skip: (page - 1) * limit };
};

const buildMerchantAuditLogResponse = (log, actor = null) => ({
    id: log.id,
    merchantId: log.merchantId,
    actor,
    action: log.action,
    entityId: log.entityId,
    oldValue: log.oldValue ?? null,
    newValue: log.newValue ?? null,
    performedBy: log.performedBy,
    createdAt: log.createdAt,
});

export const buildMerchantAuditLogFilters = (query = {}) => {
    const filters = {};

    if (query.action) {
        filters.action = String(query.action).trim().toUpperCase();
    }

    if (query.entityId) {
        filters.entityId = String(query.entityId).trim();
    }

    if (query.performedBy) {
        filters.performedBy = String(query.performedBy).trim();
    }

    if (query.fromDate || query.toDate) {
        filters.createdAt = {};

        if (query.fromDate) {
            const fromDate = new Date(query.fromDate);
            if (!Number.isNaN(fromDate.getTime())) {
                filters.createdAt.gte = fromDate;
            }
        }

        if (query.toDate) {
            const toDate = new Date(query.toDate);
            if (!Number.isNaN(toDate.getTime())) {
                filters.createdAt.lte = toDate;
            }
        }
    }

    return filters;
};

export const buildMerchantAuditActorMap = (users = []) =>
    Object.fromEntries(
        users.map((user) => [
            user.uid,
            {
                uid: user.uid,
                displayId: user.displayId,
                fullName: user.fullName,
                email: user.email,
                phoneNo: user.phoneNo,
                userRole: user.userRole,
                isSuperAdmin: user.isSuperAdmin,
            },
        ]),
    );

export const writeMerchantAuditLog = async (client = prisma, payload = {}) => {
    const merchantId = payload?.merchantId ? String(payload.merchantId).trim() : '';

    if (!merchantId || !client?.merchantAuditLog?.create) {
        return false;
    }

    try {
        await client.merchantAuditLog.create({
            data: {
                merchantId,
                action: String(payload.action || '').trim().toUpperCase(),
                entityId: payload.entityId === undefined || payload.entityId === null ? null : String(payload.entityId),
                oldValue: safeAuditValue(payload.oldValue) ?? null,
                newValue: safeAuditValue(payload.newValue) ?? null,
                performedBy: payload.performedBy ? String(payload.performedBy) : null,
            },
        });

        return true;
    } catch (error) {
        console.error('Merchant audit log write failed:', error);
        return false;
    }
};

export const listMerchantAuditLogsHelper = async (query = {}, merchantId = null) => {
    if (!merchantId) {
        return returnFormatter(false, 'Invalid merchant token.', null);
    }

    const { page, limit, skip } = parsePagination(query);

    const superAdminUsers = await prisma.user.findMany({
        where: { isSuperAdmin: true },
        select: { uid: true }
    });
    const superAdminUids = superAdminUsers.map(u => u.uid);

    const where = {
        merchantId,
        OR: [
            { performedBy: { notIn: superAdminUids } },
            { performedBy: null }
        ],
        ...buildMerchantAuditLogFilters(query),
    };

    if (query.search) {
        const searchVal = String(query.search).trim();
        if (searchVal) {
            const matchingUsers = await prisma.user.findMany({
                where: {
                    merchantId,
                    OR: [
                        { fullName: { contains: searchVal, mode: "insensitive" } },
                        { email: { contains: searchVal, mode: "insensitive" } },
                        { phoneNo: { contains: searchVal, mode: "insensitive" } },
                        { displayId: { contains: searchVal, mode: "insensitive" } },
                    ]
                },
                select: { uid: true }
            });
            const matchingUids = matchingUsers.map(u => u.uid);

            where.OR = [
                { id: { contains: searchVal, mode: "insensitive" } },
                { action: { contains: searchVal, mode: "insensitive" } },
                { entityId: { contains: searchVal, mode: "insensitive" } },
                ...(matchingUids.length ? [{ performedBy: { in: matchingUids } }] : [])
            ];
        }
    }

    const [totalRows, logs] = await Promise.all([
        prisma.merchantAuditLog.count({ where }),
        prisma.merchantAuditLog.findMany({
            where,
            orderBy: { createdAt: 'desc' },
            skip,
            take: limit,
        }),
    ]);

    const actorIds = [...new Set(logs.map((log) => log.performedBy).filter(Boolean))];
    const actors = actorIds.length
        ? await prisma.user.findMany({
            where: { uid: { in: actorIds } },
            select: {
                uid: true,
                displayId: true,
                fullName: true,
                email: true,
                phoneNo: true,
                userRole: true,
                isSuperAdmin: true,
            },
        })
        : [];

    const actorMap = buildMerchantAuditActorMap(actors);

    return returnFormatter(true, merchantAuditLogListSuccessMessage, {
        items: logs.map((log) => buildMerchantAuditLogResponse(log, actorMap[log.performedBy] || null)),
        pagination: {
            totalRows,
            page,
            limit,
            totalPages: Math.max(Math.ceil(totalRows / limit), 1),
        },
    });
};

export const getMerchantAuditLogByIdHelper = async (id, merchantId = null) => {
    if (!merchantId) {
        return returnFormatter(false, 'Invalid merchant token.', null);
    }

    const log = await prisma.merchantAuditLog.findFirst({
        where: {
            id,
            merchantId,
        },
    });

    if (!log) {
        return returnFormatter(false, merchantAuditLogNotFoundMessage, null);
    }

    const actor = log.performedBy
        ? await prisma.user.findUnique({
            where: { uid: log.performedBy },
            select: {
                uid: true,
                displayId: true,
                fullName: true,
                email: true,
                phoneNo: true,
                userRole: true,
                isSuperAdmin: true,
            },
        })
        : null;

    return returnFormatter(true, merchantAuditLogDetailSuccessMessage, {
        item: buildMerchantAuditLogResponse(log, actor),
    });
};

export default writeMerchantAuditLog;
