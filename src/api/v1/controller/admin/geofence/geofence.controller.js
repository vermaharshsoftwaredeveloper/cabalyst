import responseHelper from "../../../helper/response.helper.js";
import {
    createZoneHelper,
    getZonesHelper,
    checkPointInZoneHelper,
    getZoneByIdHelper,
    updateZoneHelper,
    deleteZoneHelper,
} from "../../../helper/admin/geofence/geofence.helper.js";

export const createZone = async (req, res) => {
    try {
        const result = await createZoneHelper(req.body, req.merchantId || null);
        if (!result.status) return responseHelper.badRequest(res, result.message);
        return responseHelper.created(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};

export const getZones = async (req, res) => {
    try {
        const result = await getZonesHelper(req.query, req.merchantId || null);
        if (!result.status) return responseHelper.badRequest(res, result.message);
        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};

export const checkPointInZone = async (req, res) => {
    try {
        const { lat, lng } = req.query;
        const result = await checkPointInZoneHelper(lat, lng, req.merchantId || null);
        if (!result.status) return responseHelper.badRequest(res, result.message);
        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};

export const getZoneById = async (req, res) => {
    try {
        const { id } = req.params;
        const result = await getZoneByIdHelper(id, req.merchantId || null);
        if (!result.status) return responseHelper.notFound(res, result.message);
        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};

export const updateZone = async (req, res) => {
    try {
        const { id } = req.params;
        const result = await updateZoneHelper(id, req.body, req.merchantId || null);
        if (!result.status) return responseHelper.badRequest(res, result.message);
        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};

export const deleteZone = async (req, res) => {
    try {
        const { id } = req.params;
        const result = await deleteZoneHelper(id, req.merchantId || null);
        if (!result.status) return responseHelper.notFound(res, result.message);
        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};
