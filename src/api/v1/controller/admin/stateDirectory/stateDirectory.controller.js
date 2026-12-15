import responseHelper from "../../../helper/response.helper.js";
import {
    bulkUploadStateDirectoriesHelper,
    createStateDirectoryHelper,
    deleteStateDirectoryHelper,
    getAllStateDirectoriesHelper,
    getStateDirectoryDetailsHelper,
    updateStateDirectoryHelper
} from "../../../helper/admin/stateDirectory/stateDirectory.helper.js";
import { invalidStateDirectoryIdMessage, stateDirectoryNotFoundMessage } from "../../../constants/adminMessage.constant.js";

export const createStateDirectory = async (req, res) => {
    try {
        const result = await createStateDirectoryHelper(req.body, req.userId || null);

        if (!result.status) {
            return responseHelper.badRequest(res, result.message, result.data);
        }

        return responseHelper.created(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};

export const getAllStateDirectories = async (req, res) => {
    try {
        const result = await getAllStateDirectoriesHelper(req.query);

        if (!result.status) {
            return responseHelper.badRequest(res, result.message, result.data);
        }

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};

export const getStateDirectoryDetails = async (req, res) => {
    try {
        const { id } = req.query;

        if (!id) {
            return responseHelper.badRequest(res, invalidStateDirectoryIdMessage);
        }

        const result = await getStateDirectoryDetailsHelper(id);

        if (!result.status) {
            return responseHelper.notFound(res, result.message);
        }

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};

export const updateStateDirectory = async (req, res) => {
    try {
        const { id } = req.body;

        if (!id) {
            return responseHelper.badRequest(res, invalidStateDirectoryIdMessage);
        }

        const result = await updateStateDirectoryHelper(id, req.body, req.userId || null);

        if (!result.status) {
            return responseHelper.badRequest(res, result.message, result.data);
        }

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};

export const deleteStateDirectory = async (req, res) => {
    try {
        const { id } = req.body;

        if (!id) {
            return responseHelper.badRequest(res, invalidStateDirectoryIdMessage);
        }

        const result = await deleteStateDirectoryHelper(id, req.userId || null);

        if (!result.status) {
            if (result.message === stateDirectoryNotFoundMessage) {
                return responseHelper.notFound(res, result.message);
            }

            return responseHelper.badRequest(res, result.message);
        }

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};

export const bulkUploadStateDirectories = async (req, res) => {
    try {
        const result = await bulkUploadStateDirectoriesHelper(req.body, req.userId || null);

        if (!result.status) {
            return responseHelper.badRequest(res, result.message, result.data);
        }

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};
