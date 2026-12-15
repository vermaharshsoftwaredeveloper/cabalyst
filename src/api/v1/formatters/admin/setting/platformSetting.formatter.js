import {
    getPlatformSettingCatalogItem,
    normalizePlatformSettingGroup,
    normalizePlatformSettingKey,
} from "../../../constants/platformSetting.constant.js";

const toBoolean = (value, fallback = false) => {
    if (typeof value === 'boolean') {
        return value;
    }

    if (value === 'true') return true;
    if (value === 'false') return false;

    return fallback;
};

const toJsonValue = (value) => {
    if (value === undefined) return undefined;

    if (value === null) return null;

    if (typeof value === 'boolean') {
        return { enabled: value };
    }

    if (typeof value === 'object') {
        return value;
    }

    return { value };
};

const resolveSettingDefaults = (key) => {
    const catalogItem = getPlatformSettingCatalogItem(key);

    return catalogItem
        ? {
              group: catalogItem.group,
              description: catalogItem.description,
              isActive: catalogItem.defaultEnabled,
              value: { enabled: catalogItem.defaultEnabled },
              catalogItem,
          }
        : {
              group: 'GENERAL',
              description: null,
              isActive: false,
              value: { enabled: false },
              catalogItem: null,
          };
};

export function platformSettingFormatter(reqData) {
    const body = reqData?.body || reqData || {};
    const normalizedKey = normalizePlatformSettingKey(body.key);
    const defaults = resolveSettingDefaults(normalizedKey);

    return {
        key: normalizedKey,
        group: normalizePlatformSettingGroup(body.group || defaults.group),
        value: toJsonValue(body.value ?? defaults.value),
        description: body.description ?? defaults.description,
        isActive: toBoolean(body.isActive, defaults.isActive),
    };
}

export function updatePlatformSettingFormatter(reqData) {
    const body = reqData?.body || reqData || {};
    const defaults = resolveSettingDefaults(body.key);
    const currentValue = body.value;

    const data = {};

    if (body.key !== undefined) {
        data.key = normalizePlatformSettingKey(body.key);
    }

    if (body.group !== undefined) {
        data.group = normalizePlatformSettingGroup(body.group);
    } else if (defaults.group) {
        data.group = defaults.group;
    }

    if (body.value !== undefined) {
        data.value = toJsonValue(currentValue);
    }

    if (body.description !== undefined) {
        data.description = body.description;
    }

    if (body.isActive !== undefined) {
        data.isActive = toBoolean(body.isActive, defaults.isActive);
    }

    return data;
}

export function normalizePlatformSettingRecord(setting, catalogItem = null) {
    const resolvedCatalog = catalogItem || getPlatformSettingCatalogItem(setting?.key);
    const isActive = Boolean(setting?.isActive);
    const fallbackValue = { enabled: isActive };

    return {
        key: setting?.key,
        group: setting?.group || resolvedCatalog?.group || 'GENERAL',
        value: setting?.value ?? (resolvedCatalog ? fallbackValue : null),
        description: setting?.description ?? resolvedCatalog?.description ?? null,
        isActive,
        updatedAt: setting?.updatedAt || null,
        label: resolvedCatalog?.label ?? setting?.key,
        defaultEnabled: resolvedCatalog?.defaultEnabled ?? false,
        catalogKey: resolvedCatalog?.key ?? setting?.key ?? null,
    };
}

export function formatPlatformSettingAuditValue(setting) {
    if (!setting) return null;

    return {
        key: setting.key,
        group: setting.group,
        value: setting.value ?? null,
        description: setting.description ?? null,
        isActive: Boolean(setting.isActive),
    };
}
