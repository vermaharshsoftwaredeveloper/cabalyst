import * as responseHelper from '../../../helper/response.helper.js';
import {
  changePricingStatusHelper,
  createPricingHelper,
  deletePricingHelper,
  getAllPricingHelper,
  getPricingCatalogHelper,
  getPricingDetailsHelper,
  getPricingHistoryDetailsHelper,
  getPricingHistoryHelper,
  getPricingTemplateHelper,
  restorePricingHelper,
  updatePricingHelper,
  getRentalPackagesHelper,
} from '../../../helper/merchant/pricing/pricing.helper.js';
import { invalidPricingIdMessage } from '../../../constants/adminMessage.constant.js';

const asItemPayload = (data) => ({ item: data, summary: null });

export const getPricingCatalog = async (req, res) => {
  try {
    const result = await getPricingCatalogHelper(req.query);
    if (!result.status) return responseHelper.badRequest(res, result.message);
    return responseHelper.success(res, result.message, asItemPayload(result.data));
  } catch (error) {
    return responseHelper.unknownError(res, error.message);
  }
};

export const getPricingTemplate = async (req, res) => {
  try {
    const result = await getPricingTemplateHelper(req.query, req.merchantId || null);
    if (!result.status) return responseHelper.badRequest(res, result.message);
    return responseHelper.success(res, result.message, asItemPayload(result.data));
  } catch (error) {
    return responseHelper.unknownError(res, error.message);
  }
};

export const getAllPricing = async (req, res) => {
  try {
    const result = await getAllPricingHelper(req.query, req.merchantId || null);
    if (!result.status) return responseHelper.badRequest(res, result.message);
    return responseHelper.success(res, result.message, result.data);
  } catch (error) {
    return responseHelper.unknownError(res, error.message);
  }
};

export const getPricingDetails = async (req, res) => {
  try {
    const id = req.params.id || req.query.id;
    if (!id) return responseHelper.badRequest(res, invalidPricingIdMessage);
    const result = await getPricingDetailsHelper(id, req.merchantId || null);
    if (!result.status) return responseHelper.notFound(res, result.message);
    return responseHelper.success(res, result.message, asItemPayload(result.data));
  } catch (error) {
    return responseHelper.unknownError(res, error.message);
  }
};

export const createPricing = async (req, res) => {
  try {
    const result = await createPricingHelper(req.body, req.user?.uid || req.userId || null, req.merchantId || null);
    if (!result.status) return responseHelper.badRequest(res, result.message);
    return responseHelper.created(res, result.message, asItemPayload(result.data));
  } catch (error) {
    return responseHelper.unknownError(res, error.message);
  }
};

export const updatePricing = async (req, res) => {
  try {
    const id = req.params.id || req.body.id;
    if (!id) return responseHelper.badRequest(res, invalidPricingIdMessage);
    const result = await updatePricingHelper(id, req.body, req.user?.uid || req.userId || null, req.merchantId || null);
    if (!result.status) return responseHelper.badRequest(res, result.message);
    return responseHelper.success(res, result.message, asItemPayload(result.data));
  } catch (error) {
    return responseHelper.unknownError(res, error.message);
  }
};

export const changePricingStatus = async (req, res) => {
  try {
    const id = req.params.id || req.body.id;
    if (!id) return responseHelper.badRequest(res, invalidPricingIdMessage);
    const result = await changePricingStatusHelper(id, req.body, req.user?.uid || req.userId || null, req.merchantId || null);
    if (!result.status) return responseHelper.badRequest(res, result.message);
    return responseHelper.success(res, result.message, asItemPayload(result.data));
  } catch (error) {
    return responseHelper.unknownError(res, error.message);
  }
};

export const deletePricing = async (req, res) => {
  try {
    const id = req.params.id || req.body.id;
    if (!id) return responseHelper.badRequest(res, invalidPricingIdMessage);
    const result = await deletePricingHelper(id, req.user?.uid || req.userId || null, req.merchantId || null);
    if (!result.status) return responseHelper.notFound(res, result.message);
    return responseHelper.success(res, result.message, asItemPayload(result.data));
  } catch (error) {
    return responseHelper.unknownError(res, error.message);
  }
};


export const getPricingHistory = async (req, res) => {
  try {
    const pricingRuleId = req.params.pricingRuleId || req.query.pricingRuleId;
    if (!pricingRuleId) return responseHelper.badRequest(res, invalidPricingIdMessage);
    const result = await getPricingHistoryHelper(pricingRuleId, req.query, req.merchantId || null);
    if (!result.status) return responseHelper.badRequest(res, result.message);
    return responseHelper.success(res, result.message, result.data);
  } catch (error) {
    return responseHelper.unknownError(res, error.message);
  }
};

export const getPricingHistoryDetails = async (req, res) => {
  try {
    const historyId = req.params.historyId || req.query.historyId;
    if (!historyId) return responseHelper.badRequest(res, invalidPricingIdMessage);
    const result = await getPricingHistoryDetailsHelper(historyId, req.merchantId || null);
    if (!result.status) return responseHelper.notFound(res, result.message);
    return responseHelper.success(res, result.message, asItemPayload(result.data));
  } catch (error) {
    return responseHelper.unknownError(res, error.message);
  }
};

export const restorePricing = async (req, res) => {
  try {
    const historyId = req.params.historyId || req.body.historyId;
    if (!historyId) return responseHelper.badRequest(res, invalidPricingIdMessage);
    const result = await restorePricingHelper(historyId, req.user?.uid || req.userId || null, req.merchantId || null);
    if (!result.status) return responseHelper.badRequest(res, result.message);
    return responseHelper.success(res, result.message, asItemPayload(result.data));
  } catch (error) {
    return responseHelper.unknownError(res, error.message);
  }
};

export const getRentalPackages = async (req, res) => {
  try {
    const result = await getRentalPackagesHelper(req.query, req.merchantId || null);
    if (!result.status) return responseHelper.badRequest(res, result.message);
    return responseHelper.success(res, result.message, result.data);
  } catch (error) {
    return responseHelper.unknownError(res, error.message);
  }
};

