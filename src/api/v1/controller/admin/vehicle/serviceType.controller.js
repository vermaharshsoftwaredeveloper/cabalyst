

import responseHelper from "../../../helper/response.helper.js";
import {
    createServiceTypeHelper,
    getAllServiceTypesHelper,
    getServiceTypeDetailsHelper,
    updateServiceTypeHelper,
    deleteServiceTypeHelper,
    changeServiceTypeStatusHelper,
    getServiceTypeDropdownHelper
} from "../../../helper/admin/vehicle/serviceType.helper.js";
import { invalidServiceTypeIdMessage } from "../../../constants/adminMessage.constant.js";

export const createServiceType = async (req, res) => {
    try {
        const result = await createServiceTypeHelper(req.body, req.user?.id || null);

        if (!result.status) {
            return responseHelper.badRequest(res, result.message);
        }

        return responseHelper.created(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};

export const getAllServiceTypes = async (req, res) => {
    try {
        const result = await getAllServiceTypesHelper(req.query);

        if (!result.status) {
            return responseHelper.badRequest(res, result.message);
        }

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};

export const getServiceTypeDetails = async (req, res) => {
    try {
        const { id } = req.query;

        if (!id) {
            return responseHelper.badRequest(res, invalidServiceTypeIdMessage);
        }

        const result = await getServiceTypeDetailsHelper(id);

        if (!result.status) {
            return responseHelper.notFound(res, result.message);
        }

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};

export const updateServiceType = async (req, res) => {
    try {
        const { id } = req.body;

        if (!id) {
            return responseHelper.badRequest(res, invalidServiceTypeIdMessage);
        }

        const result = await updateServiceTypeHelper(id, req.body, req.user?.id || null);

        if (!result.status) {
            return responseHelper.badRequest(res, result.message);
        }

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};

export const deleteServiceType = async (req, res) => {
    try {
        const { id } = req.body;

        if (!id) {
            return responseHelper.badRequest(res, invalidServiceTypeIdMessage);
        }

        const result = await deleteServiceTypeHelper(id, req.user?.id || null);

        if (!result.status) {
            return responseHelper.notFound(res, result.message);
        }

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};

export const changeServiceTypeStatus = async (req, res) => {
    try {
        const { id } = req.body;

        if (!id) {
            return responseHelper.badRequest(res, invalidServiceTypeIdMessage);
        }

        const result = await changeServiceTypeStatusHelper(id, req.body, req.user?.id || null);

        if (!result.status) {
            return responseHelper.badRequest(res, result.message);
        }

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};

export const getServiceTypeDropdown = async (req, res) => {
    try {
        const result = await getServiceTypeDropdownHelper();

        if (!result.status) {
            return responseHelper.badRequest(res, result.message);
        }

        return responseHelper.sendResponse(res, 200, true, result.message, "", result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};
