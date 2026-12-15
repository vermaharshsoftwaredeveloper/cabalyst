import {
    deleteDriverBankDetailsHelper,
    getDriverBankDetailsHelper,
    upsertDriverBankDetailsHelper,
} from "../../../helper/driver/bankDetails/driverBankDetails.helper.js";

import {
    success,
    created,
    badRequest,
    notFound,
    unknownError,
} from "../../../helper/response.helper.js";

import {
    driverBankDetailsNotFoundMessage,
    driverNotFoundMessage,
} from "../../../constants/driverMessage.constant.js";

export const getDriverBankDetails = async (req, res) => {
    try {
        const result = await getDriverBankDetailsHelper(req.user);

        if (!result.status) {
            if (result.message === "Driver ID (uid) is required.") {
                return badRequest(res, result.message, result.data);
            }

            if (result.message === driverNotFoundMessage || result.message === driverBankDetailsNotFoundMessage) {
                return notFound(res, result.message);
            }

            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error("getDriverBankDetails controller error :", error);
        return unknownError(res, error.message);
    }
};

export const upsertDriverBankDetails = async (req, res) => {
    try {
        const result = await upsertDriverBankDetailsHelper(req.user, req.body);

        if (!result.status) {
            if (
                result.message === "Driver ID (uid) is required." ||
                result.message === "Driver bank details validation failed."
            ) {
                return badRequest(res, result.message, result.data);
            }

            if (result.message === driverNotFoundMessage) {
                return notFound(res, result.message);
            }

            return unknownError(res, result.message);
        }

        return created(res, result.message, result.data);
    } catch (error) {
        console.error("upsertDriverBankDetails controller error :", error);
        return unknownError(res, error.message);
    }
};

export const deleteDriverBankDetails = async (req, res) => {
    try {
        const result = await deleteDriverBankDetailsHelper(req.user);

        if (!result.status) {
            if (result.message === "Driver ID (uid) is required.") {
                return badRequest(res, result.message, result.data);
            }

            if (result.message === driverNotFoundMessage || result.message === driverBankDetailsNotFoundMessage) {
                return notFound(res, result.message);
            }

            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error("deleteDriverBankDetails controller error :", error);
        return unknownError(res, error.message);
    }
};
