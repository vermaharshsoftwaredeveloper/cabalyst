import responseHelper from "../../../../helper/response.helper.js";
import {
    getRewardHistoryHelper,
    getRewardSettingsHelper,
    updateRewardSettingsHelper,
} from "../../../../helper/merchant/promotional/reward/reward.helper.js";

export const getRewardSettings = async (req, res) => {
    try {
        const result = await getRewardSettingsHelper(req.merchantId || null);
        if (!result.status) return responseHelper.badRequest(res, result.message);
        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};

export const updateRewardSettings = async (req, res) => {
    try {
        const result = await updateRewardSettingsHelper(req.body, req.userId || null, req.merchantId || null);
        if (!result.status) return responseHelper.badRequest(res, result.message);
        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};

export const getRewardHistory = async (req, res) => {
    try {
        const result = await getRewardHistoryHelper(req.query, req.merchantId || null);
        if (!result.status) return responseHelper.badRequest(res, result.message);
        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};
