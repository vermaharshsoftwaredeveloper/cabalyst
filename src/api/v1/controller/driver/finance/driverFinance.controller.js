import {
    getDriverWalletHelper,
    getDriverWalletHistoryHelper,
    getDriverEarningsSummaryHelper,
    getDriverRecentEarningsHelper,
    getDriverRewardHistoryHelper,
    redeemDriverRewardCoinsHelper,
    getDriverMerchantGatewaysHelper,
    initiateDriverWalletTopupHelper,
    verifyDriverWalletTopupHelper,
    requestDriverWalletWithdrawalHelper,
    getDriverWithdrawalHistoryHelper,
} from "../../../helper/driver/finance/driverFinance.helper.js";
import {
    getDriverCashCollectionSummaryHelper,
    getDriverCashCollectionHistoryHelper,
} from "../../../helper/driver/finance/driverCashCollection.helper.js";

import {
    success,
    badRequest,
    notFound,
    unknownError,
} from "../../../helper/response.helper.js";

import {
    driverAuthenticationRequiredMessage,
    driverWalletNotFoundMessage,
    driverWalletHistoryNotFoundMessage,
    driverNotFoundMessage,
    driverRewardRedeemInvalidCoinsMessage,
} from "../../../constants/driverMessage.constant.js";

const handleDriverAuthMessages = (res, result) => {
    if (
        result.message === driverAuthenticationRequiredMessage ||
        result.message === "Driver ID (uid) is required." ||
        result.message === driverRewardRedeemInvalidCoinsMessage ||
        result.message === "Insufficient reward coins."
    ) {
        return badRequest(res, result.message, result.data);
    }

    if (
        result.message === driverNotFoundMessage ||
        result.message === driverWalletNotFoundMessage ||
        result.message === driverWalletHistoryNotFoundMessage
    ) {
        return notFound(res, result.message);
    }

    return unknownError(res, result.message);
};

export const getDriverWallet = async (req, res) => {
    try {
        const result = await getDriverWalletHelper(req.user);

        if (!result.status) {
            return handleDriverAuthMessages(res, result);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error("getDriverWallet controller error :", error);
        return unknownError(res, error.message);
    }
};

export const getDriverWalletHistory = async (req, res) => {
    try {
        const result = await getDriverWalletHistoryHelper(req.user, req.query);

        if (!result.status) {
            return handleDriverAuthMessages(res, result);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error("getDriverWalletHistory controller error :", error);
        return unknownError(res, error.message);
    }
};


export const getDriverEarningsSummary = async (req, res) => {
    try {
        const result = await getDriverEarningsSummaryHelper(req.user, req.query);

        if (!result.status) {
            return handleDriverAuthMessages(res, result);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error("getDriverEarningsSummary controller error :", error);
        return unknownError(res, error.message);
    }
};

export const getDriverRecentEarnings = async (req, res) => {
    try {
        const result = await getDriverRecentEarningsHelper(req.user, req.query);

        if (!result.status) {
            return handleDriverAuthMessages(res, result);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error("getDriverRecentEarnings controller error :", error);
        return unknownError(res, error.message);
    }
};

export const redeemDriverRewardCoins = async (req, res) => {
    try {
        const result = await redeemDriverRewardCoinsHelper(req.user, req.body);

        if (!result.status) {
            return handleDriverAuthMessages(res, result);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error("redeemDriverRewardCoins controller error :", error);
        return unknownError(res, error.message);
    }
};

export const getDriverRewardHistory = async (req, res) => {
    try {
        const result = await getDriverRewardHistoryHelper(req.user, req.query);

        if (!result.status) {
            return handleDriverAuthMessages(res, result);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error("getDriverRewardHistory controller error :", error);
        return unknownError(res, error.message);
    }
};

export const getDriverEarningbyDate = async(req,res) => {

    try {
        req.user ={ ...req.params,...req.query}
        const result = await getDriverEarningbyDateHelper(req.user, req.params);

        if (!result.status) {
            return handleDriverAuthMessages(res, result);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error("getDriverEarningbyDate controller error :", error);
        return unknownError(res, error.message);
    }
};

export const getDriverCashSummary = async (req, res) => {
    try {
        const driverId = req.userId || req.user?.uid;
        if (!driverId) {
            return badRequest(res, "Driver authentication required.");
        }

        const result = await getDriverCashCollectionSummaryHelper(driverId);
        return result.status ? success(res, result.message, result.data) : badRequest(res, result.message, result.data);
    } catch (error) {
        console.error("getDriverCashSummary controller error:", error);
        return unknownError(res, error.message);
    }
};

export const getDriverCashHistory = async (req, res) => {
    try {
        const driverId = req.userId || req.user?.uid;
        if (!driverId) {
            return badRequest(res, "Driver authentication required.");
        }

        const result = await getDriverCashCollectionHistoryHelper(driverId, req.query);
        return result.status ? success(res, result.message, result.data) : badRequest(res, result.message, result.data);
    } catch (error) {
        console.error("getDriverCashHistory controller error:", error);
        return unknownError(res, error.message);
    }
};

export const getDriverMerchantGateways = async (req, res) => {
    try {
        const result = await getDriverMerchantGatewaysHelper(req.user);
        if (!result.status) {
            return handleDriverAuthMessages(res, result);
        }
        return success(res, result.message, result.data);
    } catch (error) {
        console.error("getDriverMerchantGateways controller error :", error);
        return unknownError(res, error.message);
    }
};

export const initiateDriverWalletTopup = async (req, res) => {
    try {
        const result = await initiateDriverWalletTopupHelper(req.user, req.body);
        if (!result.status) {
            return badRequest(res, result.message, result.data);
        }
        return success(res, result.message, result.data);
    } catch (error) {
        console.error("initiateDriverWalletTopup controller error :", error);
        return unknownError(res, error.message);
    }
};

export const verifyDriverWalletTopup = async (req, res) => {
    try {
        const result = await verifyDriverWalletTopupHelper(req.user, req.body);
        if (!result.status) {
            return badRequest(res, result.message, result.data);
        }
        return success(res, result.message, result.data);
    } catch (error) {
        console.error("verifyDriverWalletTopup controller error :", error);
        return unknownError(res, error.message);
    }
};

export const requestDriverWalletWithdrawal = async (req, res) => {
    try {
        const result = await requestDriverWalletWithdrawalHelper(req.user, req.body);
        if (!result.status) {
            return badRequest(res, result.message, result.data);
        }
        return success(res, result.message, result.data);
    } catch (error) {
        console.error("requestDriverWalletWithdrawal controller error :", error);
        return unknownError(res, error.message);
    }
};

export const getDriverWithdrawalHistory = async (req, res) => {
    try {
        const result = await getDriverWithdrawalHistoryHelper(req.user, req.query);
        if (!result.status) {
            return handleDriverAuthMessages(res, result);
        }
        return success(res, result.message, result.data);
    } catch (error) {
        console.error("getDriverWithdrawalHistory controller error :", error);
        return unknownError(res, error.message);
    }
};


