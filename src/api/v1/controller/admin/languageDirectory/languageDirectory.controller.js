import responseHelper from "../../../helper/response.helper.js";
import {
    changeLanguageDirectoryStatusHelper,
    createLanguageDirectoryHelper,
    deleteLanguageDirectoryHelper,
    getAllLanguageDirectoriesHelper,
    getLanguageDirectoryDetailsHelper,
    getLanguageDirectoryDropdownHelper,
    updateLanguageDirectoryHelper
} from "../../../helper/admin/languageDirectory/languageDirectory.helper.js";
import { invalidLanguageDirectoryIdMessage } from "../../../constants/adminMessage.constant.js";

export const createLanguageDirectory = async (req, res) => {
    try {
        const result = await createLanguageDirectoryHelper(req.body, req.userId || null);

        if (!result.status) {
            return responseHelper.badRequest(res, result.message);
        }

        return responseHelper.created(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};

export const getAllLanguageDirectories = async (req, res) => {
    try {
        const result = await getAllLanguageDirectoriesHelper(req.query);

        if (!result.status) {
            return responseHelper.badRequest(res, result.message);
        }

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};

export const getLanguageDirectoryDetails = async (req, res) => {
    try {
        const { languageId } = req.query;

        if (!languageId) {
            return responseHelper.badRequest(res, invalidLanguageDirectoryIdMessage);
        }

        const result = await getLanguageDirectoryDetailsHelper(languageId);

        if (!result.status) {
            return responseHelper.notFound(res, result.message);
        }

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};

export const updateLanguageDirectory = async (req, res) => {
    try {
        const { languageId } = req.body;

        if (!languageId) {
            return responseHelper.badRequest(res, invalidLanguageDirectoryIdMessage);
        }

        const result = await updateLanguageDirectoryHelper(languageId, req.body, req.userId || null);

        if (!result.status) {
            return responseHelper.badRequest(res, result.message);
        }

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};

export const deleteLanguageDirectory = async (req, res) => {
    try {
        const { languageId } = req.body;

        if (!languageId) {
            return responseHelper.badRequest(res, invalidLanguageDirectoryIdMessage);
        }

        const result = await deleteLanguageDirectoryHelper(languageId, req.userId || null);

        if (!result.status) {
            return responseHelper.notFound(res, result.message);
        }

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};

export const changeLanguageDirectoryStatus = async (req, res) => {
    try {
        const { languageId } = req.body;

        if (!languageId) {
            return responseHelper.badRequest(res, invalidLanguageDirectoryIdMessage);
        }

        const result = await changeLanguageDirectoryStatusHelper(languageId, req.body, req.userId || null);

        if (!result.status) {
            return responseHelper.badRequest(res, result.message);
        }

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};

export const getLanguageDirectoryDropdown = async (req, res) => {
    try {
        const result = await getLanguageDirectoryDropdownHelper();

        if (!result.status) {
            return responseHelper.badRequest(res, result.message);
        }

        return responseHelper.sendResponse(res, 200, true, result.message, "", result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};
