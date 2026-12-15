import { Role as roleEnum } from '@prisma/client';
import { rbacActions, rbacRouteActionAliases, rbacRoleBypass, normalizeRBACRole } from '../../constants/rbac.constant.js';
import { toCamelCaseEnum } from '../casing.helper.js';

const roleNames = new Set([
    ...Object.values(roleEnum).map((value) => String(value).toUpperCase()),
    'SUPER_ADMIN',
    'STAFF',
]);

const superAdminGroupNames = new Set(['SUPER_ADMIN', 'SUPER ADMIN']);

export const normalizeRoleName = (role) => normalizeRBACRole(role);

export const normalizeModuleName = (name) =>
    String(name || '')
        .trim()
        .toUpperCase()
        .replace(/_&_/g, '_')
        .replace(/\s+/g, '_');

export const normalizeActionName = (action) => {
    const normalized = String(action || '').trim().toLowerCase();
    return rbacRouteActionAliases[normalized] || normalized;
};

export const normalizePermissionBucket = (bucket = {}) => {
    const normalizedBucket = {};

    for (const actionName of Object.keys(bucket || {})) {
        const normalizedAction = normalizeActionName(actionName);
        if (!rbacActions.includes(normalizedAction)) {
            continue;
        }

        normalizedBucket[normalizedAction] = Boolean(bucket[actionName]);
    }

    return normalizedBucket;
};

const getProfileType = (role) => {
    if (role === 'DRIVER') {
        return 'driver';
    }

    if (role === 'PASSENGER') {
        return 'passenger';
    }

    if (role === 'SUPER_ADMIN') {
        return 'superAdmin';
    }

    if (role === 'ADMIN') {
        return 'admin';
    }

    if (role === 'STAFF') {
        return 'staff';
    }

    if (role === 'MERCHANT_OWNER' || role === 'MERCHANT_ADMIN' || role === 'MERCHANT_STAFF') {
        return 'merchant';
    }

    return null;
};

export const mergePermissionGroups = (employeePermissions = []) => {
    const mergedPermissions = {};

    for (const employeePermission of employeePermissions) {
        const permissionGroup = employeePermission?.permissionGroup;
        const config = permissionGroup?.config;

        if (!config) {
            continue;
        }

        if (Array.isArray(config.permissions)) {
            for (const permissionObject of config.permissions) {
                const moduleName = normalizeModuleName(permissionObject?.name);
                const access = normalizePermissionBucket(permissionObject?.access);

                if (!moduleName || Object.keys(access).length === 0) {
                    continue;
                }

                if (!mergedPermissions[moduleName]) {
                    mergedPermissions[moduleName] = {};
                }

                for (const actionName of Object.keys(access)) {
                    mergedPermissions[moduleName][actionName] =
                        mergedPermissions[moduleName][actionName] || access[actionName];
                }
            }
            continue;
        }

    }

    return mergedPermissions;
};

export const buildAuthContext = (user) => {
    const role = normalizeRoleName(user?.userRole);
    const isMerchant = role === 'MERCHANT_OWNER' || role === 'MERCHANT_ADMIN' || role === 'MERCHANT_STAFF';

    const employeePermissions = isMerchant
        ? (user?.merchantEmployeeProfile?.permissions || user?.merchantEmployeePermissions || [])
        : (user?.employeeProfile?.permissions || user?.employeePermissions || []);
    const permissionGroups = employeePermissions
        .map((permissionItem) => normalizeRoleName(permissionItem?.permissionGroup?.groupName))
        .filter(Boolean);
    const hasSuperAdminPermissionGroup = !isMerchant && permissionGroups.some((groupName) =>
        superAdminGroupNames.has(groupName),
    );
    const activeAccount = isActiveAccount(user);

    return {
        uid: user?.uid || null,
        merchantId: user?.merchantId || null,
        rawRole: user?.userRole || null,
        role,
        internalRole: role,
        publicRole: toCamelCaseEnum(role),
        isRoleKnown: roleNames.has(role),
        isSuperAdmin: Boolean(user?.isSuperAdmin) || (!isMerchant && rbacRoleBypass.includes(role)),
        isActiveAccount: activeAccount,
        canBypassPermissions:
            Boolean(user?.isSuperAdmin) ||
            (!isMerchant && rbacRoleBypass.includes(role)) ||
            (isMerchant && role === 'MERCHANT_OWNER') ||
            hasSuperAdminPermissionGroup,
        permissions: (() => {
            const merged = mergePermissionGroups(employeePermissions);
            const isSuperAdmin = Boolean(user?.isSuperAdmin) || (!isMerchant && rbacRoleBypass.includes(role));
            if (isSuperAdmin) {
                merged.ADMIN_SETTING = { read: true, update: true, create: true, delete: true };
                merged.MANAGE_PLANS = { read: true, update: true, create: true, delete: true };
            }
            return merged;
        })(),
        permissionGroups,
        permissionGroupNames: permissionGroups,
        profileType: getProfileType(role),
    };
};

export const hasPermission = (authContext, moduleName, actionName) => {
    if (!authContext) {
        return false;
    }

    if (authContext.canBypassPermissions) {
        return true;
    }

    const normalizedModule = normalizeModuleName(moduleName);
    const normalizedAction = normalizeActionName(actionName);
    const modulePermissions = authContext.permissions?.[normalizedModule];

    return Boolean(modulePermissions?.[normalizedAction]);
};

export const isActiveAccount = (user) => {
    if (!user || user.isDeleted) {
        return false;
    }

    const normalizedRole = normalizeRoleName(user?.userRole);

     // Super admins should never be blocked by employee-profile activation checks.
    if (Boolean(user?.isSuperAdmin) || rbacRoleBypass.includes(normalizedRole)) {
        return true;
    }

    if (normalizedRole === 'DRIVER') {
        if (user?.driverProfile?.isBlockedByAdmin || user?.driverProfile?.status === 'SUSPENDED') {
            return false;
        }
        if (process.env.BYPASS_DRIVER_ONBOARDING === 'true') {
            return true;
        }
        return user?.driverProfile?.status === 'ACTIVE';
    }

    if (normalizedRole === 'PASSENGER') {
        if (!user?.passengerProfile) {
            return true;
        }
        return user?.passengerProfile?.status === 'ACTIVE' && !user?.passengerProfile?.isBlockedByAdmin;
    }

    if (normalizedRole === 'ADMIN' || normalizedRole === 'STAFF') {
        return user?.employeeProfile?.status === 'ACTIVE';
    }

    if (normalizedRole === 'MERCHANT_OWNER') {
        return user?.merchant?.status === 'ACTIVE';
    }

    if (normalizedRole === 'MERCHANT_ADMIN' || normalizedRole === 'MERCHANT_STAFF') {
        return user?.merchant?.status === 'ACTIVE' && user?.merchantEmployeeProfile?.status === 'ACTIVE';
    }

    return true;
};

