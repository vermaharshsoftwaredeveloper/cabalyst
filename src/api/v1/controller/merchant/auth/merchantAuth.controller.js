import responseHelper from '../../../helper/response.helper.js';
import {
    buildMerchantAuthResponseData,
    signinMerchantEmailHelper,
    signOutMerchantHelper,
    registerMerchantHelper,
    updateMerchantProfileHelper,
    changeMerchantPasswordHelper,
    forgotMerchantPasswordHelper,
    verifyMerchantOtpHelper,
    resetMerchantPasswordHelper,
} from '../../../helper/merchant/auth/merchantAuth.helper.js';
import {
    merchantAuthEmailInvalidMessage,
    merchantAuthEmailPasswordRequiredMessage,
    merchantAuthInvalidCredentialsMessage,
    merchantAuthMerchantContextRequiredMessage,
    merchantAuthMerchantInactiveMessage,
    merchantAuthMerchantMismatchMessage,
    merchantProfileNotFoundMessage,
    merchantProfileUpdateRequiredMessage,
    merchantProfileUpdatedSuccessMessage,
} from '../../../constants/merchantPortalMessage.constant.js';
import {
    merchantEmailAlreadyExistsMessage,
    merchantNotFoundMessage,
    merchantPhoneAlreadyExistsMessage,
} from '../../../constants/merchantMessage.constant.js';

export const register = async (req, res) => {
    try {
        const result = await registerMerchantHelper(req.body, req);
        if (!result.status) {
            return responseHelper.badRequest(res, result.message, result.data);
        }
        return responseHelper.created(res, result.message, result.data);
    } catch (error) {
        console.error('merchant register controller error:', error);
        return responseHelper.unknownError(res, error.message);
    }
};

export const signinEmail = async (req, res) => {
    try {
        const result = await signinMerchantEmailHelper(req.body, req);

        if (!result.status) {
            if (
                result.message === 'Merchant email and password are required.' ||
                result.message === 'Invalid email address'
            ) {
                return responseHelper.badRequest(res, result.message);
            }

            if (
                result.message === 'Invalid merchant credentials.' ||
                result.message === 'Merchant account is inactive or blocked.' ||
                result.message === 'Merchant account does not match the requested tenant.' ||
                result.message === merchantAuthMerchantContextRequiredMessage ||
                result.error === 'RoleConflictError' ||
                result.message?.startsWith('Access denied:')
            ) {
                return responseHelper.forbidden(res, result.message, result.error || 'RoleConflictError', result.data);
            }

            return responseHelper.unknownError(res, result.message);
        }

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        console.error('merchant signinEmail controller error:', error);
        return responseHelper.unknownError(res, error.message);
    }
};

export const signOut = async (req, res) => {
    try {
        const result = await signOutMerchantHelper(req.headers['authorization']);

        if (!result.status) {
            if (result.message === 'Authorization token not found.') {
                return responseHelper.unauthorized(res, result.message);
            }

            return responseHelper.unknownError(res, result.message);
        }

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        console.error('merchant signOut controller error:', error);
        return responseHelper.unknownError(res, error.message);
    }
};

export const me = async (req, res) => {
    try {
        const authResponse = await buildMerchantAuthResponseData(req.user, null, {
            includeToken: false,
            merchant: req.merchant,
        });

        const displayId = authResponse.displayId || authResponse.merchant?.displayId || req.merchant?.displayId || null;

        return responseHelper.success(res, 'Merchant profile fetched successfully.', {
            displayId,
            ...authResponse,
        });
    } catch (error) {
        console.error('merchant me controller error:', error);
        return responseHelper.unknownError(res, error.message);
    }
};

export const updateMe = async (req, res) => {
    try {
        const result = await updateMerchantProfileHelper(req, req.merchantId || null, req.user?.uid || req.userId || null);

        if (!result.status) {
            if (
                result.message === merchantProfileUpdateRequiredMessage ||
                result.message === merchantAuthEmailInvalidMessage
            ) {
                return responseHelper.badRequest(res, result.message, result.data);
            }

            if (
                result.message === merchantEmailAlreadyExistsMessage ||
                result.message === merchantPhoneAlreadyExistsMessage
            ) {
                return responseHelper.conflict(res, result.message);
            }

            if (
                result.message === merchantProfileNotFoundMessage ||
                result.message === merchantNotFoundMessage
            ) {
                return responseHelper.notFound(res, result.message);
            }

            return responseHelper.badRequest(res, result.message, result.data);
        }

        return responseHelper.success(res, merchantProfileUpdatedSuccessMessage, result.data);
    } catch (error) {
        console.error('merchant update me controller error:', error);
        return responseHelper.unknownError(res, error.message);
    }
};

export const changePassword = async (req, res) => {
    try {
        const userId = req.user?.uid || req.userId || null;
        const merchantId = req.merchantId || null;

        if (!userId) {
            return responseHelper.unauthorized(res, 'Unauthorized');
        }

        const result = await changeMerchantPasswordHelper(userId, merchantId, req.body);

        if (!result.status) {
            if (result.message === 'Validation failed.') {
                return responseHelper.badRequest(res, result.message, result.data);
            }
            if (result.message === 'Invalid current password.' || result.message === 'New password cannot be the same as current password.') {
                return responseHelper.badRequest(res, result.message);
            }
            return responseHelper.badRequest(res, result.message);
        }

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        console.error('merchant changePassword controller error:', error);
        return responseHelper.unknownError(res, error.message);
    }
};

export const forgotPassword = async (req, res) => {
    try {
        const result = await forgotMerchantPasswordHelper(req.body);

        if (!result.status) {
            return responseHelper.badRequest(res, result.message);
        }

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        console.error('merchant forgotPassword controller error:', error);
        return responseHelper.unknownError(res, error.message);
    }
};

export const verifyOtp = async (req, res) => {
    try {
        const result = await verifyMerchantOtpHelper(req.body);

        if (!result.status) {
            return responseHelper.badRequest(res, result.message);
        }

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        console.error('merchant verifyOtp controller error:', error);
        return responseHelper.unknownError(res, error.message);
    }
};

export const resetPassword = async (req, res) => {
    try {
        const result = await resetMerchantPasswordHelper(req.body);

        if (!result.status) {
            return responseHelper.badRequest(res, result.message);
        }

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        console.error('merchant resetPassword controller error:', error);
        return responseHelper.unknownError(res, error.message);
    }
};
