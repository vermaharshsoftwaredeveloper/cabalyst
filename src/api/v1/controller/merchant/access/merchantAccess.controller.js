import responseHelper from '../../../helper/response.helper.js';
import {
    createMerchantAccessGrantHelper,
    getMerchantAccessAuditLogByIdHelper,
    getMerchantAccessGrantByIdHelper,
    listMerchantAccessAuditLogsHelper,
    listMerchantAccessGrantsHelper,
    revokeMerchantAccessGrantHelper,
    updateMerchantAccessGrantHelper,
} from '../../../helper/merchant/access/merchantAccessGrant.helper.js';
import {
    merchantAccessAuditLogNotFoundMessage,
    merchantAccessGrantNotFoundMessage,
} from '../../../constants/merchantPortalMessage.constant.js';

const handleResult = (res, result) => {
    if (!result.status) {
        if (
            result.message === merchantAccessGrantNotFoundMessage ||
            result.message === merchantAccessAuditLogNotFoundMessage
        ) {
            return responseHelper.notFound(res, result.message);
        }

        return responseHelper.badRequest(res, result.message, result.data);
    }

    return null;
};

export const listMerchantAccessGrants = async (req, res) => {
    try {
        const result = await listMerchantAccessGrantsHelper(req.query, req.merchantId || null);
        const failure = handleResult(res, result);
        if (failure) return failure;

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        console.error('merchant access grant list controller error:', error);
        return responseHelper.unknownError(res, error.message);
    }
};

export const getMerchantAccessGrantById = async (req, res) => {
    try {
        const result = await getMerchantAccessGrantByIdHelper(req.params.id, req.merchantId || null);
        const failure = handleResult(res, result);
        if (failure) return failure;

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        console.error('merchant access grant detail controller error:', error);
        return responseHelper.unknownError(res, error.message);
    }
};

export const createMerchantAccessGrant = async (req, res) => {
    try {
        const result = await createMerchantAccessGrantHelper(req.body, req.user, req.merchantId || null);
        const failure = handleResult(res, result);
        if (failure) return failure;

        return responseHelper.created(res, result.message, result.data);
    } catch (error) {
        console.error('merchant access grant create controller error:', error);
        return responseHelper.unknownError(res, error.message);
    }
};

export const updateMerchantAccessGrant = async (req, res) => {
    try {
        const result = await updateMerchantAccessGrantHelper(req.params.id, req.body, req.user, req.merchantId || null);
        const failure = handleResult(res, result);
        if (failure) return failure;

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        console.error('merchant access grant update controller error:', error);
        return responseHelper.unknownError(res, error.message);
    }
};

export const revokeMerchantAccessGrant = async (req, res) => {
    try {
        const result = await revokeMerchantAccessGrantHelper(req.params.id, req.user, req.merchantId || null);
        const failure = handleResult(res, result);
        if (failure) return failure;

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        console.error('merchant access grant revoke controller error:', error);
        return responseHelper.unknownError(res, error.message);
    }
};

export const listMerchantAccessAuditLogs = async (req, res) => {
    try {
        const result = await listMerchantAccessAuditLogsHelper(req.query, req.merchantId || null);
        const failure = handleResult(res, result);
        if (failure) return failure;

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        console.error('merchant access audit list controller error:', error);
        return responseHelper.unknownError(res, error.message);
    }
};

export const getMerchantAccessAuditLogById = async (req, res) => {
    try {
        const result = await getMerchantAccessAuditLogByIdHelper(req.params.id, req.merchantId || null);
        const failure = handleResult(res, result);
        if (failure) return failure;

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        console.error('merchant access audit detail controller error:', error);
        return responseHelper.unknownError(res, error.message);
    }
};
