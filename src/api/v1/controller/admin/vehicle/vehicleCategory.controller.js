

import responseHelper from "../../../helper/response.helper.js";
import {
    createVehicleCategoryHelper,
    getAllVehicleCategoriesHelper,
    getVehicleCategoryDetailsHelper,
    updateVehicleCategoryHelper,
    deleteVehicleCategoryHelper,
    changeVehicleCategoryStatusHelper,
    getVehicleCategoryDropdownHelper,
    getVehicleCategoriesByVehicleTypeHelper
} from "../../../helper/admin/vehicle/vehicleCategory.helper.js";
import { invalidVehicleCategoryIdMessage } from "../../../constants/adminMessage.constant.js";

export const createVehicleCategory = async (req, res) => {
    try {
        const userId = req.userId || req.user?.uid || null;
        const result = await createVehicleCategoryHelper(req.body, userId);

        if (!result.status) {
            return responseHelper.badRequest(res, result.message);
        }

        return responseHelper.created(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};

export const getAllVehicleCategories = async (req, res) => {
    try {
        const userId = req.userId || req.user?.uid || null;
        const user = req.user || null;
        const merchantId =
            req.user?.merchantId ||
            req.user?.driverProfile?.merchantId ||
            req.merchantId ||
            req.headers?.['x-merchant-id'] ||
            req.headers?.['merchant-id'] ||
            req.query?.merchantId ||
            null;

        const result = await getAllVehicleCategoriesHelper(req.query, userId, merchantId, user);

        if (!result.status) {
            return responseHelper.badRequest(res, result.message);
        }

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};

export const getVehicleCategoryDetails = async (req, res) => {
    try {
        const { id } = req.query;

        if (!id) {
            return responseHelper.badRequest(res, invalidVehicleCategoryIdMessage);
        }

        const userId = req.userId || req.user?.uid || null;
        const result = await getVehicleCategoryDetailsHelper(id, userId);

        if (!result.status) {
            return responseHelper.notFound(res, result.message);
        }

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};

export const updateVehicleCategory = async (req, res) => {
    try {
        const { id } = req.body;

        if (!id) {
            return responseHelper.badRequest(res, invalidVehicleCategoryIdMessage);
        }

        const userId = req.userId || req.user?.uid || null;
        const result = await updateVehicleCategoryHelper(id, req.body, userId);

        if (!result.status) {
            return responseHelper.badRequest(res, result.message);
        }

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};

export const deleteVehicleCategory = async (req, res) => {
    try {
        const { id } = req.body;

        if (!id) {
            return responseHelper.badRequest(res, invalidVehicleCategoryIdMessage);
        }

        const userId = req.userId || req.user?.uid || null;
        const result = await deleteVehicleCategoryHelper(id, userId);

        if (!result.status) {
            if (result.message.includes("Cannot delete")) {
                return responseHelper.badRequest(res, result.message);
            }
            return responseHelper.notFound(res, result.message);
        }

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};

export const changeVehicleCategoryStatus = async (req, res) => {
    try {
        const { id } = req.body;

        if (!id) {
            return responseHelper.badRequest(res, invalidVehicleCategoryIdMessage);
        }

        const userId = req.userId || req.user?.uid || null;
        const result = await changeVehicleCategoryStatusHelper(id, req.body, userId);

        if (!result.status) {
            return responseHelper.badRequest(res, result.message);
        }

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};

export const getVehicleCategoryDropdown = async (req, res) => {
    try {
        const userId = req.userId || req.user?.uid || null;
        const user = req.user || null;
        const merchantId =
            req.user?.merchantId ||
            req.user?.driverProfile?.merchantId ||
            req.merchantId ||
            req.headers?.['x-merchant-id'] ||
            req.headers?.['merchant-id'] ||
            req.query?.merchantId ||
            null;

        const result = await getVehicleCategoryDropdownHelper(userId, merchantId, user);

        if (!result.status) {
            return responseHelper.badRequest(res, result.message);
        }

        return responseHelper.sendResponse(res, 200, true, result.message, "", result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};

export const getVehicleCategoriesByVehicleType = async (req, res) => {
    try {
        const { vehicleType } = req.query;
        const userId = req.userId || req.user?.uid || null;
        const user = req.user || null;
        const merchantId =
            req.user?.merchantId ||
            req.user?.driverProfile?.merchantId ||
            req.merchantId ||
            req.headers?.['x-merchant-id'] ||
            req.headers?.['merchant-id'] ||
            req.query?.merchantId ||
            null;

        const result = await getVehicleCategoriesByVehicleTypeHelper(vehicleType, userId, merchantId, user);

        if (!result.status) {
            return responseHelper.badRequest(res, result.message);
        }

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};
