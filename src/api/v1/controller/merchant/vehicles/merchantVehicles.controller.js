import responseHelper from "../../../helper/response.helper.js";
import {
    changeMerchantVehicleDriverHelper,
    assignMerchantVehicleDriverHelper,
    createMerchantVehicleHelper,
    exportMerchantVehiclesHelper,
    getMerchantVehicleCategoriesHelper,
    getMerchantVehicleDetailHelper,
    getMerchantVehicleCategoryRulesHelper,
    getMerchantVehicleCreateConfigHelper,
    getMerchantVehiclesHelper,
    unassignMerchantVehicleDriverHelper,
    updateMerchantVehicleHelper,
    createCategorySuggestionHelper,
    getCategorySuggestionsHelper,
    getCategorySuggestionDetailsHelper,
    updateCategorySuggestionHelper,
    updateMerchantVehicleCategoryHelper,
    toggleMerchantVehicleStatusHelper,
    toggleMerchantVehicleCategoryActiveHelper,
} from "../../../helper/merchant/vehicles/merchantVehicles.helper.js";

const getMerchantId = (req) => req.merchantId || null;

export const getAllMerchantVehicles = async (req, res) => {
    try {
        const result = await getMerchantVehiclesHelper(req.query, getMerchantId(req));
        if (!result.status) return responseHelper.badRequest(res, result.message, result.data);
        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error);
    }
};

export const getMerchantVehicleCategories = async (req, res) => {
    try {
        const result = await getMerchantVehicleCategoriesHelper(req.query, getMerchantId(req));
        if (!result.status) return responseHelper.badRequest(res, result.message, result.data);
        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error);
    }
};

export const getMerchantVehicleCategoryRules = async (req, res) => {
    try {
        const id = req.params.id || req.query.id || req.query.vehicleCategoryId || req.query.categoryId;
        const result = await getMerchantVehicleCategoryRulesHelper(id, getMerchantId(req));
        if (!result.status) {
            if (result.message === "Vehicle category not found") {
                return responseHelper.notFound(res, result.message);
            }
            return responseHelper.badRequest(res, result.message, result.data);
        }

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error);
    }
};

export const getMerchantVehicleCreateConfig = async (req, res) => {
    try {
        const result = await getMerchantVehicleCreateConfigHelper(req.query, getMerchantId(req));
        if (!result.status) return responseHelper.badRequest(res, result.message, result.data);
        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error);
    }
};

export const getMerchantVehicleDetails = async (req, res) => {
    try {
        const id = req.params.id || req.query.id || req.query.vehicleId;
        const result = await getMerchantVehicleDetailHelper(id, getMerchantId(req));
        if (!result.status) {
            if (result.message === "Merchant vehicle not found") {
                return responseHelper.notFound(res, result.message);
            }
            return responseHelper.badRequest(res, result.message, result.data);
        }

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error);
    }
};

export const createMerchantVehicle = async (req, res) => {
    try {
        const result = await createMerchantVehicleHelper(req.body, req.user, getMerchantId(req));
        if (!result.status) return responseHelper.badRequest(res, result.message, result.data);
        return responseHelper.created(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error);
    }
};

export const updateMerchantVehicle = async (req, res) => {
    try {
        const id = req.params.id || req.body.vehicleId;
        const result = await updateMerchantVehicleHelper(id, req.body, req.user, getMerchantId(req));
        if (!result.status) {
            if (result.message === "Merchant vehicle not found") {
                return responseHelper.notFound(res, result.message);
            }
            return responseHelper.badRequest(res, result.message, result.data);
        }

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error);
    }
};

export const toggleMerchantVehicleStatus = async (req, res) => {
    try {
        const id = req.params.id || req.body.vehicleId;
        const result = await toggleMerchantVehicleStatusHelper(id, req.body, req.user, getMerchantId(req));
        if (!result.status) {
            if (result.message === "Merchant vehicle not found") {
                return responseHelper.notFound(res, result.message);
            }
            return responseHelper.badRequest(res, result.message, result.data);
        }

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error);
    }
};

export const assignMerchantVehicleDriver = async (req, res) => {
    try {
        const id = req.params.id || req.body.vehicleId;
        const result = await assignMerchantVehicleDriverHelper(id, req.body, req.user, getMerchantId(req));
        if (!result.status) return responseHelper.badRequest(res, result.message, result.data);
        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error);
    }
};

export const unassignMerchantVehicleDriver = async (req, res) => {
    try {
        const id = req.params.id || req.body.vehicleId;
        const result = await unassignMerchantVehicleDriverHelper(id, req.user, getMerchantId(req));
        if (!result.status) return responseHelper.badRequest(res, result.message, result.data);
        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error);
    }
};

export const changeMerchantVehicleDriver = async (req, res) => {
    try {
        const id = req.params.id || req.body.vehicleId;
        const result = await changeMerchantVehicleDriverHelper(id, req.body, req.user, getMerchantId(req));
        if (!result.status) {
            if (result.message === "Merchant vehicle not found") {
                return responseHelper.notFound(res, result.message);
            }
            return responseHelper.badRequest(res, result.message, result.data);
        }

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error);
    }
};

export const exportMerchantVehicles = async (req, res) => {
    try {
        const result = await exportMerchantVehiclesHelper(req.query, getMerchantId(req));
        if (!result.status) return responseHelper.badRequest(res, result.message, result.data);
        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error);
    }
};

export const createCategorySuggestion = async (req, res) => {
    try {
        const result = await createCategorySuggestionHelper(req.body, getMerchantId(req));
        if (!result.status) return responseHelper.badRequest(res, result.message, result.data);
        return responseHelper.created(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error);
    }
};

export const getCategorySuggestions = async (req, res) => {
    try {
        const result = await getCategorySuggestionsHelper(req.query, getMerchantId(req));
        if (!result.status) return responseHelper.badRequest(res, result.message, result.data);
        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error);
    }
};

export const getCategorySuggestionDetails = async (req, res) => {
    try {
        const { id } = req.params;
        const result = await getCategorySuggestionDetailsHelper(id, getMerchantId(req));
        if (!result.status) {
            if (result.message === "Category suggestion not found") {
                return responseHelper.notFound(res, result.message);
            }
            return responseHelper.badRequest(res, result.message, result.data);
        }
        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error);
    }
};

export const updateMerchantVehicleCategory = async (req, res) => {
    try {
        const { id } = req.params;
        const result = await updateMerchantVehicleCategoryHelper(id, req.body, getMerchantId(req));
        if (!result.status) {
            if (result.message === "Category not found") {
                return responseHelper.notFound(res, result.message);
            }
            return responseHelper.badRequest(res, result.message, result.data);
        }
        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error);
    }
};

export const toggleMerchantVehicleCategoryActive = async (req, res) => {
    try {
        const { id } = req.params;
        const result = await toggleMerchantVehicleCategoryActiveHelper(id, getMerchantId(req));
        if (!result.status) {
            if (result.message === "Category not found") {
                return responseHelper.notFound(res, result.message);
            }
            return responseHelper.badRequest(res, result.message, result.data);
        }
        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error);
    }
};
