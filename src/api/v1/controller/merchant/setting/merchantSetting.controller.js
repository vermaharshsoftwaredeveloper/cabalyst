import responseHelper from '../../../helper/response.helper.js';
import {
    getMerchantSettingsHelper,
    updateMerchantSettingsHelper,
} from '../../../helper/merchant/setting/merchantSetting.helper.js';

export const getMerchantSettings = async (req, res) => {
    try {
        const result = await getMerchantSettingsHelper(req.merchantId || null);

        if (!result.status) {
            return responseHelper.badRequest(res, result.message);
        }

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        console.error('getMerchantSettings controller error:', error);
        return responseHelper.unknownError(res, error.message);
    }
};

export const updateMerchantSettings = async (req, res) => {
    try {
        const result = await updateMerchantSettingsHelper(
            req.merchantId || null,
            req.body,
            req.user || req.userId || null
        );

        if (!result.status) {
            return responseHelper.badRequest(res, result.message);
        }

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        console.error('updateMerchantSettings controller error:', error);
        return responseHelper.unknownError(res, error.message);
    }
};
