import crypto from 'crypto';
import { z } from 'zod';
import prisma from '../../../config/db.js';
import { returnFormatter } from '../../../formatters/common.formatter.js';
import {
    addPlatformSettingSuccessMessage,
    platformSettingBulkUpdateSuccessMessage,
    platformSettingDeleteMessage,
    platformSettingFetchMessage,
    platformSettingHistoryFetchSuccessMessage,
    platformSettingAccessDeniedMessage,
    platformSettingInvalidGroupMessage,
    platformSettingInvalidKeyMessage,
    platformSettingAlreadyExistMessage,
    platformSettingListSuccessMessage,
    platformSettingNoChangesMessage,
    platformSettingNotFoundMessage,
    platformSettingSeedSuccessMessage,
    platformSettingToggleSuccessMessage,
    platformSettingUpdateMessage,
    platformSettingValidationFailedMessage,
} from '../../../constants/adminMessage.constant.js';
import {
    platformSettingActions,
    platformSettingFeatureCatalog,
    platformSettingGroupLabels,
    isPlatformSettingGroup,
    normalizePlatformSettingGroup,
    normalizePlatformSettingKey,
} from '../../../constants/platformSetting.constant.js';
import {
    formatPlatformSettingAuditValue,
    normalizePlatformSettingRecord,
    platformSettingFormatter,
    updatePlatformSettingFormatter,
} from '../../../formatters/admin/setting/platformSetting.formatter.js';
import {
    buildAdminAuditActorMap,
    buildAdminAuditLogFilters,
    writeAdminAuditLog,
} from '../audit/adminAudit.helper.js';
import {
    canAccessPlatformSetting,
    filterPlatformSettingHistoryByAccess,
    filterPlatformSettingsByAccess,
    resolvePlatformSettingAccessContext,
} from './platformSettingAccess.helper.js';

const featureSettingSchema = z.object({
    key: z.string().trim().min(1, 'Setting key is required'),
    group: z.string().trim().optional(),
    value: z.any().optional(),
    description: z.string().trim().optional(),
    isActive: z.union([z.boolean(), z.string()]).optional(),
});

const bulkFeatureSettingSchema = z.object({
    items: z.array(featureSettingSchema).min(1, 'At least one feature setting is required'),
});

const historyQuerySchema = z.object({
    page: z.coerce.number().int().min(1).optional(),
    limit: z.coerce.number().int().min(1).max(100).optional(),
    key: z.string().trim().optional(),
    action: z.string().trim().optional(),
});

const catalogMap = new Map(platformSettingFeatureCatalog.map((item) => [item.key, item]));

const toBoolean = (value, fallback = false) => {
    if (typeof value === 'boolean') {
        return value;
    }

    if (value === 'true') return true;
    if (value === 'false') return false;

    return fallback;
};

const normalizeSettingValue = (value, enabledFallback = false) => {
    if (value === undefined) {
        return { enabled: enabledFallback };
    }

    if (value === null) {
        return null;
    }

    if (typeof value === 'boolean') {
        return { enabled: value };
    }

    if (typeof value === 'object') {
        return value;
    }

    return { value };
};

const settingSnapshot = (setting) => {
    if (!setting) return null;

    return {
        key: setting.key,
        group: setting.group,
        value: setting.value ?? null,
        description: setting.description ?? null,
        isActive: Boolean(setting.isActive),
    };
};

const resolveCatalogItem = (key) => {
    const normalizedKey = normalizePlatformSettingKey(key);

    return catalogMap.get(normalizedKey) || null;
};

const resolveSettingPayload = (payload = {}, existingSetting = null) => {
    const normalizedKey = normalizePlatformSettingKey(payload.key || existingSetting?.key);

    if (!normalizedKey) {
        return { status: false, message: platformSettingInvalidKeyMessage, data: null };
    }

    const catalogItem = resolveCatalogItem(normalizedKey);
    const normalizedGroup = normalizePlatformSettingGroup(
        payload.group || existingSetting?.group || catalogItem?.group || 'GENERAL',
    );

    if (!isPlatformSettingGroup(normalizedGroup)) {
        return { status: false, message: platformSettingInvalidGroupMessage, data: null };
    }

    const fallbackEnabled =
        existingSetting !== null ? Boolean(existingSetting.isActive) : Boolean(catalogItem?.defaultEnabled);

    const normalizedValue =
        payload.value !== undefined
            ? normalizeSettingValue(payload.value, fallbackEnabled)
            : existingSetting?.value ?? normalizeSettingValue(undefined, fallbackEnabled);

    const normalizedIsActive =
        payload.isActive !== undefined
            ? toBoolean(payload.isActive, fallbackEnabled)
            : fallbackEnabled;

    return {
        status: true,
        data: {
            key: normalizedKey,
            group: normalizedGroup,
            value: normalizedValue,
            description:
                payload.description !== undefined
                    ? payload.description
                    : existingSetting?.description ?? catalogItem?.description ?? null,
            isActive: normalizedIsActive,
            catalogItem,
        },
    };
};

