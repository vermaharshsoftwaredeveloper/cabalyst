import { buildAuthContext, hasPermission, isActiveAccount } from '../helper/rbac/rbac.helper.js';
import responseHelper from '../helper/response.helper.js';

const permissionDeniedMessage = 'Forbidden: You do not have the required permissions for this action.';
const getAuthContext = (req) => req.authContext || buildAuthContext(req.user);
const isAllowedAuthRole = (authContext, allowedRoles = []) => {
    const normalizedAllowedRoles = Array.isArray(allowedRoles) ? allowedRoles : [allowedRoles];
    return normalizedAllowedRoles.some(
        (allowedRole) => String(allowedRole).trim().toUpperCase() === authContext.internalRole,
    );
};

export const requireAnyRole = (allowedRoles = []) => {
    const normalizedAllowedRoles = (Array.isArray(allowedRoles) ? allowedRoles : [allowedRoles])
        .map((r) => String(r).trim().toUpperCase());

    return (req, res, next) => {
        if (!req.user) {
            return responseHelper.unauthorized(res, 'Unauthorized');
        }

        const authContext = getAuthContext(req);
        const currentRole = authContext.internalRole;

        // If the route strictly requires DRIVER:
        if (normalizedAllowedRoles.includes('DRIVER') && !normalizedAllowedRoles.some((r) => ['ADMIN', 'SUPER_ADMIN'].includes(r))) {
            if (currentRole === 'DRIVER') {
                return next();
            }
            if (['SUPER_ADMIN', 'ADMIN', 'STAFF'].includes(currentRole)) {
                return responseHelper.forbidden(
                    res,
                    'Access forbidden: Platform Admin accounts cannot call Driver APIs. Please use the Admin Panel.',
                    'RoleConflictError',
                    { userRole: currentRole, attemptedResource: 'DRIVER_API', allowedResource: 'ADMIN_API' }
                );
            }
            if (currentRole.startsWith('MERCHANT_') || currentRole === 'MERCHANT') {
                return responseHelper.forbidden(
                    res,
                    'Access forbidden: Merchant accounts cannot call Driver APIs directly. Please use the Merchant Portal.',
                    'RoleConflictError',
                    { userRole: currentRole, attemptedResource: 'DRIVER_API', allowedResource: 'MERCHANT_API' }
                );
            }
            return responseHelper.forbidden(
                res,
                'Access forbidden: Customer accounts cannot access Driver APIs.',
                'RoleConflictError',
                { userRole: currentRole, attemptedResource: 'DRIVER_API' }
            );
        }

        // For Admin routes:
        const isAdminRoute = normalizedAllowedRoles.some((r) => ['ADMIN', 'SUPER_ADMIN', 'STAFF'].includes(r));
        if (isAdminRoute) {
            if (['ADMIN', 'SUPER_ADMIN', 'STAFF'].includes(currentRole)) {
                return next();
            }
            if (currentRole.startsWith('MERCHANT_') || currentRole === 'MERCHANT') {
                return responseHelper.forbidden(
                    res,
                    'Access forbidden: Merchant accounts cannot access Admin resources. Please use the Merchant Portal.',
                    'RoleConflictError',
                    { userRole: currentRole, attemptedResource: 'ADMIN_API', allowedResource: 'MERCHANT_API' }
                );
            }
            if (['PASSENGER', 'DRIVER', 'USER', 'RIDER'].includes(currentRole)) {
                return responseHelper.forbidden(
                    res,
                    'Access forbidden: Customer and Driver accounts cannot access Admin resources.',
                    'RoleConflictError',
                    { userRole: currentRole, attemptedResource: 'ADMIN_API' }
                );
            }
            return responseHelper.forbidden(
                res,
                `Access forbidden: Your account role (${currentRole}) does not have permission to access Admin resources.`,
                'RoleConflictError',
                { userRole: currentRole, allowedRoles: normalizedAllowedRoles }
            );
        }

        if (authContext.canBypassPermissions) {
            return next();
        }

        if (isAllowedAuthRole(authContext, normalizedAllowedRoles)) {
            return next();
        }

        return responseHelper.forbidden(
            res,
            `Access forbidden: Your account role (${currentRole}) does not have permission to access this resource.`,
            'RoleConflictError',
            {
                userRole: currentRole,
                allowedRoles: normalizedAllowedRoles,
            }
        );
    };
};

export const requirePermission = (moduleName, actionName = 'read', options = {}) => {
    const allowRoles = options.allowRoles || ['SUPER_ADMIN'];
    const message = options.message || permissionDeniedMessage;

    return (req, res, next) => {
        if (!req.user) {
            return responseHelper.unauthorized(res, 'Unauthorized');
        }

        const authContext = getAuthContext(req);

        if (authContext.canBypassPermissions || isAllowedAuthRole(authContext, allowRoles)) {
            return next();
        }

        const currentRole = authContext.internalRole;
        if (currentRole.startsWith('MERCHANT_') || currentRole === 'MERCHANT') {
            return responseHelper.forbidden(
                res,
                'Access forbidden: Merchant accounts cannot access Admin resources. Please use the Merchant Portal.',
                'RoleConflictError',
                {
                    userRole: currentRole,
                    attemptedResource: 'ADMIN_API',
                    allowedResource: 'MERCHANT_API',
                }
            );
        }

        if (hasPermission(authContext, moduleName, actionName)) {
            return next();
        }

        return responseHelper.forbidden(res, message, 'PermissionDeniedError', {
            module: moduleName,
            action: actionName,
            userRole: currentRole,
        });
    };
};

export const requirePermissionSet = (requirements = [], options = {}) => {
    return (req, res, next) => {
        if (!req.user) {
            return responseHelper.unauthorized(res, 'Unauthorized');
        }

        const authContext = getAuthContext(req);
        const allowRoles = options.allowRoles || ['SUPER_ADMIN'];

        if (authContext.canBypassPermissions || isAllowedAuthRole(authContext, allowRoles)) {
            return next();
        }

        const allAllowed = requirements.every(({ module, action }) =>
            hasPermission(authContext, module, action),
        );

        if (allAllowed) {
            return next();
        }

        return responseHelper.forbidden(res, options.message || 'Forbidden: Missing one or more required permissions.');
    };
};

export const requireActiveAccount = (options = {}) => {
    const message = options.message || 'Forbidden: Account is inactive.';

    return (req, res, next) => {
        if (!req.user) {
            return responseHelper.unauthorized(res, 'Unauthorized');
        }

        const authContext = getAuthContext(req);

        if (authContext.isActiveAccount || isActiveAccount(req.user)) {
            return next();
        }

        return responseHelper.forbidden(res, message);
    };
};
