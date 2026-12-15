import responseHelper from '../../../helper/response.helper.js';
import {
    blockMerchantHelper,
    createMerchantHelper,
    deleteMerchantHelper,
    getAllMerchantsHelper,
    getMerchantDetailsHelper,
    unblockMerchantHelper,
    updateMerchantFeaturesHelper,
    updateMerchantHelper,
    getMerchantWalletOverviewHelper,
    addFundsToMerchantWalletHelper,
    getMerchantTransactionsHelper,
    startMerchantBillingHelper,
} from '../../../helper/admin/manageMerchants/manageMerchants.helper.js';

import {
    merchantNotFoundMessage,
} from '../../../constants/merchantMessage.constant.js';

const sendManageMerchantFailure = (res, result) => {
    if (result.message === merchantNotFoundMessage) {
        return responseHelper.notFound(res, result.message);
    }

    return responseHelper.badRequest(res, result.message);
};

export const createMerchant = async (req, res) => {
    try {
        const result = await createMerchantHelper(req.body, req.userId || null);

        if (!result.status) return sendManageMerchantFailure(res, result);

        return responseHelper.created(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error);
    }
};

export const getAllMerchants = async (req, res) => {
    try {
        const result = await getAllMerchantsHelper(req.query, req.userId || null);

        if (!result.status) return sendManageMerchantFailure(res, result);

        return responseHelper.sendResponse(res, 200, true, result.message, '', result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error);
    }
};

export const getMerchantDetails = async (req, res) => {
    try {
        const { merchantId } = req.query;

        if (!merchantId) {
            return responseHelper.badRequest(res, merchantNotFoundMessage);
        }

        const result = await getMerchantDetailsHelper(merchantId, req.userId || null);

        if (!result.status) {
            return responseHelper.notFound(res, result.message);
        }

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error);
    }
};

export const updateMerchant = async (req, res) => {
    try {
        const { merchantId } = req.body;

        if (!merchantId) {
            return responseHelper.badRequest(res, merchantNotFoundMessage);
        }

        const result = await updateMerchantHelper(merchantId, req.body, req.userId || null);

        if (!result.status) return sendManageMerchantFailure(res, result);

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error);
    }
};

export const updateMerchantFeatures = async (req, res) => {
    try {
        const { merchantId } = req.body;

        if (!merchantId) {
            return responseHelper.badRequest(res, merchantNotFoundMessage);
        }

        const result = await updateMerchantFeaturesHelper(merchantId, req.body, req.userId || null);

        if (!result.status) return sendManageMerchantFailure(res, result);

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error);
    }
};

export const blockMerchant = async (req, res) => {
    try {
        const { merchantId } = req.body;

        if (!merchantId) {
            return responseHelper.badRequest(res, merchantNotFoundMessage);
        }

        const result = await blockMerchantHelper(merchantId, req.body, req.userId || null);

        if (!result.status) return sendManageMerchantFailure(res, result);

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error);
    }
};

export const unblockMerchant = async (req, res) => {
    try {
        const { merchantId } = req.body;

        if (!merchantId) {
            return responseHelper.badRequest(res, merchantNotFoundMessage);
        }

        const result = await unblockMerchantHelper(merchantId, req.userId || null);

        if (!result.status) return sendManageMerchantFailure(res, result);

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error);
    }
};

export const deleteMerchant = async (req, res) => {
    try {
        const { merchantId } = req.body;

        if (!merchantId) {
            return responseHelper.badRequest(res, merchantNotFoundMessage);
        }

        const result = await deleteMerchantHelper(merchantId, req.userId || null);

        if (!result.status) return sendManageMerchantFailure(res, result);

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error);
    }
};

export const getMerchantWalletOverview = async (req, res) => {
    try {
        const { merchantId } = req.params;

        if (!merchantId) {
            return responseHelper.badRequest(res, merchantNotFoundMessage);
        }

        const result = await getMerchantWalletOverviewHelper(merchantId, req.userId || null);

        if (!result.status) return sendManageMerchantFailure(res, result);

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error);
    }
};

export const addFundsToMerchantWallet = async (req, res) => {
    try {
        const { merchantId } = req.params;

        if (!merchantId) {
            return responseHelper.badRequest(res, merchantNotFoundMessage);
        }

        const result = await addFundsToMerchantWalletHelper(merchantId, req.body, req.userId || null);

        if (!result.status) return sendManageMerchantFailure(res, result);

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error);
    }
};

export const getMerchantTransactions = async (req, res) => {
    try {
        const { merchantId } = req.params;

        if (!merchantId) {
            return responseHelper.badRequest(res, merchantNotFoundMessage);
        }

        const result = await getMerchantTransactionsHelper(merchantId, req.query, req.userId || null);

        if (!result.status) return sendManageMerchantFailure(res, result);

        return responseHelper.sendResponse(res, 200, true, result.message, '', result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error);
    }
};

export const startMerchantBilling = async (req, res) => {
    try {
        const merchantId = req.params?.merchantId || req.body?.merchantId;
        if (!merchantId) {
            return responseHelper.badRequest(res, merchantNotFoundMessage);
        }

        const result = await startMerchantBillingHelper(merchantId, req.body || {}, req.userId || null);
        if (!result.status) return sendManageMerchantFailure(res, result);

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error);
    }
};
