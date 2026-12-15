import responseHelper from '../../../helper/response.helper.js';
import {
    forgotAdminPasswordHelper,
    verifyAdminOtpHelper,
    resetAdminPasswordHelper,
} from '../../../helper/admin/auth/adminAuth.helper.js';
import { signinEmailHelper } from '../../../helper/user/auth/auth.helper.js';

const { success, badRequest, unknownError, unauthorized, forbidden } = responseHelper;

export const signinAdminEmail = async (req, res) => {
    try {
        const payload = { ...req.body, portal: 'ADMIN' };
        const result = await signinEmailHelper(payload, req);

        if (!result.status) {
            if (result.error === 'RoleConflictError' || result.message?.startsWith('Access denied:')) {
                return forbidden(res, result.message, result.error || 'RoleConflictError', result.data);
            }

            if (result.message === 'Invalid credentials' || result.message === 'User not found or not registered with password') {
                return unauthorized(res, 'Invalid credentials');
            }

            if (result.message === 'email & password required') {
                return badRequest(res, result.message);
            }

            return forbidden(res, result.message, 'AdminAuthError', result.data);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error('admin signinAdminEmail controller error:', error);
        return unknownError(res, error.message);
    }
};

export const forgotPassword = async (req, res) => {
    try {
        const result = await forgotAdminPasswordHelper(req.body);

        if (!result.status) {
            return badRequest(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error('admin forgotPassword controller error:', error);
        return unknownError(res, error.message);
    }
};

export const verifyOtp = async (req, res) => {
    try {
        const result = await verifyAdminOtpHelper(req.body);

        if (!result.status) {
            return badRequest(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error('admin verifyOtp controller error:', error);
        return unknownError(res, error.message);
    }
};

export const resetPassword = async (req, res) => {
    try {
        const result = await resetAdminPasswordHelper(req.body);

        if (!result.status) {
            return badRequest(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error('admin resetPassword controller error:', error);
        return unknownError(res, error.message);
    }
};
