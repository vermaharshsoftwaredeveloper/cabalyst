import responseHelper from "../../../../helper/response.helper.js";
import {
    changeBannerStatusHelper,
    createBannerHelper,
    deleteBannerHelper,
    getAllBannersHelper,
    getBannerDetailsHelper,
    updateBannerHelper
} from "../../../../helper/merchant/promotional/banner/banner.helper.js";
import { invalidBannerIdMessage } from "../../../../constants/adminMessage.constant.js";

export const createBanner = async (req, res) => {
    try {
        const result = await createBannerHelper(req.body, req.userId || null, req.merchantId || null);
        if (!result.status) return responseHelper.badRequest(res, result.message);
        return responseHelper.created(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};

export const getAllBanners = async (req, res) => {
    try {
        const result = await getAllBannersHelper(req.query, req.merchantId || null);
        if (!result.status) return responseHelper.badRequest(res, result.message);
        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};

export const getBannerDetails = async (req, res) => {
    try {
        const { id } = req.query;
        if (!id) return responseHelper.badRequest(res, invalidBannerIdMessage);

        const result = await getBannerDetailsHelper(id, req.merchantId || null);
        if (!result.status) return responseHelper.notFound(res, result.message);
        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};

export const updateBanner = async (req, res) => {
    try {
        const { id } = req.body;
        if (!id) return responseHelper.badRequest(res, invalidBannerIdMessage);

        const result = await updateBannerHelper(id, req.body, req.userId || null, req.merchantId || null);
        if (!result.status) return responseHelper.badRequest(res, result.message);
        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};

export const changeBannerStatus = async (req, res) => {
    try {
        const { id } = req.body;
        if (!id) return responseHelper.badRequest(res, invalidBannerIdMessage);

        const result = await changeBannerStatusHelper(id, req.body, req.userId || null, req.merchantId || null);
        if (!result.status) return responseHelper.badRequest(res, result.message);
        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};

export const deleteBanner = async (req, res) => {
    try {
        const { id } = req.body;
        if (!id) return responseHelper.badRequest(res, invalidBannerIdMessage);

        const result = await deleteBannerHelper(id, req.userId || null, req.merchantId || null);
        if (!result.status) return responseHelper.badRequest(res, result.message);
        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};
