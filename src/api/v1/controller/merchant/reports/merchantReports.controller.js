import responseHelper from '../../../helper/response.helper.js';
import {
    getRevenueReportHelper,
    getTripsReportHelper,
    getPromocodesReportHelper,
    getReferralsReportHelper,
    getDriversReportHelper,
    getCancelledReportHelper,
} from '../../../helper/merchant/reports/merchantReports.helper.js';

export const getRevenueReport = async (req, res) => {
    try {
        const result = await getRevenueReportHelper(req.merchantId, req.query);
        if (!result.status) return responseHelper.badRequest(res, result.message);
        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        console.error('getRevenueReport error:', error);
        return responseHelper.unknownError(res, error.message);
    }
};

export const getTripsReport = async (req, res) => {
    try {
        const result = await getTripsReportHelper(req.merchantId, req.query);
        if (!result.status) return responseHelper.badRequest(res, result.message);
        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        console.error('getTripsReport error:', error);
        return responseHelper.unknownError(res, error.message);
    }
};

export const getPromocodesReport = async (req, res) => {
    try {
        const result = await getPromocodesReportHelper(req.merchantId, req.query);
        if (!result.status) return responseHelper.badRequest(res, result.message);
        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        console.error('getPromocodesReport error:', error);
        return responseHelper.unknownError(res, error.message);
    }
};

export const getReferralsReport = async (req, res) => {
    try {
        const result = await getReferralsReportHelper(req.merchantId, req.query);
        if (!result.status) return responseHelper.badRequest(res, result.message);
        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        console.error('getReferralsReport error:', error);
        return responseHelper.unknownError(res, error.message);
    }
};

export const getDriversReport = async (req, res) => {
    try {
        const result = await getDriversReportHelper(req.merchantId, req.query);
        if (!result.status) return responseHelper.badRequest(res, result.message);
        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        console.error('getDriversReport error:', error);
        return responseHelper.unknownError(res, error.message);
    }
};

export const getCancelledReport = async (req, res) => {
    try {
        const result = await getCancelledReportHelper(req.merchantId, req.query);
        if (!result.status) return responseHelper.badRequest(res, result.message);
        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        console.error('getCancelledReport error:', error);
        return responseHelper.unknownError(res, error.message);
    }
};

export const exportReport = async (req, res) => {
    try {
        const { tab } = req.query;
        let result;

        switch (tab) {
            case 'revenue':
                result = await getRevenueReportHelper(req.merchantId, { ...req.query, limit: 10000 });
                break;
            case 'trips':
                result = await getTripsReportHelper(req.merchantId, req.query);
                break;
            case 'promocodes':
                result = await getPromocodesReportHelper(req.merchantId, { ...req.query, limit: 10000 });
                break;
            case 'referrals':
                result = await getReferralsReportHelper(req.merchantId, req.query);
                break;
            case 'drivers':
                result = await getDriversReportHelper(req.merchantId, { ...req.query, limit: 10000 });
                break;
            case 'cancelled':
                result = await getCancelledReportHelper(req.merchantId, { ...req.query, limit: 10000 });
                break;
            default:
                return responseHelper.badRequest(res, 'Invalid tab. Use: revenue, trips, promocodes, referrals, drivers, cancelled');
        }

        if (!result.status) return responseHelper.badRequest(res, result.message);
        return responseHelper.success(res, `Export data for "${tab}" report fetched successfully`, result.data);
    } catch (error) {
        console.error('exportReport error:', error);
        return responseHelper.unknownError(res, error.message);
    }
};
