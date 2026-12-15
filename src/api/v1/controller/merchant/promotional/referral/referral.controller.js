import responseHelper from "../../../../helper/response.helper.js";
import {
    getReferralSettingsHelper,
    getReferralUsageHistoryHelper,
    updateReferralSettingsHelper
} from "../../../../helper/merchant/promotional/referral/referral.helper.js";

export const getReferralSettings = async (req, res) => {
    try {
        const result = await getReferralSettingsHelper(req.merchantId || null);
        if (!result.status) return responseHelper.badRequest(res, result.message);
        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};

export const updateReferralSettings = async (req, res) => {
    try {
        const result = await updateReferralSettingsHelper(req.body, req.userId || null, req.merchantId || null);
        if (!result.status) return responseHelper.badRequest(res, result.message);
        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};

export const getReferralUsageHistory = async (req, res) => {
    try {
        const result = await getReferralUsageHistoryHelper(req.query, req.merchantId || null);
        if (!result.status) return responseHelper.badRequest(res, result.message);
        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};
