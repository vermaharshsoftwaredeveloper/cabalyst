const CAMEL_CASE_ENUM_PATTERN = /^[A-Z0-9]+(?:[ _][A-Z0-9]+)*$/;

export const toCamelCaseEnum = (value) => {
    const stringValue = String(value || '').trim();

    if (!stringValue) {
        return stringValue;
    }

    if (!CAMEL_CASE_ENUM_PATTERN.test(stringValue)) {
        return stringValue;
    }

    const parts = stringValue
        .toLowerCase()
        .split(/[ _]+/)
        .filter(Boolean);

    if (!parts.length) {
        return stringValue.toLowerCase();
    }

    return parts[0] + parts.slice(1).map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join('');
};

export const toSnakeCaseEnum = (value) => {
    const stringValue = String(value || '').trim();

    if (!stringValue) {
        return stringValue;
    }

    return stringValue
        .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
        .replace(/[\s-]+/g, '_')
        .replace(/__+/g, '_')
        .toUpperCase();
};

const RESPONSE_ENUM_KEYS = new Set([
    'role',
    'userRole',
    'profileType',
    'status',
    'onboardingStatus',
    'bookingStatus',
    'paymentStatus',
    'verificationStatus',
    'currentStage',
    'referralType',
    'canceledBy',
    'cancelledBy',
    'updatedByType',
    'targetType',
    'ownerType',
    'audienceType',
    'bookingType',
    'provider',
    'language',
    'source',
    'module',
    'action',
    'group',
    'screen',
    'identifier',
]);

const PRESERVED_EXACT_ENUM_VALUES = new Set([
    'MERCHANT_WEB',
    'WEB_APP',
    'DRIVER_WEB',
    'LANDING_PAGE',
    'OTHER',
]);

const isPlainObject = (value) =>
    Boolean(value) && Object.prototype.toString.call(value) === '[object Object]';

const ENUM_LIKE_STRING_PATTERN = /^[A-Z0-9]+(?:[ _][A-Z0-9]+)*$/;

const shouldNormalizeString = (value) => ENUM_LIKE_STRING_PATTERN.test(String(value || '').trim());

export const normalizeResponseEnums = (value) => {
    if (Array.isArray(value)) {
        return value.map((item) =>
            typeof item === 'string' && shouldNormalizeString(item) && !PRESERVED_EXACT_ENUM_VALUES.has(item)
                ? toCamelCaseEnum(item)
                : normalizeResponseEnums(item),
        );
    }

    if (!isPlainObject(value)) {
        return typeof value === 'string' && shouldNormalizeString(value) && !PRESERVED_EXACT_ENUM_VALUES.has(value)
            ? toCamelCaseEnum(value)
            : value;
    }

    const next = {};

    for (const [key, rawValue] of Object.entries(value)) {
        if (Array.isArray(rawValue) || isPlainObject(rawValue)) {
            next[key] = normalizeResponseEnums(rawValue);
            continue;
        }

        if (typeof rawValue === 'string' && PRESERVED_EXACT_ENUM_VALUES.has(rawValue)) {
            next[key] = rawValue;
            continue;
        }

        if (typeof rawValue === 'string' && RESPONSE_ENUM_KEYS.has(key) && shouldNormalizeString(rawValue)) {
            next[key] = toCamelCaseEnum(rawValue);
            continue;
        }

        next[key] = rawValue;
    }

    return next;
};