const buildSettingResponse = (setting) => normalizePlatformSettingRecord(setting, resolveCatalogItem(setting?.key));

const buildSettingsCatalogResponse = (settings = []) => {
    const settingsByKey = new Map(settings.map((setting) => [normalizePlatformSettingKey(setting.key), setting]));
    const catalogKeys = new Set(platformSettingFeatureCatalog.map((item) => item.key));

    const catalogRows = platformSettingFeatureCatalog.map((catalogItem) =>
        buildSettingResponse(
            settingsByKey.get(catalogItem.key) || {
                key: catalogItem.key,
                group: catalogItem.group,
                value: { enabled: catalogItem.defaultEnabled },
                description: catalogItem.description,
                isActive: catalogItem.defaultEnabled,
                updatedAt: null,
            },
        ),
    );

    const customRows = settings
        .filter((setting) => !catalogKeys.has(normalizePlatformSettingKey(setting.key)))
        .map((setting) => buildSettingResponse(setting));

    const rows = [...catalogRows, ...customRows];

    const grouped = Object.entries(
        rows.reduce((accumulator, row) => {
            const groupKey = row.group || 'GENERAL';

            if (!accumulator[groupKey]) {
                accumulator[groupKey] = {
                    group: groupKey,
                    label: platformSettingGroupLabels[groupKey] || groupKey,
                    rows: [],
                };
            }

            accumulator[groupKey].rows.push(row);

            return accumulator;
        }, {}),
    ).map(([, group]) => ({
        ...group,
        rows: group.rows.sort((left, right) => String(left.label).localeCompare(String(right.label))),
    }));

    const activeCount = rows.filter((row) => row.isActive).length;

    return {
        rows,
        grouped,
        summary: {
            totalRows: rows.length,
            activeRows: activeCount,
            inactiveRows: rows.length - activeCount,
            totalGroups: grouped.length,
        },
    };
};

const buildScopedSettingsResponse = (rows = []) => {
    const grouped = Object.entries(
        rows.reduce((accumulator, row) => {
            const groupKey = row.group || 'GENERAL';

            if (!accumulator[groupKey]) {
                accumulator[groupKey] = {
                    group: groupKey,
                    label: platformSettingGroupLabels[groupKey] || groupKey,
                    rows: [],
                };
            }

            accumulator[groupKey].rows.push(row);
            return accumulator;
        }, {}),
    ).map(([, group]) => ({
        ...group,
        rows: group.rows.sort((left, right) => String(left.label).localeCompare(String(right.label))),
    }));

    const activeCount = rows.filter((row) => row.isActive).length;

    return {
        rows,
        grouped,
        summary: {
            totalRows: rows.length,
            activeRows: activeCount,
            inactiveRows: rows.length - activeCount,
            totalGroups: grouped.length,
        },
    };
};

const persistSettingChange = async (client, adminUser, payload, existingSetting = null, action) => {
    const resolved = resolveSettingPayload(payload, existingSetting);

    if (!resolved.status) {
        return resolved;
    }

    const { catalogItem, ...data } = resolved.data;
    const before = existingSetting ? settingSnapshot(existingSetting) : null;

    const nextRecord = existingSetting
        ? await client.adminPlatformSetting.update({
              where: { key: data.key },
              data: {
                  group: data.group,
                  value: data.value,
                  description: data.description,
                  isActive: data.isActive,
              },
          })
        : await client.adminPlatformSetting.create({
              data: {
                  key: data.key,
                  group: data.group,
                  value: data.value,
                  description: data.description,
                  isActive: data.isActive,
              },
          });

    const after = settingSnapshot(nextRecord);

    if (existingSetting && JSON.stringify(before) === JSON.stringify(after)) {
        return {
            status: true,
            message: platformSettingNoChangesMessage,
            data: normalizePlatformSettingRecord(nextRecord, catalogItem),
        };
    }

    await writeAdminAuditLog(client, {
        adminUser,
        module: 'SETTINGS',
        action,
        entityId: data.key,
        oldValue: before,
        newValue: after,
    });

    return {
        status: true,
        message: existingSetting ? platformSettingUpdateMessage : addPlatformSettingSuccessMessage,
        data: normalizePlatformSettingRecord(nextRecord, catalogItem),
    };
};

