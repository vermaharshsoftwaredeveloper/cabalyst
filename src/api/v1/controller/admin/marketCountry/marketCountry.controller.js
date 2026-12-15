import responseHelper from "../../../helper/response.helper.js";
import {
    changeMarketCountryStatusHelper,
    createMarketCountryHelper,
    deleteMarketCountryHelper,
    getAllMarketCountriesHelper,
    getAvailableMarketCountriesHelper,
    getMarketCountryDetailsHelper,
    updateMarketCountryHelper
} from "../../../helper/admin/marketCountry/marketCountry.helper.js";
import { invalidMarketCountryIdMessage } from "../../../constants/adminMessage.constant.js";

export const createMarketCountry = async (req, res) => {
    try {
        const result = await createMarketCountryHelper(req.body, req.userId || null);

        if (!result.status) {
            return responseHelper.badRequest(res, result.message);
        }

        return responseHelper.created(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};

export const getAllMarketCountries = async (req, res) => {
    try {
        const result = await getAllMarketCountriesHelper(req.query);

        if (!result.status) {
            return responseHelper.badRequest(res, result.message);
        }

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};

export const getMarketCountryDetails = async (req, res) => {
    try {
        const { id } = req.query;

        if (!id) {
            return responseHelper.badRequest(res, invalidMarketCountryIdMessage);
        }

        const result = await getMarketCountryDetailsHelper(id);

        if (!result.status) {
            return responseHelper.notFound(res, result.message);
        }

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};

export const updateMarketCountry = async (req, res) => {
    try {
        const { id } = req.body;

        if (!id) {
            return responseHelper.badRequest(res, invalidMarketCountryIdMessage);
        }

        const result = await updateMarketCountryHelper(id, req.body, req.userId || null);

        if (!result.status) {
            return responseHelper.badRequest(res, result.message);
        }

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};

export const deleteMarketCountry = async (req, res) => {
    try {
        const { id } = req.body;

        if (!id) {
            return responseHelper.badRequest(res, invalidMarketCountryIdMessage);
        }

        const result = await deleteMarketCountryHelper(id, req.userId || null);

        if (!result.status) {
            return responseHelper.notFound(res, result.message);
        }

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};

export const changeMarketCountryStatus = async (req, res) => {
    try {
        const { id } = req.body;

        if (!id) {
            return responseHelper.badRequest(res, invalidMarketCountryIdMessage);
        }

        const result = await changeMarketCountryStatusHelper(id, req.body, req.userId || null);

        if (!result.status) {
            return responseHelper.badRequest(res, result.message);
        }

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};

export const getAvailableMarketCountries = async (req, res) => {
    try {
        const result = await getAvailableMarketCountriesHelper();

        if (!result.status) {
            return responseHelper.badRequest(res, result.message);
        }

        return responseHelper.sendResponse(res, 200, true, result.message, "", result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};
