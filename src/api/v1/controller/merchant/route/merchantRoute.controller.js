import responseHelper from '../../../helper/response.helper.js';
import {
  getMerchantRoutesHelper,
  getRouteCitiesHelper,
  getRouteVehicleCategoriesHelper,
  createMerchantRouteHelper,
  getMerchantRouteDetailHelper,
  updateMerchantRouteHelper,
  updateMerchantRouteStatusHelper,
  deleteMerchantRouteHelper,
} from '../../../helper/merchant/route/merchantRoute.helper.js';

// GET /v1/merchant/routes
export const getRoutes = async (req, res) => {
  try {
    const result = await getMerchantRoutesHelper(req.merchantId || null, req.query);
    if (!result.status) return responseHelper.badRequest(res, result.message);
    return responseHelper.success(res, result.message, result.data);
  } catch (error) {
    return responseHelper.unknownError(res, error.message);
  }
};

// GET /v1/merchant/routes/cities
export const getRouteCities = async (req, res) => {
  try {
    const result = await getRouteCitiesHelper(req.query);
    if (!result.status) return responseHelper.badRequest(res, result.message);
    return responseHelper.success(res, result.message, result.data);
  } catch (error) {
    return responseHelper.unknownError(res, error.message);
  }
};

// GET /v1/merchant/routes/vehicle-categories
export const getRouteVehicleCategories = async (req, res) => {
  try {
    const result = await getRouteVehicleCategoriesHelper(req.merchantId || null);
    if (!result.status) return responseHelper.badRequest(res, result.message);
    return responseHelper.success(res, result.message, result.data);
  } catch (error) {
    return responseHelper.unknownError(res, error.message);
  }
};

// POST /v1/merchant/routes
export const createRoute = async (req, res) => {
  try {
    const result = await createMerchantRouteHelper(req.merchantId || null, req.body);
    if (!result.status) return responseHelper.badRequest(res, result.message);
    return responseHelper.created(res, result.message, result.data);
  } catch (error) {
    return responseHelper.unknownError(res, error.message);
  }
};

// GET /v1/merchant/routes/:id
export const getRouteDetail = async (req, res) => {
  try {
    const result = await getMerchantRouteDetailHelper(req.merchantId || null, req.params.id);
    if (!result.status) return responseHelper.badRequest(res, result.message);
    return responseHelper.success(res, result.message, result.data);
  } catch (error) {
    return responseHelper.unknownError(res, error.message);
  }
};

// PUT / PATCH /v1/merchant/routes/:id
export const updateRoute = async (req, res) => {
  try {
    const result = await updateMerchantRouteHelper(req.merchantId || null, req.params.id, req.body);
    if (!result.status) return responseHelper.badRequest(res, result.message);
    return responseHelper.success(res, result.message, result.data);
  } catch (error) {
    return responseHelper.unknownError(res, error.message);
  }
};

// PATCH /v1/merchant/routes/:id/status
export const updateRouteStatus = async (req, res) => {
  try {
    const result = await updateMerchantRouteStatusHelper(
      req.merchantId || null,
      req.params.id,
      req.body.status
    );
    if (!result.status) return responseHelper.badRequest(res, result.message);
    return responseHelper.success(res, result.message, result.data);
  } catch (error) {
    return responseHelper.unknownError(res, error.message);
  }
};

// DELETE /v1/merchant/routes/:id
export const deleteRoute = async (req, res) => {
  try {
    const result = await deleteMerchantRouteHelper(req.merchantId || null, req.params.id);
    if (!result.status) return responseHelper.badRequest(res, result.message);
    return responseHelper.success(res, result.message, result.data);
  } catch (error) {
    return responseHelper.unknownError(res, error.message);
  }
};

