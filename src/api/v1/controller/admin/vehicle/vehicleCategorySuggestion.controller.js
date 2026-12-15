import responseHelper from "../../../helper/response.helper.js";
import {
    getAllCategorySuggestionsHelper,
    getCategorySuggestionDetailsHelper,
    approveCategorySuggestionHelper,
    rejectCategorySuggestionHelper,
    updateCategorySuggestionHelper,
} from "../../../helper/admin/vehicle/vehicleCategorySuggestion.helper.js";

export const getAllCategorySuggestions = async (req, res) => {
    try {
        const userId = req.userId || req.user?.uid || null;
        const result = await getAllCategorySuggestionsHelper(req.query, userId);
        if (!result.status) {
            return responseHelper.badRequest(res, result.message);
        }
        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};

export const getCategorySuggestionDetails = async (req, res) => {
    try {
        const { id } = req.params;
        const userId = req.userId || req.user?.uid || null;
        const result = await getCategorySuggestionDetailsHelper(id, userId);
        if (!result.status) {
            if (result.message === "Category suggestion not found") {
                return responseHelper.notFound(res, result.message);
            }
            return responseHelper.badRequest(res, result.message);
        }
        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};

export const approveCategorySuggestion = async (req, res) => {
    try {
        const { id } = req.params;
        const userId = req.userId || req.user?.uid || null;
        const result = await approveCategorySuggestionHelper(id, userId);

        if (!result.status) {
            if (result.message === "Category suggestion not found") {
                return responseHelper.notFound(res, result.message);
            }
            return responseHelper.badRequest(res, result.message);
        }

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};

export const rejectCategorySuggestion = async (req, res) => {
    try {
        const { id } = req.params;
        const userId = req.userId || req.user?.uid || null;
        const result = await rejectCategorySuggestionHelper(id, req.body, userId);

        if (!result.status) {
            if (result.message === "Category suggestion not found") {
                return responseHelper.notFound(res, result.message);
            }
            return responseHelper.badRequest(res, result.message);
        }

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};

export const updateCategorySuggestion = async (req, res) => {
    try {
        const { id } = req.params;
        const userId = req.userId || req.user?.uid || null;
        const result = await updateCategorySuggestionHelper(id, req.body, userId);

        if (!result.status) {
            if (result.message === "Category suggestion not found") {
                return responseHelper.notFound(res, result.message);
            }
            return responseHelper.badRequest(res, result.message);
        }

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};
