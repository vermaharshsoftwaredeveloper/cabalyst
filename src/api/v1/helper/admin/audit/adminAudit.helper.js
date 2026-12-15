import prisma from '../../../config/db.js';

const safeAuditValue = (value) => {
    if (value === undefined) return undefined;

    try {
        return JSON.parse(JSON.stringify(value));
    } catch (error) {
        return { value: String(value) };
    }
};

export const writeAdminAuditLog = async (client = prisma, payload = {}) => {
    const adminId =
        typeof payload?.adminUser === 'string'
            ? payload.adminUser
            : payload?.adminUser?.uid;
    const entityId = payload.entityId === undefined || payload.entityId === null
        ? undefined
        : String(payload.entityId);

    if (!adminId || !client?.adminAuditLog?.create) {
        return false;
    }

    try {
        await client.adminAuditLog.create({
            data: {
                adminId,
                module: String(payload.module || '').trim().toUpperCase(),
                action: String(payload.action || '').trim().toUpperCase(),
                entityId,
                status: payload.status ? String(payload.status).trim().toUpperCase() : "SUCCESS",
                description: payload.description ? String(payload.description).trim() : null,
                ipAddress: payload.ipAddress ? String(payload.ipAddress).trim() : null,
                oldValue: safeAuditValue(payload.oldValue),
                newValue: safeAuditValue(payload.newValue),
            },
        });

        return true;
    } catch (error) {
        console.error('Admin audit log write failed:', error);
        return false;
    }
};

export const buildAdminAuditLogFilters = (query = {}) => {
    const filters = {};

    if (query.module) {
        filters.module = String(query.module).trim().toUpperCase();
    }

    if (query.action) {
        filters.action = String(query.action).trim().toUpperCase();
    }

    if (query.adminId) {
        filters.adminId = String(query.adminId).trim();
    }

    if (query.entityId) {
        filters.entityId = String(query.entityId).trim();
    }

    if (query.ipAddress) {
        filters.ipAddress = String(query.ipAddress).trim();
    }

    if (query.fromDate || query.toDate) {
        filters.createdAt = {};

        if (query.fromDate) {
            const fromDate = new Date(query.fromDate);
            if (!Number.isNaN(fromDate.getTime())) {
                fromDate.setHours(0, 0, 0, 0);
                filters.createdAt.gte = fromDate;
            }
        }

        if (query.toDate) {
            const toDate = new Date(query.toDate);
            if (!Number.isNaN(toDate.getTime())) {
                toDate.setHours(23, 59, 59, 999);
                filters.createdAt.lte = toDate;
            }
        }
    }

    if (query.status && query.status !== "ALL") {
        filters.status = String(query.status).trim().toUpperCase();
    }

    if (query.search) {
        const searchStr = String(query.search).trim();
        filters.OR = [
            { action: { contains: searchStr, mode: 'insensitive' } },
            { description: { contains: searchStr, mode: 'insensitive' } },
            { module: { contains: searchStr, mode: 'insensitive' } },
            { entityId: { contains: searchStr, mode: 'insensitive' } },
            // Note: to search by admin name/email, the controller will inject the matching adminIds into the filter before executing.
        ];
    }

    return filters;
};

export const buildAdminAuditActorMap = (users = []) =>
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
