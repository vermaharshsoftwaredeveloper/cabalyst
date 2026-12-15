import { buildAuthContext, hasPermission, normalizeActionName } from '../helper/rbac/rbac.helper.js';
import responseHelper from '../helper/response.helper.js';

const defaultDenyMessage = 'Forbidden: You do not have the required permissions for this action.';

const methodToAction = {
    GET: 'read',
    HEAD: 'read',
    POST: 'create',
    PUT: 'update',
    PATCH: 'update',
    DELETE: 'delete',
};

const pathActionRules = [
    { pattern: /\/approve(\/|$)/i, action: 'approve' },
    { pattern: /\/reject(\/|$)/i, action: 'reject' },
    { pattern: /\/assign(\/|$)/i, action: 'assign' },
    { pattern: /\/export(\/|$)/i, action: 'export' },
    { pattern: /\/manage(\/|$)/i, action: 'manage' },
    { pattern: /\/restore(\/|$)/i, action: 'update' },
    { pattern: /\/clone(\/|$)/i, action: 'create' },
    { pattern: /\/reupload(\/|$)/i, action: 'update' },
    { pattern: /\/resubmit(\/|$)/i, action: 'update' },
    { pattern: /\/request-reupload(\/|$)/i, action: 'update' },
    { pattern: /\/block(\/|$)/i, action: 'update' },
    { pattern: /\/unblock(\/|$)/i, action: 'update' },
    { pattern: /\/activate(\/|$)/i, action: 'update' },
    { pattern: /\/deactivate(\/|$)/i, action: 'update' },
    { pattern: /\/status(\/|$)/i, action: 'update' },
    { pattern: /\/toggle(\/|$)/i, action: 'update' },
    { pattern: /\/run(\/|$)/i, action: 'manage' },
];

const resolveRouteAction = (req) => {
    const path = String(req.path || req.originalUrl || '').toLowerCase();

    for (const rule of pathActionRules) {
        if (rule.pattern.test(path)) {
            return normalizeActionName(rule.action);
        }
    }

    return normalizeActionName(methodToAction[String(req.method || '').toUpperCase()] || 'read');
};

export const requireModulePermission = (moduleName, options = {}) => {
    const denyMessage = options.message || defaultDenyMessage;
    const actionResolver =
        typeof options.actionResolver === 'function' ? options.actionResolver : resolveRouteAction;

    return (req, res, next) => {
        if (!req.user) {
            return responseHelper.unauthorized(res, 'Unauthorized');
        }

        const authContext = req.authContext || buildAuthContext(req.user);

        if (authContext.canBypassPermissions) {
            return next();
        }

        const actionName = actionResolver(req);

        if (hasPermission(authContext, moduleName, actionName)) {
            return next();
        }

        return responseHelper.forbidden(res, denyMessage);
    };
};

export { resolveRouteAction };
