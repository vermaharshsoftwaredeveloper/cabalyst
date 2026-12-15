import responseHelper from '../../../helper/response.helper.js';
import {
  getMerchantLeadFieldsHelper,
  updateMerchantLeadFieldsHelper,
  resetMerchantLeadFieldsHelper,
  enableAllMerchantLeadFieldsHelper,
  getMerchantLeadsListHelper,
  getMerchantLeadDetailHelper,
  updateMerchantLeadStatusHelper,
  exportMerchantLeadsHelper,
} from '../../../helper/merchant/lead/merchantLead.helper.js';

// GET /v1/merchant/leads/fields
export const getLeadFields = async (req, res) => {
  try {
    const result = await getMerchantLeadFieldsHelper(req.merchantId || null);
    if (!result.status) return responseHelper.badRequest(res, result.message);
    return responseHelper.success(res, result.message, result.data);
  } catch (error) {
    return responseHelper.unknownError(res, error.message);
  }
};

// PATCH /v1/merchant/leads/fields
export const updateLeadFields = async (req, res) => {
  try {
    const result = await updateMerchantLeadFieldsHelper(req.merchantId || null, req.body);
    if (!result.status) return responseHelper.badRequest(res, result.message);
    return responseHelper.success(res, result.message, result.data);
  } catch (error) {
    return responseHelper.unknownError(res, error.message);
  }
};

// POST /v1/merchant/leads/fields/reset
export const resetLeadFields = async (req, res) => {
  try {
    const result = await resetMerchantLeadFieldsHelper(req.merchantId || null);
    if (!result.status) return responseHelper.badRequest(res, result.message);
    return responseHelper.success(res, result.message, result.data);
  } catch (error) {
    return responseHelper.unknownError(res, error.message);
  }
};

// POST /v1/merchant/leads/fields/enable-all
export const enableAllLeadFields = async (req, res) => {
  try {
    const result = await enableAllMerchantLeadFieldsHelper(req.merchantId || null);
    if (!result.status) return responseHelper.badRequest(res, result.message);
    return responseHelper.success(res, result.message, result.data);
  } catch (error) {
    return responseHelper.unknownError(res, error.message);
  }
};

// GET /v1/merchant/leads/all
export const getAllLeads = async (req, res) => {
  try {
    const result = await getMerchantLeadsListHelper(req.merchantId || null, req.query);
    if (!result.status) return responseHelper.badRequest(res, result.message);
    return responseHelper.success(res, result.message, result.data);
  } catch (error) {
    return responseHelper.unknownError(res, error.message);
  }
};

// GET /v1/merchant/leads/export
export const exportLeads = async (req, res) => {
  try {
    const result = await exportMerchantLeadsHelper(req.merchantId || null, req.query);
    if (!result.status) return responseHelper.badRequest(res, result.message);
    return responseHelper.success(res, result.message, result.data);
  } catch (error) {
    return responseHelper.unknownError(res, error.message);
  }
};

// GET /v1/merchant/leads/:id
export const getLeadDetail = async (req, res) => {
  try {
    const result = await getMerchantLeadDetailHelper(req.merchantId || null, req.params.id);
    if (!result.status) return responseHelper.notFound(res, result.message);
    return responseHelper.success(res, result.message, result.data);
  } catch (error) {
    return responseHelper.unknownError(res, error.message);
  }
};

// PATCH /v1/merchant/leads/:id/status
export const updateLeadStatus = async (req, res) => {
  try {
    const result = await updateMerchantLeadStatusHelper(req.merchantId || null, req.params.id, req.body.status);
    if (!result.status) return responseHelper.badRequest(res, result.message);
    return responseHelper.success(res, result.message, result.data);
  } catch (error) {
    return responseHelper.unknownError(res, error.message);
  }
};

