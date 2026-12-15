import { z } from 'zod';
import prisma from '../../../config/db.js';
import { returnFormatter } from '../../../formatters/common.formatter.js';
import { normalizeRBACRole } from '../../../constants/rbac.constant.js';
import {
    platformSettingAccessDeniedMessage,
    platformSettingAccessListMessage,
    platformSettingAccessNotFoundMessage,
    platformSettingAccessTargetInvalidMessage,
    platformSettingAccessUpdatedMessage,
    platformSettingAccessRevokedMessage,
    platformSettingAccessValidationFailedMessage,
} from '../../../constants/adminMessage.constant.js';
import {
    normalizePlatformSettingGroup,
    normalizePlatformSettingKey,
    getPlatformSettingCatalogItem,
    isPlatformSettingGroup,
} from '../../../constants/platformSetting.constant.js';
import { writeAdminAuditLog } from '../audit/adminAudit.helper.js';

const accessSchema = z.object({
    adminId: z.string().trim().min(1, 'Admin id is required'),
    allowedGroups: z.array(z.string().trim()).optional(),
    allowedKeys: z.array(z.string().trim()).optional(),
    canRead: z.union([z.boolean(), z.string()]).optional(),
    canUpdate: z.union([z.boolean(), z.string()]).optional(),
    canDelete: z.union([z.boolean(), z.string()]).optional(),
});

const revokeSchema = z.object({
    adminId: z.string().trim().min(1, 'Admin id is required'),
});

const normalizeBoolean = (value, fallback = false) => {
    if (typeof value === 'boolean') return value;
    if (value === 'true') return true;
    if (value === 'false') return false;
    return fallback;
};

const normalizeUniqueStrings = (values = [], normalizer = (value) => String(value || '').trim()) =>
    [...new Set(values.map((value) => normalizer(value)).filter(Boolean))];

const normalizeAllowedGroups = (values = []) =>
    normalizeUniqueStrings(values, (value) => normalizePlatformSettingGroup(value));

const normalizeAllowedKeys = (values = []) =>
    normalizeUniqueStrings(values, (value) => normalizePlatformSettingKey(value));

const isSuperAdminUser = (user) =>
    Boolean(user?.isSuperAdmin) || normalizeRBACRole(user?.userRole) === 'SUPER_ADMIN';

const isEligibleAdminTarget = (user) => {
    const role = normalizeRBACRole(user?.userRole);

    return Boolean(user) && ['ADMIN', 'STAFF'].includes(role) && Boolean(user?.employeeProfile?.status === 'ACTIVE');
};

const formatAccessRow = (row, admin = null, grantedBy = null) => ({
    platformSettingAccessId: row.platformSettingAccessId,
    adminId: row.adminId,
    admin: admin
        ? {
              uid: admin.uid,
              fullName: admin.fullName,
              displayId: admin.displayId || null,
              email: admin.email || null,
              phoneNo: admin.phoneNo || null,
              userRole: admin.userRole || null,
              isSuperAdmin: Boolean(admin.isSuperAdmin),
          }
        : null,
    allowedGroups: [...(row.allowedGroups || [])],
    allowedKeys: [...(row.allowedKeys || [])],
    canRead: Boolean(row.canRead),
    canUpdate: Boolean(row.canUpdate),
    canDelete: Boolean(row.canDelete),
    grantedBy: row.grantedBy || null,
    grantedByUser: grantedBy
        ? {
              uid: grantedBy.uid,
              fullName: grantedBy.fullName,
              displayId: grantedBy.displayId || null,
              email: grantedBy.email || null,
              phoneNo: grantedBy.phoneNo || null,
              userRole: grantedBy.userRole || null,
          }
        : null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
});

const sanitizeAccessPayload = (payload = {}) => {
    const parsed = accessSchema.safeParse(payload);

    if (!parsed.success) {
        return returnFormatter(false, platformSettingAccessValidationFailedMessage, parsed.error.issues);
    }

    const allowedGroups = normalizeAllowedGroups(parsed.data.allowedGroups || []);
    const allowedKeys = normalizeAllowedKeys(parsed.data.allowedKeys || []);

    if (!allowedGroups.length && !allowedKeys.length) {
        return returnFormatter(false, platformSettingAccessValidationFailedMessage, [
            { message: 'At least one allowed group or key is required' },
        ]);
    }

    const invalidGroups = allowedGroups.filter((group) => !isPlatformSettingGroup(group));
    const invalidKeys = allowedKeys.filter((key) => !getPlatformSettingCatalogItem(key));

    if (invalidGroups.length || invalidKeys.length) {
        return returnFormatter(false, platformSettingAccessValidationFailedMessage, [
            ...(invalidGroups.length ? [{ message: 'One or more allowed groups are invalid' }] : []),
            ...(invalidKeys.length ? [{ message: 'One or more allowed keys are invalid' }] : []),
        ]);
    }

    return returnFormatter(true, '', {
        adminId: parsed.data.adminId,
        allowedGroups,
        allowedKeys,
        canRead: normalizeBoolean(parsed.data.canRead, true),
        canUpdate: normalizeBoolean(parsed.data.canUpdate, false),
        canDelete: normalizeBoolean(parsed.data.canDelete, false),
    });
};

