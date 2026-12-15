import {
    getDriverReferralSummaryHelper,
    getDriverReferralHistoryHelper,
} from "../../../helper/driver/referral/driverReferral.helper.js";

import {
    success,
    badRequest,
    notFound,
    unknownError,
} from "../../../helper/response.helper.js";

import {
    driverNotFoundMessage,
} from "../../../constants/driverMessage.constant.js";

export const getDriverReferralSummary = async (req, res) => {
    try {
        const result = await getDriverReferralSummaryHelper(req.user, req.query);

        if (!result.status) {
            if (result.message === "Driver ID (uid) is required.") {
                return badRequest(res, result.message, result.data);
            }

            if (result.message === driverNotFoundMessage) {
                return notFound(res, result.message);
            }

            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error("getDriverReferralSummary controller error :", error);
        return unknownError(res, error.message);
    }
};

export const getDriverReferralHistory = async (req, res) => {
    try {
        const result = await getDriverReferralHistoryHelper(req.user, req.query);

        if (!result.status) {
            if (result.message === "Driver ID (uid) is required.") {
                return badRequest(res, result.message, result.data);
            }

            if (result.message === driverNotFoundMessage) {
                return notFound(res, result.message);
            }

            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error("getDriverReferralHistory controller error :", error);
        return unknownError(res, error.message);
    }
};
