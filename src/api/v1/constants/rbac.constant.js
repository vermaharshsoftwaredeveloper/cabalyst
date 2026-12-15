export const rbacRoles = Object.freeze([
    'SUPER_ADMIN',
    'ADMIN',
    'STAFF',
    'DRIVER',
    'PASSENGER',
    'MERCHANT_OWNER',
    'MERCHANT_ADMIN',
    'MERCHANT_STAFF',
]);

export const RBAC_ROLES = rbacRoles;


export const rbacRoleBypass = Object.freeze(['SUPER_ADMIN']);

export const RBAC_ROLE_BYPASS = rbacRoleBypass;

export const rbacActions = Object.freeze([
    'read',
    'create',
    'update',
    'delete',
    'approve',
    'reject',
    'assign',
    'export',
    'manage',
]);

export const RBAC_ACTIONS = rbacActions;

export const rbacRouteActionAliases = Object.freeze({
    view: 'read',
    edit: 'update',
    list: 'read',
    add: 'create',
    remove: 'delete',
    destroy: 'delete',
    modify: 'update',
});

export const RBAC_ROUTE_ACTION_ALIASES = rbacRouteActionAliases;

export const rbacModules = Object.freeze({
    // New modules
    DASHBOARD: 'DASHBOARD',
    MANAGE_MERCHANTS: 'MANAGE_MERCHANTS',
    RBAC: 'RBAC',
    BILLINGS: 'BILLINGS',
    AUDIT_LOG: 'AUDIT_LOG',
    VEHICLE_MANAGEMENT: 'VEHICLE_MANAGEMENT',
    NOTIFICATIONS: 'NOTIFICATIONS',
    ADMIN_SETTING: 'ADMIN_SETTING',
    MANAGE_PLANS: 'MANAGE_PLANS',

    // Backward compatibility aliases
    USERS: 'RBAC',
    DRIVERS: 'VEHICLE_MANAGEMENT',
    BOOKINGS: 'VEHICLE_MANAGEMENT',
    REPORTS: 'DASHBOARD',
    SETTINGS: 'DASHBOARD',
    ROLES: 'RBAC',
    PERMISSIONS: 'RBAC',
    AUDIT: 'AUDIT_LOG',
    PROMOTIONS: 'DASHBOARD',
    PRICING: 'BILLINGS',
    DOCUMENTS: 'VEHICLE_MANAGEMENT',
    VEHICLES: 'VEHICLE_MANAGEMENT',
    MERCHANTS: 'MANAGE_MERCHANTS',
});

export const RBAC_MODULES = rbacModules;

export const rbacModulesList = Object.freeze([
    'DASHBOARD',
    'MANAGE_MERCHANTS',
    'RBAC',
    'BILLINGS',
    'AUDIT_LOG',
    'VEHICLE_MANAGEMENT',
    'NOTIFICATIONS',
    'ADMIN_SETTING',
    'MANAGE_PLANS',
]);

export const RBAC_MODULES_LIST = rbacModulesList;

export const normalizeRBACRole = (role) => {
    const value = String(role || '').trim();

    if (!value) {
        return '';
    }

    return value
        .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
        .replace(/[\s-]+/g, '_')
        .replace(/__+/g, '_')
        .toUpperCase();
};
