import responseHelper from '../../../helper/response.helper.js';
import {
  getPublicLeadConfigHelper,
  getPublicCitiesHelper,
  sendPublicLeadOtpHelper,
  submitPublicLeadHelper,
} from '../../../helper/public/lead/publicLead.helper.js';

// GET /v1/public/lead/cities?search=...
export const getPublicCities = async (req, res) => {
  try {
    const result = await getPublicCitiesHelper(req.query);
    if (!result.status) return responseHelper.badRequest(res, result.message);
    return responseHelper.success(res, result.message, result.data);
  } catch (error) {
    return responseHelper.unknownError(res, error.message);
  }
};

// GET /v1/public/lead/config
export const getLeadConfig = async (req, res) => {
  try {
    const merchantId =
      req.headers?.['x-merchant-id'] ||
      req.headers?.['x-merchant-code'] ||
      req.query?.merchantId ||
      req.params?.merchantId ||
      req.merchantId;
    const result = await getPublicLeadConfigHelper(merchantId);
    if (!result.status) return responseHelper.badRequest(res, result.message);
    return responseHelper.success(res, result.message, result.data);
  } catch (error) {
    return responseHelper.unknownError(res, error.message);
  }
};

// POST /v1/public/lead/send-otp
export const sendLeadOtp = async (req, res) => {
  try {
    const merchantId =
      req.headers?.['x-merchant-id'] ||
      req.headers?.['x-merchant-code'] ||
      req.body?.merchantId ||
      req.query?.merchantId ||
      req.params?.merchantId ||
      req.merchantId;
    const { phoneNumber, phone, dialCode = '+91' } = req.body || {};
    const targetPhone = phoneNumber || phone;
    const result = await sendPublicLeadOtpHelper(merchantId, targetPhone, dialCode);
    if (!result.status) return responseHelper.badRequest(res, result.message);
    return responseHelper.success(res, result.message, result.data);
  } catch (error) {
    return responseHelper.unknownError(res, error.message);
  }
};

// POST /v1/public/lead/submit
export const submitLead = async (req, res) => {
  try {
    const merchantId =
      req.headers?.['x-merchant-id'] ||
      req.headers?.['x-merchant-code'] ||
      req.body?.merchantId ||
      req.query?.merchantId ||
      req.params?.merchantId ||
      req.merchantId;
    const result = await submitPublicLeadHelper({ ...req.body, merchantId });
    if (!result.status) return responseHelper.badRequest(res, result.message);
    return responseHelper.success(res, result.message, result.data);
  } catch (error) {
    return responseHelper.unknownError(res, error.message);
  }
};