const sanitizeRevokePayload = (payload = {}) => {
    const parsed = revokeSchema.safeParse(payload);

    if (!parsed.success) {
        return returnFormatter(false, platformSettingAccessValidationFailedMessage, parsed.error.issues);
    }

    return returnFormatter(true, '', {
        adminId: parsed.data.adminId,
    });
};

export const getAdminPlatformSettingAccess = async (adminId, tx = prisma) => {
    if (!adminId) return null;

    return tx.adminPlatformSettingAccess.findUnique({
        where: { adminId },
    });
};

export const resolvePlatformSettingAccessContext = async (user, tx = prisma) => {
    if (isSuperAdminUser(user)) {
        return {
            canBypass: true,
            access: null,
        };
    }

    const adminId = user?.uid || null;
    if (!adminId) {
        return {
            canBypass: false,
            access: null,
        };
    }

    const access = await getAdminPlatformSettingAccess(adminId, tx);

    return {
        canBypass: false,
        access,
    };
};

const isAllowedByAccess = (access, { key, group }) => {
    if (!access) return false;

    const normalizedKey = normalizePlatformSettingKey(key);
    const normalizedGroup = normalizePlatformSettingGroup(group);

    return access.allowedKeys?.includes(normalizedKey) || access.allowedGroups?.includes(normalizedGroup);
};

export const canAccessPlatformSetting = async (user, { action = 'read', key = null, group = null } = {}, tx = prisma) => {
    if (isSuperAdminUser(user)) {
        return true;
    }

    const { access } = await resolvePlatformSettingAccessContext(user, tx);

    if (!access) return false;

    const normalizedAction = String(action || 'read').trim().toLowerCase();
    if (normalizedAction === 'read' && !access.canRead) return false;
    if (normalizedAction === 'update' && !access.canUpdate) return false;
    if (normalizedAction === 'delete' && !access.canDelete) return false;

    return isAllowedByAccess(access, { key, group });
};

const isRowVisible = (row, access) => {
    if (!row) return false;
    if (!access) return false;
    return isAllowedByAccess(access, { key: row.key, group: row.group });
};

const filterRowsByAccess = (rows = [], access) => rows.filter((row) => isRowVisible(row, access));

const ensureTargetAdmin = async (adminId, tx = prisma) => {
    const user = await tx.user.findUnique({
        where: { uid: adminId },
        select: {
            uid: true,
            fullName: true,
            displayId: true,
            email: true,
            phoneNo: true,
            userRole: true,
            isSuperAdmin: true,
            employeeProfile: {
                select: {
                    status: true,
                },
            },
        },
    });

    if (!isEligibleAdminTarget(user)) {
        return null;
    }

    return user;
};

export const getAdminPlatformSettingAccessList = async (adminUser = null, tx = prisma) => {
    if (!isSuperAdminUser(adminUser)) {
        return returnFormatter(false, platformSettingAccessDeniedMessage, null);
    }

    const rows = await tx.adminPlatformSettingAccess.findMany({
        orderBy: [{ updatedAt: 'desc' }, { createdAt: 'desc' }],
    });

    const adminIds = [...new Set(rows.map((row) => row.adminId))];
    const grantorIds = [...new Set(rows.map((row) => row.grantedBy).filter(Boolean))];

    const [admins, grantors] = await Promise.all([
        adminIds.length
            ? tx.user.findMany({
                  where: { uid: { in: adminIds } },
                  select: {
                      uid: true,
                      fullName: true,
                      displayId: true,
                      email: true,
                      phoneNo: true,
                      userRole: true,
                      isSuperAdmin: true,
                  },
              })
            : [],
        grantorIds.length
            ? tx.user.findMany({
                  where: { uid: { in: grantorIds } },
                  select: {
                      uid: true,
                      fullName: true,
                      displayId: true,
                      email: true,
                      phoneNo: true,
                      userRole: true,
                      isSuperAdmin: true,
                  },
              })
            : [],
    ]);

    const adminMap = Object.fromEntries(admins.map((user) => [user.uid, user]));
    const grantorMap = Object.fromEntries(grantors.map((user) => [user.uid, user]));

    return returnFormatter(true, platformSettingAccessListMessage, {
        rows: rows.map((row) => formatAccessRow(row, adminMap[row.adminId] || null, grantorMap[row.grantedBy] || null)),
        summary: {
            totalRows: rows.length,
        },
    });
};

