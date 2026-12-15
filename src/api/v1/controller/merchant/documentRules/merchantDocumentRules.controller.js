import responseHelper from '../../../helper/response.helper.js';
import {
    createMerchantDocumentRuleHelper,
    deleteMerchantDocumentRuleHelper,
    getAllMerchantDocumentRulesHelper,
    getMerchantDocumentRuleDetailsHelper,
    updateMerchantDocumentRuleHelper,
    updateMerchantDocumentRuleStatusHelper,
} from '../../../helper/merchant/documentRules/merchantDocumentRules.helper.js';
import {
    merchantDocumentRuleNotFoundMessage,
} from '../../../constants/merchantDocumentMessage.constant.js';

const getMerchantId = (req) => req.merchantId || null;

export const getAllMerchantDocumentRules = async (req, res) => {
    try {
        const result = await getAllMerchantDocumentRulesHelper(req.query, getMerchantId(req));

        if (!result.status) {
            return responseHelper.badRequest(res, result.message, result.data);
        }

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error);
    }
};

export const getMerchantDocumentRuleDetails = async (req, res) => {
    try {
        const id = req.params.id || req.query.id || req.query.ruleId;
        const result = await getMerchantDocumentRuleDetailsHelper(id, getMerchantId(req));

        if (!result.status) {
            if (result.message === merchantDocumentRuleNotFoundMessage) {
                return responseHelper.notFound(res, result.message);
            }

            return responseHelper.badRequest(res, result.message, result.data);
        }

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error);
    }
};

export const createMerchantDocumentRule = async (req, res) => {
    try {
        const result = await createMerchantDocumentRuleHelper(req.body, req.user, getMerchantId(req));

        if (!result.status) {
            return responseHelper.badRequest(res, result.message, result.data);
        }

        return responseHelper.created(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error);
    }
};

export const updateMerchantDocumentRule = async (req, res) => {
    try {
        const id = req.params.id || req.body.ruleId || req.body.id;
        const result = await updateMerchantDocumentRuleHelper(id, req.body, req.user, getMerchantId(req));

        if (!result.status) {
            if (result.message === merchantDocumentRuleNotFoundMessage) {
                return responseHelper.notFound(res, result.message);
            }

            return responseHelper.badRequest(res, result.message, result.data);
        }

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error);
    }
};

export const updateMerchantDocumentRuleStatus = async (req, res) => {
    try {
        const id = req.params.id || req.body.ruleId || req.body.id;
        const isActive = typeof req.body.isActive === 'boolean'
            ? req.body.isActive
            : String(req.body.isActive || '').toLowerCase() === 'true'
                ? true
                : String(req.body.isActive || '').toLowerCase() === 'false'
                    ? false
                    : undefined;

        const result = await updateMerchantDocumentRuleStatusHelper(id, isActive, req.user, getMerchantId(req));

        if (!result.status) {
            if (result.message === merchantDocumentRuleNotFoundMessage) {
                return responseHelper.notFound(res, result.message);
            }

            return responseHelper.badRequest(res, result.message, result.data);
        }

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error);
    }
};

export const deleteMerchantDocumentRule = async (req, res) => {
    try {
        const id = req.params.id || req.body.ruleId || req.body.id;
        const result = await deleteMerchantDocumentRuleHelper(id, req.user, getMerchantId(req));

        if (!result.status) {
            if (result.message === merchantDocumentRuleNotFoundMessage) {
                return responseHelper.notFound(res, result.message);
            }

            return responseHelper.badRequest(res, result.message, result.data);
        }

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error);
    }
};