const ensureSettingRows = async (client = prisma) => {
    const existingSettings = await client.adminPlatformSetting.findMany({
        orderBy: { updatedAt: 'desc' },
    });

    return buildSettingsCatalogResponse(existingSettings);
};

const getAccessContext = async (requestData, tx = prisma) => resolvePlatformSettingAccessContext(requestData?.user, tx);

export async function addPlatformSetting(requestData) {
    try {
        const accessContext = await getAccessContext(requestData, prisma);
        if (!accessContext.canBypass) {
            return returnFormatter(false, platformSettingAccessDeniedMessage, null);
        }

        const payload = platformSettingFormatter(requestData);

        const existing = await prisma.adminPlatformSetting.findUnique({
            where: { key: payload.key },
        });

        if (existing) {
            return returnFormatter(false, platformSettingAlreadyExistMessage, buildSettingResponse(existing));
        }

        const result = await persistSettingChange(
            prisma,
            requestData?.user,
            payload,
            null,
            platformSettingActions.CREATE,
        );

        if (!result.status) {
            return result;
        }

        return returnFormatter(true, addPlatformSettingSuccessMessage, result.data);
    } catch (error) {
        if (error instanceof z.ZodError) {
            return returnFormatter(false, platformSettingValidationFailedMessage, error.issues);
        }

        return returnFormatter(false, error.message);
    }
}

export async function updatePlatformSetting(requestData) {
    try {
        const payload = updatePlatformSettingFormatter(requestData);
        const key = normalizePlatformSettingKey(
            requestData?.params?.key || requestData?.params?.id || payload.key || requestData?.body?.key,
        );
        const catalogItem = resolveCatalogItem(key);
        const accessAllowed = await canAccessPlatformSetting(requestData?.user, {
            action: 'update',
            key,
            group: requestData?.body?.group || catalogItem?.group || null,
        });

        if (!accessAllowed) {
            const accessContext = await getAccessContext(requestData, prisma);
            if (!accessContext.canBypass && !accessContext.access) {
                return returnFormatter(false, platformSettingAccessDeniedMessage, null);
            }

            return returnFormatter(false, platformSettingAccessDeniedMessage, null);
        }

        const existing = await prisma.adminPlatformSetting.findUnique({
            where: { key },
        });

        const currentPayload = {
            ...payload,
            key,
        };

        const result = await persistSettingChange(
            prisma,
            requestData?.user,
            currentPayload,
            existing,
            existing ? platformSettingActions.UPDATE : platformSettingActions.CREATE,
        );

        if (!result.status) {
            return result;
        }

        return returnFormatter(true, platformSettingUpdateMessage, result.data);
    } catch (error) {
        if (error instanceof z.ZodError) {
            return returnFormatter(false, platformSettingValidationFailedMessage, error.issues);
        }

        return returnFormatter(false, error.message);
    }
}

export async function getPlatformSetting(id) {
    try {
        const requestData = typeof id === 'object' && id !== null ? id : { params: { id } };
        const key = normalizePlatformSettingKey(
            requestData?.params?.key || requestData?.params?.id || requestData?.body?.key || id,
        );

        const data = await prisma.adminPlatformSetting.findUnique({
            where: { key },
        });

        const catalogItem = resolveCatalogItem(key);

        if (!data && !catalogItem) {
            return returnFormatter(false, platformSettingNotFoundMessage);
        }

        const accessContext = requestData?.user ? await getAccessContext(requestData, prisma) : { canBypass: true, access: null };

        if (!accessContext.canBypass) {
            const allowed = await canAccessPlatformSetting(requestData?.user, {
                action: 'read',
                key,
                group: data?.group || catalogItem?.group || null,
            });

            if (!allowed) {
                return returnFormatter(false, platformSettingAccessDeniedMessage, null);
            }
        }

        return returnFormatter(
            true,
            platformSettingFetchMessage,
            normalizePlatformSettingRecord(
                data || {
                    key: catalogItem.key,
                    group: catalogItem.group,
                    value: { enabled: catalogItem.defaultEnabled },
                    description: catalogItem.description,
                    isActive: catalogItem.defaultEnabled,
                    updatedAt: null,
                },
                catalogItem,
            ),
        );
    } catch (error) {
        return returnFormatter(false, error.message);
    }
}