export const getAdminPlatformSettingAccessDetail = async (adminId, adminUser = null, tx = prisma) => {
    if (!isSuperAdminUser(adminUser)) {
        return returnFormatter(false, platformSettingAccessDeniedMessage, null);
    }

    const row = await tx.adminPlatformSettingAccess.findUnique({
        where: { adminId },
    });

    if (!row) {
        return returnFormatter(false, platformSettingAccessNotFoundMessage, null);
    }

    const admin = await ensureTargetAdmin(row.adminId, tx);
    const grantedBy = row.grantedBy
        ? await tx.user.findUnique({
              where: { uid: row.grantedBy },
              select: {
                  uid: true,
                  fullName: true,
                  displayId: true,
                  email: true,
                  phoneNo: true,
                  userRole: true,
                  isSuperAdmin: true,
              },
          })
        : null;

    return returnFormatter(true, platformSettingAccessListMessage, {
        item: formatAccessRow(row, admin, grantedBy),
    });
};

export const upsertAdminPlatformSettingAccess = async (adminUser, body, tx = prisma) => {
    if (!isSuperAdminUser(adminUser)) {
        return returnFormatter(false, platformSettingAccessDeniedMessage, null);
    }

    const sanitized = sanitizeAccessPayload(body || {});
    if (!sanitized.status) {
        return sanitized;
    }

    const payload = sanitized.data;
    const targetAdmin = await ensureTargetAdmin(payload.adminId, tx);

    if (!targetAdmin) {
        return returnFormatter(false, platformSettingAccessTargetInvalidMessage, null);
    }

    const previous = await tx.adminPlatformSettingAccess.findUnique({
        where: { adminId: payload.adminId },
    });

    const next = await tx.adminPlatformSettingAccess.upsert({
        where: { adminId: payload.adminId },
        update: {
            allowedGroups: payload.allowedGroups,
            allowedKeys: payload.allowedKeys,
            canRead: payload.canRead,
            canUpdate: payload.canUpdate,
            canDelete: payload.canDelete,
            grantedBy: adminUser?.uid || null,
        },
        create: {
            adminId: payload.adminId,
            allowedGroups: payload.allowedGroups,
            allowedKeys: payload.allowedKeys,
            canRead: payload.canRead,
            canUpdate: payload.canUpdate,
            canDelete: payload.canDelete,
            grantedBy: adminUser?.uid || null,
        },
    });

    await writeAdminAuditLog(tx, {
        adminUser,
        module: 'SETTINGS',
        action: 'SETTINGS_ACCESS_UPDATE',
        entityId: payload.adminId,
        oldValue: previous,
        newValue: next,
    });

    return returnFormatter(true, platformSettingAccessUpdatedMessage, {
        item: formatAccessRow(next, targetAdmin, adminUser || null),
    });
};

export const revokeAdminPlatformSettingAccess = async (adminUser, body, tx = prisma) => {
    if (!isSuperAdminUser(adminUser)) {
        return returnFormatter(false, platformSettingAccessDeniedMessage, null);
    }

    const sanitized = sanitizeRevokePayload(body || {});
    if (!sanitized.status) {
        return sanitized;
    }

    const { adminId } = sanitized.data;
    const existing = await tx.adminPlatformSettingAccess.findUnique({
        where: { adminId },
    });

    if (!existing) {
        return returnFormatter(false, platformSettingAccessNotFoundMessage, null);
    }

    await tx.adminPlatformSettingAccess.delete({
        where: { adminId },
    });

    await writeAdminAuditLog(tx, {
        adminUser,
        module: 'SETTINGS',
        action: 'SETTINGS_ACCESS_REVOKE',
        entityId: adminId,
        oldValue: existing,
        newValue: null,
    });

    return returnFormatter(true, platformSettingAccessRevokedMessage, {
        adminId,
    });
};

export const filterPlatformSettingsByAccess = async (rows = [], user, tx = prisma) => {
    if (isSuperAdminUser(user)) {
        return rows;
    }

    const { access } = await resolvePlatformSettingAccessContext(user, tx);
    if (!access || !access.canRead) {
        return [];
    }

    return filterRowsByAccess(rows, access);
};

export const filterPlatformSettingHistoryByAccess = async (rows = [], user, tx = prisma) => {
    if (isSuperAdminUser(user)) {
        return rows;
    }

    const { access } = await resolvePlatformSettingAccessContext(user, tx);
    if (!access || !access.canRead) {
        return [];
    }

    const allowedKeys = new Set([
        ...(access.allowedKeys || []),
        ...(access.allowedGroups || []).flatMap((group) =>
            rows
                .filter((row) => getPlatformSettingCatalogItem(row.entityId)?.group === group)
                .map((row) => row.entityId),
        ),
    ]);

    return rows.filter((row) => allowedKeys.has(normalizePlatformSettingKey(row.entityId)));
};

