import responseHelper from "../../../helper/response.helper.js";
import {
    sendAdminPushNotification,
    scheduleAdminPushNotification,
    getAllAdminPushNotifications,
    deleteAdminPushNotification,
    updateAdminPushNotification,
} from "../../../helper/admin/notification/pushNotification.helper.js";

// POST /notification/send
export const sendNotification = async (req, res) => {
    try {
        const result = await sendAdminPushNotification(req.body, req.userId || null);
        if (!result.status) return responseHelper.badRequest(res, result.message);
        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};

// POST /notification/schedule
export const scheduleNotification = async (req, res) => {
    try {
        const result = await scheduleAdminPushNotification(req.body, req.userId || null);
        if (!result.status) return responseHelper.badRequest(res, result.message);
        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};

// GET /notification/all
export const getAllNotifications = async (req, res) => {
    try {
        const result = await getAllAdminPushNotifications(req.query, req.userId || null);
        if (!result.status) return responseHelper.badRequest(res, result.message);
        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};

// PATCH /notification/update/:id
export const updateNotification = async (req, res) => {
    try {
        const result = await updateAdminPushNotification(req.params.id, req.body, req.userId || null);
        if (!result.status) return responseHelper.badRequest(res, result.message);
        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};

// DELETE /notification/delete/:id
export const deleteNotification = async (req, res) => {
    try {
        const result = await deleteAdminPushNotification(req.params.id, req.userId || null);
        if (!result.status) return responseHelper.badRequest(res, result.message);
        return responseHelper.success(res, result.message);
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};
