import { buildAuthContext } from '../helper/rbac/rbac.helper.js';
import responseHelper from '../helper/response.helper.js';

const defaultDeniedMessage = 'Forbidden: You do not have permission to access this resource.';
const getAuthContext = (req) => req.authContext || buildAuthContext(req.user);

const resolveResource = async (loader, req) => {
    if (typeof loader === 'function') {
        return loader(req);
    }

    return loader;
};

export const requireOwnership = ({ loadResource, canAccess, denyMessage = defaultDeniedMessage }) => {
    return async (req, res, next) => {
        if (!req.user) {
            return responseHelper.unauthorized(res, 'Unauthorized');
        }

        const authContext = getAuthContext(req);

        if (authContext.canBypassPermissions) {
            return next();
        }

        const resource = await resolveResource(loadResource, req);
        const isAllowed = canAccess({
            user: req.user,
            authContext,
            resource,
            req,
        });

        if (isAllowed) {
            return next();
        }

        return responseHelper.forbidden(res, denyMessage);
    };
};
