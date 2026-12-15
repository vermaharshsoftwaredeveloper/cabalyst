import responseHelper from '../../../helper/response.helper.js';
import {
  getMerchantTourPackagesHelper,
  createMerchantTourPackageHelper,
  getMerchantTourPackageDetailHelper,
  updateMerchantTourPackageHelper,
  updateMerchantTourPackageStatusHelper,
  deleteMerchantTourPackageHelper,
  getTourPackageStatesHelper,
} from '../../../helper/merchant/tourPackage/tourPackage.helper.js';
import {
  getMerchantPackageEnquiriesHelper,
  getMerchantPackageEnquiryDetailHelper,
  updatePackageEnquiryStatusHelper,
} from '../../../helper/merchant/tourPackage/tourPackageEnquiry.helper.js';

// GET /v1/merchant/tour-packages
export const getTourPackages = async (req, res) => {
  try {
    const result = await getMerchantTourPackagesHelper(req.merchantId || null, req.query);
    if (!result.status) return responseHelper.badRequest(res, result.message);
    return responseHelper.success(res, result.message, result.data);
  } catch (error) {
    return responseHelper.unknownError(res, error.message);
  }
};

// POST /v1/merchant/tour-packages
export const createTourPackage = async (req, res) => {
  try {
    const result = await createMerchantTourPackageHelper(req.merchantId || null, req.body);
    if (!result.status) return responseHelper.badRequest(res, result.message);
    return responseHelper.success(res, result.message, result.data);
  } catch (error) {
    return responseHelper.unknownError(res, error.message);
  }
};

// GET /v1/merchant/tour-packages/states
export const getTourPackageStates = async (req, res) => {
  try {
    const result = await getTourPackageStatesHelper();
    if (!result.status) return responseHelper.badRequest(res, result.message);
    return responseHelper.success(res, result.message, result.data);
  } catch (error) {
    return responseHelper.unknownError(res, error.message);
  }
};

// GET /v1/merchant/tour-packages/:id
export const getTourPackageDetail = async (req, res) => {
  try {
    const result = await getMerchantTourPackageDetailHelper(req.merchantId || null, req.params.id);
    if (!result.status) return responseHelper.badRequest(res, result.message);
    return responseHelper.success(res, result.message, result.data);
  } catch (error) {
    return responseHelper.unknownError(res, error.message);
  }
};

// PUT / PATCH /v1/merchant/tour-packages/:id
export const updateTourPackage = async (req, res) => {
  try {
    const result = await updateMerchantTourPackageHelper(
      req.merchantId || null,
      req.params.id,
      req.body
    );
    if (!result.status) return responseHelper.badRequest(res, result.message);
    return responseHelper.success(res, result.message, result.data);
  } catch (error) {
    return responseHelper.unknownError(res, error.message);
  }
};

// PATCH /v1/merchant/tour-packages/:id/status
export const updateTourPackageStatus = async (req, res) => {
  try {
    const result = await updateMerchantTourPackageStatusHelper(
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

// DELETE /v1/merchant/tour-packages/:id
export const deleteTourPackage = async (req, res) => {
  try {
    const result = await deleteMerchantTourPackageHelper(req.merchantId || null, req.params.id);
    if (!result.status) return responseHelper.badRequest(res, result.message);
    return responseHelper.success(res, result.message, result.data);
  } catch (error) {
    return responseHelper.unknownError(res, error.message);
  }
};

// GET /v1/merchant/tour-packages/enquiries
export const getPackageEnquiries = async (req, res) => {
  try {
    const result = await getMerchantPackageEnquiriesHelper(req.merchantId || null, req.query);
    if (!result.status) return responseHelper.badRequest(res, result.message);
    return responseHelper.success(res, result.message, result.data);
  } catch (error) {
    return responseHelper.unknownError(res, error.message);
  }
};

// GET /v1/merchant/tour-packages/enquiries/:id
export const getPackageEnquiryDetail = async (req, res) => {
  try {
    const result = await getMerchantPackageEnquiryDetailHelper(req.merchantId || null, req.params.id);
    if (!result.status) return responseHelper.badRequest(res, result.message);
    return responseHelper.success(res, result.message, result.data);
  } catch (error) {
    return responseHelper.unknownError(res, error.message);
  }
};

// PATCH /v1/merchant/tour-packages/enquiries/:id/status
export const updatePackageEnquiryStatus = async (req, res) => {
  try {
    const result = await updatePackageEnquiryStatusHelper(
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