export async function getAllPlatformSettings(requestData) {
    try {
        const { grouped, rows, summary } = await ensureSettingRows(prisma);
        const accessContext = requestData?.user ? await getAccessContext(requestData, prisma) : { canBypass: true, access: null };
        const scopedRows = accessContext.canBypass
            ? rows
            : await filterPlatformSettingsByAccess(rows, requestData?.user, prisma);
        const scopedGrouped = accessContext.canBypass
            ? grouped
            : buildScopedSettingsResponse(scopedRows).grouped;
        const scopedSummary = accessContext.canBypass
            ? summary
            : buildScopedSettingsResponse(scopedRows).summary;

        if (!accessContext.canBypass && !accessContext.access) {
            return returnFormatter(false, platformSettingAccessDeniedMessage, null);
        }

        return returnFormatter(true, platformSettingListSuccessMessage, {
            rows: scopedRows,
            grouped: scopedGrouped,
            summary: scopedSummary,
            catalogSize: platformSettingFeatureCatalog.length,
        });
    } catch (error) {
        return returnFormatter(false, error.message);
    }
}

export async function deletePlatformSetting(requestData) {
    try {
        const accessContext = await getAccessContext(requestData, prisma);
        if (!accessContext.canBypass) {
            return returnFormatter(false, platformSettingAccessDeniedMessage, null);
        }

        const key = normalizePlatformSettingKey(
            requestData?.params?.key || requestData?.params?.id || requestData,
        );
        const existing = await prisma.adminPlatformSetting.findUnique({
            where: { key },
        });

        if (!existing) {
            return returnFormatter(false, platformSettingNotFoundMessage);
        }

        await prisma.adminPlatformSetting.delete({
            where: { key },
        });

        await writeAdminAuditLog(prisma, {
            adminUser: requestData?.user || null,
            module: 'SETTINGS',
            action: platformSettingActions.DELETE,
            entityId: key,
            oldValue: settingSnapshot(existing),
            newValue: null,
        });

        return returnFormatter(true, platformSettingDeleteMessage);
    } catch (error) {
        return returnFormatter(false, error.message);
    }
}

export async function togglePlatformSetting(requestData) {
    try {
        const key = normalizePlatformSettingKey(
            requestData?.params?.key || requestData?.params?.id || requestData?.body?.key,
        );
        const group = requestData?.body?.group || resolveCatalogItem(key)?.group || null;
        const allowed = await canAccessPlatformSetting(requestData?.user, {
            action: 'update',
            key,
            group,
        });

        if (!allowed) {
            const accessContext = await getAccessContext(requestData, prisma);
            if (!accessContext.canBypass && !accessContext.access) {
                return returnFormatter(false, platformSettingAccessDeniedMessage, null);
            }

            return returnFormatter(false, platformSettingAccessDeniedMessage, null);
        }

        const existing = await prisma.adminPlatformSetting.findUnique({
            where: { key },
        });

        const payload = {
            key,
            isActive: requestData?.body?.isActive,
        };

        const result = await persistSettingChange(
            prisma,
            requestData?.user,
            payload,
            existing,
            platformSettingActions.TOGGLE,
        );

        if (!result.status) {
            return result;
        }

        return returnFormatter(true, platformSettingToggleSuccessMessage, result.data);
    } catch (error) {
        if (error instanceof z.ZodError) {
            return returnFormatter(false, platformSettingValidationFailedMessage, error.issues);
        }

        return returnFormatter(false, error.message);
    }
}

export async function bulkUpdatePlatformSettings(requestData) {
    try {
        const payload = bulkFeatureSettingSchema.parse(requestData?.body || {});
        const normalizedItems = payload.items.map((item) => ({
            ...item,
            key: normalizePlatformSettingKey(item.key),
        }));

        const accessContext = await getAccessContext(requestData, prisma);
        if (!accessContext.canBypass && !accessContext.access) {
            return returnFormatter(false, platformSettingAccessDeniedMessage, null);
        }

        if (!accessContext.canBypass) {
            for (const item of normalizedItems) {
                const allowed = await canAccessPlatformSetting(requestData?.user, {
                    action: 'update',
                    key: item.key,
                    group: item.group || resolveCatalogItem(item.key)?.group || null,
                });

                if (!allowed) {
                    return returnFormatter(false, platformSettingAccessDeniedMessage, null);
                }
            }
        }

        const results = [];

        await prisma.$transaction(async (tx) => {
            for (const item of normalizedItems) {
                const existing = await tx.adminPlatformSetting.findUnique({
                    where: { key: item.key },
                });

                const result = await persistSettingChange(
                    tx,
                    requestData?.user,
                    item,
                    existing,
                    existing ? platformSettingActions.BULK_UPDATE : platformSettingActions.CREATE,
                );

                if (!result.status) {
                    throw new Error(result.message || platformSettingValidationFailedMessage);
                }

                results.push(result.data);
            }
        });

        return returnFormatter(true, platformSettingBulkUpdateSuccessMessage, {
            rows: results,
            summary: {
                totalUpdated: results.length,
            },
        });
    } catch (error) {
        if (error instanceof z.ZodError) {
            return returnFormatter(false, platformSettingValidationFailedMessage, error.issues);
        }

        return returnFormatter(false, error.message);
    }
}

