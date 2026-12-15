import responseHelper from "../../../helper/response.helper.js";
import {
    bulkUploadCityDirectoriesHelper,
    changeCityDirectoryStatusHelper,
    createCityDirectoryHelper,
    deleteCityDirectoryHelper,
    getAllCityDirectoriesHelper,
    getCityDirectoryDetailsHelper,
    getCityDirectoryDropdownHelper,
    updateCityDirectoryHelper
} from "../../../helper/admin/cityDirectory/cityDirectory.helper.js";
import { invalidCityDirectoryIdMessage, cityDirectoryNotFoundMessage } from "../../../constants/adminMessage.constant.js";

export const createCityDirectory = async (req, res) => {
    try {
        const result = await createCityDirectoryHelper(req.body, req.userId || null);

        if (!result.status) {
            return responseHelper.badRequest(res, result.message, result.data);
        }

        return responseHelper.created(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};

export const getAllCityDirectories = async (req, res) => {
    try {
        const result = await getAllCityDirectoriesHelper(req.query);

        if (!result.status) {
            return responseHelper.badRequest(res, result.message, result.data);
        }

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};

export const getCityDirectoryDetails = async (req, res) => {
    try {
        const { id } = req.query;

        if (!id) {
            return responseHelper.badRequest(res, invalidCityDirectoryIdMessage);
        }

        const result = await getCityDirectoryDetailsHelper(id);

        if (!result.status) {
            return responseHelper.notFound(res, result.message);
        }

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};

export const updateCityDirectory = async (req, res) => {
    try {
        const { id } = req.body;

        if (!id) {
            return responseHelper.badRequest(res, invalidCityDirectoryIdMessage);
        }

        const result = await updateCityDirectoryHelper(id, req.body, req.userId || null);

        if (!result.status) {
            return responseHelper.badRequest(res, result.message, result.data);
        }

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};

export const deleteCityDirectory = async (req, res) => {
    try {
        const { id } = req.body;

        if (!id) {
            return responseHelper.badRequest(res, invalidCityDirectoryIdMessage);
        }

        const result = await deleteCityDirectoryHelper(id, req.userId || null);

        if (!result.status) {
            if (result.message === cityDirectoryNotFoundMessage) {
                return responseHelper.notFound(res, result.message);
            }

            return responseHelper.badRequest(res, result.message, result.data);
        }

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};

export const changeCityDirectoryStatus = async (req, res) => {
    try {
        const { id } = req.body;

        if (!id) {
            return responseHelper.badRequest(res, invalidCityDirectoryIdMessage);
        }

        const result = await changeCityDirectoryStatusHelper(id, req.body, req.userId || null);

        if (!result.status) {
            return responseHelper.badRequest(res, result.message, result.data);
        }

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};

export const getCityDirectoryDropdown = async (req, res) => {
    try {
        const result = await getCityDirectoryDropdownHelper();

        if (!result.status) {
            return responseHelper.badRequest(res, result.message, result.data);
        }

        return responseHelper.sendResponse(res, 200, true, result.message, "", result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};

export const bulkUploadCityDirectories = async (req, res) => {
    try {
        const result = await bulkUploadCityDirectoriesHelper(req.body, req.userId || null);

        if (!result.status) {
            return responseHelper.badRequest(res, result.message, result.data);
        }

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};
