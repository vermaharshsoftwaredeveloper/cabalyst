import responseHelper from "../../../../helper/response.helper.js";
import {
    changePromoCodeStatusHelper,
    createPromoCodeHelper,
    deletePromoCodeHelper,
    getAllPromoCodesHelper,
    getPromoCodeDetailsHelper,
    updatePromoCodeHelper
} from "../../../../helper/merchant/promotional/promocode/promocode.helper.js";
import { invalidPromoCodeIdMessage } from "../../../../constants/adminMessage.constant.js";

export const createPromoCode = async (req, res) => {
    try {
        const result = await createPromoCodeHelper(req.body, req.userId || null, req.merchantId || null);
        if (!result.status) return responseHelper.badRequest(res, result.message);
        return responseHelper.created(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};

export const getAllPromoCodes = async (req, res) => {
    try {
        const result = await getAllPromoCodesHelper(req.query, req.merchantId || null);
        if (!result.status) return responseHelper.badRequest(res, result.message);
        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};

export const getPromoCodeDetails = async (req, res) => {
    try {
        const { id } = req.query;
        if (!id) return responseHelper.badRequest(res, invalidPromoCodeIdMessage);

        const result = await getPromoCodeDetailsHelper(id, req.merchantId || null);
        if (!result.status) return responseHelper.notFound(res, result.message);
        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};

export const updatePromoCode = async (req, res) => {
    try {
        const { id } = req.body;
        if (!id) return responseHelper.badRequest(res, invalidPromoCodeIdMessage);

        const result = await updatePromoCodeHelper(id, req.body, req.userId || null, req.merchantId || null);
        if (!result.status) return responseHelper.badRequest(res, result.message);
        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};

export const changePromoCodeStatus = async (req, res) => {
    try {
        const { id } = req.body;
        if (!id) return responseHelper.badRequest(res, invalidPromoCodeIdMessage);

        const result = await changePromoCodeStatusHelper(id, req.body, req.userId || null, req.merchantId || null);
        if (!result.status) return responseHelper.badRequest(res, result.message);
        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};

export const deletePromoCode = async (req, res) => {
    try {
        const { id } = req.body;
        if (!id) return responseHelper.badRequest(res, invalidPromoCodeIdMessage);

        const result = await deletePromoCodeHelper(id, req.userId || null, req.merchantId || null);
        if (!result.status) return responseHelper.badRequest(res, result.message);
        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};
