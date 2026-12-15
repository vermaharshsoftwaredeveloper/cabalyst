import responseHelper from "../../../../helper/response.helper.js";
import {
    createCouponHelper,
    listCouponsHelper,
    getCouponHistoryListHelper,
    getCouponDetailsHelper,
    updateCouponHelper,
    deleteCouponHelper,
    getMyCouponsHelper,
} from "../../../../helper/merchant/promotional/coupon/coupon.helper.js";

export const createCoupon = async (req, res) => {
    try {
        const result = await createCouponHelper(req.body, req.userId || null, req.merchantId || null);
        if (!result.status) return responseHelper.badRequest(res, result.message);
        return responseHelper.created(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};

export const listCoupons = async (req, res) => {
    try {
        const result = await listCouponsHelper(req.query, req.merchantId || null);
        if (!result.status) return responseHelper.badRequest(res, result.message);
        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};

export const getCouponHistoryList = async (req, res) => {
    try {
        const result = await getCouponHistoryListHelper(req.query, req.merchantId || null);
        if (!result.status) return responseHelper.badRequest(res, result.message);
        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};

export const getCouponDetails = async (req, res) => {
    try {
        const { id } = req.params;
        const result = await getCouponDetailsHelper(id, req.merchantId || null);
        if (!result.status) return responseHelper.badRequest(res, result.message);
        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};

export const updateCoupon = async (req, res) => {
    try {
        const { id } = req.params;
        const result = await updateCouponHelper(id, req.body, req.userId || null, req.merchantId || null);
        if (!result.status) return responseHelper.badRequest(res, result.message);
        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};

export const deleteCoupon = async (req, res) => {
    try {
        const { id } = req.params;
        const result = await deleteCouponHelper(id, req.userId || null, req.merchantId || null);
        if (!result.status) return responseHelper.badRequest(res, result.message);
        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};

export const getMyCoupons = async (req, res) => {
    try {
        const { passengerId } = req.params;
        const result = await getMyCouponsHelper(passengerId, req.merchantId || null);
        if (!result.status) return responseHelper.badRequest(res, result.message);
        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};
