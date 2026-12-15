import responseHelper from '../../../helper/response.helper.js';
import {
  getPublicTourPackagesHelper,
  getPublicTourPackageDetailHelper,
  getTourPackageStatesHelper,
} from '../../../helper/merchant/tourPackage/tourPackage.helper.js';
import { submitPackageEnquiryHelper } from '../../../helper/merchant/tourPackage/tourPackageEnquiry.helper.js';

// GET /v1/public/tour-packages
// Merchant context passed via x-merchant-id header (or query/param fallback)
export const getPublicTourPackages = async (req, res) => {
  try {
    const merchantId =
      req.headers?.['x-merchant-id'] ||
      req.headers?.['x-merchant-code'] ||
      req.query.merchantId ||
      req.params.merchantId ||
      req.merchantId;
    const result = await getPublicTourPackagesHelper(merchantId, req.query);
    if (!result.status) return responseHelper.badRequest(res, result.message);
    return responseHelper.success(res, result.message, result.data);
  } catch (error) {
    return responseHelper.unknownError(res, error.message);
  }
};

// GET /v1/public/tour-packages/states
export const getPublicTourPackageStates = async (req, res) => {
  try {
    const result = await getTourPackageStatesHelper();
    if (!result.status) return responseHelper.badRequest(res, result.message);
    return responseHelper.success(res, result.message, result.data);
  } catch (error) {
    return responseHelper.unknownError(res, error.message);
  }
};

// GET /v1/public/tour-packages/:id
export const getPublicTourPackageDetail = async (req, res) => {
  try {
    const merchantId =
      req.headers?.['x-merchant-id'] ||
      req.headers?.['x-merchant-code'] ||
      req.query.merchantId ||
      req.params.merchantId ||
      req.merchantId ||
      null;
    const result = await getPublicTourPackageDetailHelper(req.params.id, merchantId);
    if (!result.status) return responseHelper.badRequest(res, result.message);
    return responseHelper.success(res, result.message, result.data);
  } catch (error) {
    return responseHelper.unknownError(res, error.message);
  }
};

// POST /v1/public/tour-packages/enquiry
// or POST /v1/public/tour-packages/:packageId/enquiry
export const submitPackageEnquiry = async (req, res) => {
  try {
    const payload = {
      ...req.body,
      packageId: req.params.packageId || req.body.packageId,
    };
    const result = await submitPackageEnquiryHelper(payload);
    if (!result.status) return responseHelper.badRequest(res, result.message);
    return responseHelper.created(res, result.message, result.data);
  } catch (error) {
    return responseHelper.unknownError(res, error.message);
  }
};


