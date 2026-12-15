import responseHelper from "../../../helper/response.helper.js";
import {
    bulkUploadCountryDirectoriesHelper,
    changeCountryDirectoryStatusHelper,
    createCountryDirectoryHelper,
    deleteCountryDirectoryHelper,
    getAllCountryDirectoriesHelper,
    getCountryDirectoryDetailsHelper,
    getCountryDirectoryDropdownHelper,
    updateCountryDirectoryHelper
} from "../../../helper/admin/countryDirectory/countryDirectory.helper.js";
import { invalidCountryDirectoryIdMessage, countryDirectoryNotFoundMessage } from "../../../constants/adminMessage.constant.js";

export const createCountryDirectory = async (req, res) => {
    try {
        const result = await createCountryDirectoryHelper(req.body, req.userId || null);

        if (!result.status) {
            return responseHelper.badRequest(res, result.message);
        }

        return responseHelper.created(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};

export const getAllCountryDirectories = async (req, res) => {
    try {
        const result = await getAllCountryDirectoriesHelper(req.query);

        if (!result.status) {
            return responseHelper.badRequest(res, result.message);
        }

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};

export const getCountryDirectoryDetails = async (req, res) => {
    try {
        const { countryId } = req.query;

        if (!countryId) {
            return responseHelper.badRequest(res, invalidCountryDirectoryIdMessage);
        }

        const result = await getCountryDirectoryDetailsHelper(countryId);

        if (!result.status) {
            return responseHelper.notFound(res, result.message);
        }

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};

export const updateCountryDirectory = async (req, res) => {
    try {
        const { countryId } = req.body;

        if (!countryId) {
            return responseHelper.badRequest(res, invalidCountryDirectoryIdMessage);
        }

        const result = await updateCountryDirectoryHelper(countryId, req.body, req.userId || null);

        if (!result.status) {
            return responseHelper.badRequest(res, result.message);
        }

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};

export const deleteCountryDirectory = async (req, res) => {
    try {
        const { countryId } = req.body;

        if (!countryId) {
            return responseHelper.badRequest(res, invalidCountryDirectoryIdMessage);
        }

        const result = await deleteCountryDirectoryHelper(countryId, req.userId || null);

        if (!result.status) {
            if (result.message === countryDirectoryNotFoundMessage) {
                return responseHelper.notFound(res, result.message);
            }

            return responseHelper.badRequest(res, result.message);
        }

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};

export const changeCountryDirectoryStatus = async (req, res) => {
    try {
        const { countryId } = req.body;

        if (!countryId) {
            return responseHelper.badRequest(res, invalidCountryDirectoryIdMessage);
        }

        const result = await changeCountryDirectoryStatusHelper(countryId, req.body, req.userId || null);

        if (!result.status) {
            return responseHelper.badRequest(res, result.message);
        }

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};

export const getCountryDirectoryDropdown = async (req, res) => {
    try {
        const result = await getCountryDirectoryDropdownHelper();

        if (!result.status) {
            return responseHelper.badRequest(res, result.message);
        }

        return responseHelper.sendResponse(res, 200, true, result.message, "", result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};

export const bulkUploadCountryDirectories = async (req, res) => {
    try {
        const result = await bulkUploadCountryDirectoriesHelper(req.body, req.userId || null);

        if (!result.status) {
            return responseHelper.badRequest(res, result.message, result.data);
        }

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};
