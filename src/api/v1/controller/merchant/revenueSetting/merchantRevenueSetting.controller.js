import {
    getMerchantRevenueSettingHelper,
    updateMerchantRevenueSettingHelper,
} from '../../../helper/merchant/revenueSetting/merchantRevenueSetting.helper.js';

export const getMerchantRevenueSetting = async (req, res) => {
    try {
        const merchantId = req.merchantId || req.merchant?.merchantId || req.user?.merchantId;
        const result = await getMerchantRevenueSettingHelper(merchantId);
        return res.status(result.status ? 200 : 400).json(result);
    } catch (error) {
        return res.status(500).json({
            status: false,
            message: error.message || 'Internal server error',
        });
    }
};

export const updateMerchantRevenueSetting = async (req, res) => {
    try {
        const merchantId = req.merchantId || req.merchant?.merchantId || req.user?.merchantId;
        const result = await updateMerchantRevenueSettingHelper(merchantId, req.body);
        return res.status(result.status ? 200 : 400).json(result);
    } catch (error) {
        return res.status(500).json({
            status: false,
            message: error.message || 'Internal server error',
        });
    }
};
