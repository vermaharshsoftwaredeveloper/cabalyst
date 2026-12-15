export const merchantFeatureKeys = Object.freeze([
    'WEB_ACCESS',
    'APP_ACCESS',
    'EMAIL',
    'LOCAL_RIDE',
    'LIVE_TRACKING',
    'RENTAL',
    'OUTSTATION',
    'AIRPORT',
    'PARCEL',
    'SCHEDULED_BOOKING',
    'DRIVER_MANAGEMENT',
    'VEHICLE_MANAGEMENT',
    'USER_MANAGEMENT',
    'PRICING_RULES',
    'PROMO_CODES',
    'PROMOTIONAL',
    'DOCUMENT_MANAGEMENT',
    'REPORTS',
    'NOTIFICATIONS',
    'WALLET',
    'REFERRAL',
    'BILLINGS',
    'DASHBOARD',
    'ANALYTICS',
    'MANAGE_TRIPS',
    'PAYMENTS',
    'PLAN_AND_USAGE',
    'GEO_FENCE',
    'RBAC',
    'AUDIT_LOGS',
    'SETTINGS',
    'REVENUE_SETTING',
    'CMS',
    'CASH_COLLECTION',
]);

export const MERCHANT_FEATURE_KEYS = merchantFeatureKeys;

export const merchantAccessFeatureKeys = Object.freeze([
    'WEB_ACCESS',
    'APP_ACCESS',
]);

export const merchantAppServiceFeatureKeys = Object.freeze([
    'LOCAL_RIDE',
    'LIVE_TRACKING',
    'RENTAL',
    'OUTSTATION',
    'AIRPORT',
    'PARCEL',
    'SCHEDULED_BOOKING',
]);

export const merchantWebModuleFeatureKeys = Object.freeze([
    'DRIVER_MANAGEMENT',
    'VEHICLE_MANAGEMENT',
    'USER_MANAGEMENT',
    'PRICING_RULES',
    'PROMO_CODES',
    'PROMOTIONAL',
    'DOCUMENT_MANAGEMENT',
    'REPORTS',
    'NOTIFICATIONS',
    'WALLET',
    'REFERRAL',
    'BILLINGS',
    'DASHBOARD',
    'ANALYTICS',
    'MANAGE_TRIPS',
    'PAYMENTS',
    'PLAN_AND_USAGE',
    'GEO_FENCE',
    'RBAC',
    'AUDIT_LOGS',
    'SETTINGS',
    'REVENUE_SETTING',
    'CMS',
    'CASH_COLLECTION',
]);

export const merchantDefaultFeatureOperations = Object.freeze({
    WEB_ACCESS: ['read'],
    APP_ACCESS: ['read'],
    EMAIL: ['read'],
    LOCAL_RIDE: ['read', 'create', 'update', 'cancel'],
    LIVE_TRACKING: ['read'],
    RENTAL: ['read', 'create', 'update', 'cancel'],
    OUTSTATION: ['read', 'create', 'update', 'cancel'],
    AIRPORT: ['read', 'create', 'update', 'cancel'],
    PARCEL: ['read', 'create', 'update', 'cancel'],
    SCHEDULED_BOOKING: ['read', 'create', 'update', 'cancel'],
    DRIVER_MANAGEMENT: ['read', 'create', 'update', 'approve', 'reject', 'block', 'unblock', 'export'],
    VEHICLE_MANAGEMENT: ['read', 'create', 'update', 'delete', 'block', 'unblock', 'assign', 'export'],
    USER_MANAGEMENT: ['read', 'create', 'update', 'block', 'unblock', 'export'],
    PRICING_RULES: ['read', 'create', 'update', 'delete'],
    'PROMO_CODES': ['read', 'create', 'update', 'delete'],
    PROMOTIONAL: ['read', 'create', 'update', 'delete'],
    DOCUMENT_MANAGEMENT: ['read', 'create', 'update', 'delete', 'approve', 'reject'],
    REPORTS: ['read', 'export'],
    NOTIFICATIONS: ['read', 'create', 'update', 'delete'],
    WALLET: ['read', 'update'],
    REFERRAL: ['read', 'create', 'update'],
    BILLINGS: ['read', 'write', 'export'],
    DASHBOARD: ['read', 'export'],
    ANALYTICS: ['read', 'export'],
    MANAGE_TRIPS: ['read', 'create', 'update', 'cancel', 'assign', 'export'],
    PAYMENTS: ['read', 'export'],
    PLAN_AND_USAGE: ['read', 'update'],
    GEO_FENCE: ['read', 'create', 'update', 'delete'],
    RBAC: ['read', 'create', 'update', 'delete', 'assign', 'export'],
    AUDIT_LOGS: ['read', 'export', 'delete'],
    SETTINGS: ['read', 'update'],
    REVENUE_SETTING: ['read', 'update'],
    CMS: ['read', 'create', 'update', 'delete'],
    CASH_COLLECTION: ['read', 'create', 'update', 'delete', 'write', 'export'],
});

export const MERCHANT_ACCESS_FEATURE_KEYS = merchantAccessFeatureKeys;
export const MERCHANT_APP_SERVICE_FEATURE_KEYS = merchantAppServiceFeatureKeys;
export const MERCHANT_WEB_MODULE_FEATURE_KEYS = merchantWebModuleFeatureKeys;
export const MERCHANT_DEFAULT_FEATURE_OPERATIONS = merchantDefaultFeatureOperations;

export const merchantRoles = Object.freeze([
    'MERCHANT_OWNER',
    'MERCHANT_ADMIN',
    'MERCHANT_STAFF',
]);

export const MERCHANT_ROLES = merchantRoles;

export const merchantStatuses = Object.freeze([
    'ACTIVE',
    'INACTIVE',
    'BLOCKED',
]);

export const MERCHANT_STATUSES = merchantStatuses;
