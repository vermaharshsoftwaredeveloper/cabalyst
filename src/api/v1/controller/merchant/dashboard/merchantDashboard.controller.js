import responseHelper from '../../../helper/response.helper.js';
import {
    getMerchantDashboardOverviewHelper,
    getMerchantFeatureOverviewHelper,
} from '../../../helper/merchant/dashboard/merchantDashboard.helper.js';

export const overview = async (req, res) => {
    try {
        const result = await getMerchantDashboardOverviewHelper(req.merchantId);

        if (!result.status) {
            return responseHelper.notFound(res, result.message);
        }

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        console.error('merchant dashboard overview controller error:', error);
        return responseHelper.unknownError(res, error.message);
    }
};

export const features = async (req, res) => {
    try {
        const result = await getMerchantFeatureOverviewHelper(req.merchantId);

        if (!result.status) {
            return responseHelper.notFound(res, result.message);
        }

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        console.error('merchant dashboard features controller error:', error);
        return responseHelper.unknownError(res, error.message);
    }
};