export async function seedPlatformSettings(requestData) {
    try {
        const accessContext = await getAccessContext(requestData, prisma);
        if (!accessContext.canBypass) {
            return returnFormatter(false, platformSettingAccessDeniedMessage, null);
        }

        const seededRows = [];

        await prisma.$transaction(async (tx) => {
            for (const catalogItem of platformSettingFeatureCatalog) {
                const existing = await tx.adminPlatformSetting.findUnique({
                    where: { key: catalogItem.key },
                });

                if (existing) {
                    seededRows.push(normalizePlatformSettingRecord(existing, catalogItem));
                    continue;
                }

                const result = await persistSettingChange(
                    tx,
                    requestData?.user,
                    {
                        key: catalogItem.key,
                        group: catalogItem.group,
                        value: { enabled: catalogItem.defaultEnabled },
                        description: catalogItem.description,
                        isActive: catalogItem.defaultEnabled,
                    },
                    existing,
                    platformSettingActions.SEED,
                );

                if (!result.status) {
                    throw new Error(result.message || platformSettingValidationFailedMessage);
                }

                seededRows.push(result.data);
            }
        });

        return returnFormatter(true, platformSettingSeedSuccessMessage, {
            rows: seededRows,
            summary: {
                totalSeeded: seededRows.length,
            },
        });
    } catch (error) {
        return returnFormatter(false, error.message);
    }
}

export async function listPlatformSettingHistory(requestData) {
    try {
        const parsedQuery = historyQuerySchema.parse(requestData?.query || {});
        const page = parsedQuery.page || 1;
        const limit = parsedQuery.limit || 20;
        const skip = (page - 1) * limit;
        const where = buildAdminAuditLogFilters({
            ...requestData?.query,
            module: 'SETTINGS',
            entityId: parsedQuery.key || requestData?.query?.entityId,
            action: parsedQuery.action,
        });

        where.module = 'SETTINGS';

        const [totalRows, logs] = await Promise.all([
            prisma.adminAuditLog.count({ where }),
            prisma.adminAuditLog.findMany({
                where,
                orderBy: { createdAt: 'desc' },
                skip,
                take: limit,
            }),
        ]);

        const accessContext = await getAccessContext(requestData, prisma);
        if (!accessContext.canBypass && !accessContext.access) {
            return returnFormatter(false, platformSettingAccessDeniedMessage, null);
        }

        const actorIds = [...new Set(logs.map((log) => log.adminId).filter(Boolean))];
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

        const actorMap = buildAdminAuditActorMap(actors);

        const scopedLogs = accessContext.canBypass
            ? logs
            : await filterPlatformSettingHistoryByAccess(logs, requestData?.user, prisma);

        const rows = scopedLogs.map((log) => ({
            id: log.id,
            adminId: log.adminId,
            actor: actorMap[log.adminId] || null,
            module: log.module,
            action: log.action,
            entityId: log.entityId,
            oldValue: log.oldValue ?? null,
            newValue: log.newValue ?? null,
            createdAt: log.createdAt,
        }));

        return returnFormatter(true, platformSettingHistoryFetchSuccessMessage, {
            rows,
            summary: {
                totalRows: scopedLogs.length,
                page,
                limit,
                totalPages: Math.max(Math.ceil(scopedLogs.length / limit), 1),
            },
        });
    } catch (error) {
        if (error instanceof z.ZodError) {
            return returnFormatter(false, platformSettingValidationFailedMessage, error.issues);
        }

        return returnFormatter(false, error.message);
    }
}

export async function getPlatformSettingCatalog() {
    try {
        const { grouped, rows, summary } = await ensureSettingRows(prisma);

        return returnFormatter(true, platformSettingFetchMessage, {
            rows,
            grouped,
            summary,
            catalog: platformSettingFeatureCatalog,
        });
    } catch (error) {
        return returnFormatter(false, error.message);
    }
}
