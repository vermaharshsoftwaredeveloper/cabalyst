import { badRequest, success, unknownError } from '../../../helper/response.helper.js';
import {
    getCommissionRevenueConfig,
    getPlatformFeeGstRevenueConfig,
    getRevenueOverview,
    updateCommissionRevenueConfig,
    updatePlatformFeeGstRevenueConfig,
} from '../../../helper/admin/revenue/revenue.helper.js';

export async function getRevenue(req, res) {
    try {
        const { status, message, data } = await getRevenueOverview();
        return status ? success(res, message, data) : badRequest(res, message, data);
    } catch (error) {
        return unknownError(res, error);
    }
}

export async function getRevenueCommission(req, res) {
    try {
        const { status, message, data } = await getCommissionRevenueConfig();
        return status ? success(res, message, data) : badRequest(res, message, data);
    } catch (error) {
        return unknownError(res, error);
    }
}

export async function updateRevenueCommission(req, res) {
    try {
        const { status, message, data } = await updateCommissionRevenueConfig(req, req.userId || null);
        return status ? success(res, message, data) : badRequest(res, message, data);
    } catch (error) {
        return unknownError(res, error);
    }
}

export async function getPlatformFeeGst(req, res) {
    try {
        const { status, message, data } = await getPlatformFeeGstRevenueConfig();
        return status ? success(res, message, data) : badRequest(res, message, data);
    } catch (error) {
        return unknownError(res, error);
    }
}

export async function updatePlatformFeeGst(req, res) {
    try {
        const { status, message, data } = await updatePlatformFeeGstRevenueConfig(req, req.userId || null);
        return status ? success(res, message, data) : badRequest(res, message, data);
    } catch (error) {
        return unknownError(res, error);
    }
}
