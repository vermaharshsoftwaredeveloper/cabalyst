import responseHelper from "../../../helper/response.helper.js";
import {
    sendMerchantPushNotification,
    scheduleMerchantPushNotification,
    getAllMerchantPushNotifications,
    deleteMerchantPushNotification,
    updateMerchantPushNotification,
} from "../../../helper/merchant/notification/pushNotification.helper.js";

// POST /merchant/notification/send
export const sendNotification = async (req, res) => {
    try {
        const result = await sendMerchantPushNotification(
            req.body,
            req.merchantId || null,
            req.userId || null
        );
        if (!result.status) return responseHelper.badRequest(res, result.message);
        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};

// POST /merchant/notification/schedule
export const scheduleNotification = async (req, res) => {
    try {
        const result = await scheduleMerchantPushNotification(
            req.body,
            req.merchantId || null,
            req.userId || null
        );
        if (!result.status) return responseHelper.badRequest(res, result.message);
        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};

// GET /merchant/notification/all
export const getAllNotifications = async (req, res) => {
    try {
        const result = await getAllMerchantPushNotifications(req.query, req.merchantId || null);
        if (!result.status) return responseHelper.badRequest(res, result.message);
        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};

// PATCH /merchant/notification/update/:id
export const updateNotification = async (req, res) => {
    try {
        const result = await updateMerchantPushNotification(
            req.params.id,
            req.body,
            req.merchantId || null,
        );
        if (!result.status) return responseHelper.badRequest(res, result.message);
        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};

// DELETE /merchant/notification/delete/:id
export const deleteNotification = async (req, res) => {
    try {
        const result = await deleteMerchantPushNotification(req.params.id, req.merchantId || null);
        if (!result.status) return responseHelper.badRequest(res, result.message);
        return responseHelper.success(res, result.message);
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};
