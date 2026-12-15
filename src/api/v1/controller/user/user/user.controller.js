

import {
    getProfileHelper,softDeleteUserHelper,recoverUserHelper,
} from '../../../helper/user/user/user.helper.js';

// import responseHelper from '../../helpers/response.helper.js';
import { success, badRequest, notFound, unknownError, forbidden } from '../../../helper/response.helper.js';

const MANAGE_USER_ROLES = new Set(['ADMIN', 'SUPER_ADMIN', 'STAFF']);

const canManageTargetUser = (req, targetUserId) => {
    const requesterId = req.user?.uid || req.userId || null;
    const requesterRole = String(req.user?.userRole || req.userRole || '').toUpperCase();

    return (
        requesterId === targetUserId ||
        MANAGE_USER_ROLES.has(requesterRole) ||
        Boolean(req.user?.isSuperAdmin)
    );
};

export const getProfile = async (req, res) => {
    try {
        const result = await getProfileHelper(req.user);

        if (!result.status) {
            if (result.message === 'User not found.') {
                return notFound(res, result.message);
            }

            return badRequest(res, result.message, result.data);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error('getProfile controller error :', error);
        return unknownError(res, error.message);
    }
};

export const softDeleteUser = async (req, res) => {
    try {
        const targetUserId = req.params.uid;

        if (!canManageTargetUser(req, targetUserId)) {
            return forbidden(res, 'You can only manage your own account.');
        }

        const result = await softDeleteUserHelper(targetUserId);

        if (!result.status) {
            if (result.message === 'User ID (uid) is required.') {
                return badRequest(res, result.message, result.data);
            }

            if (result.message === 'User not found.') {
                return notFound(res, result.message);
            }

            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error('softDeleteUser controller error :', error);
        return unknownError(res, error.message);
    }
};

export const recoverUser = async (req, res) => {
    try {
        const targetUserId = req.params.uid;

        if (!canManageTargetUser(req, targetUserId)) {
            return forbidden(res, 'You can only manage your own account.');
        }

        const result = await recoverUserHelper(targetUserId);

        if (!result.status) {
            if (
                result.message === 'User ID (uid) is required.' ||
                result.message === 'User account is not marked for deletion.'
            ) {
                return badRequest(res, result.message, result.data);
            }

            if (result.message === 'User not found.') {
                return notFound(res, result.message);
            }

            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error('recoverUser controller error :', error);
        return unknownError(res, error.message);
    }
};
