import {
    clearDriverEndOfDayDestinationHelper,
    getDriverSettingsHelper,
    resetDriverSettingsHelper,
    upsertDriverSettingsHelper,
} from "../../../helper/driver/settings/driverSettings.helper.js";

import {
    success,
    created,
    badRequest,
    notFound,
    unknownError,
} from "../../../helper/response.helper.js";

import {
    driverSettingsNotFoundMessage,
    driverSettingsLanguageInactiveMessage,
    driverSettingsLanguageNotFoundMessage,
    driverNotFoundMessage,
} from "../../../constants/driverMessage.constant.js";

export const getDriverSettings = async (req, res) => {
    try {
        const result = await getDriverSettingsHelper(req.user);

        if (!result.status) {
            if (result.message === "Driver ID (uid) is required.") {
                return badRequest(res, result.message, result.data);
            }

            if (result.message === driverNotFoundMessage || result.message === driverSettingsNotFoundMessage) {
                return notFound(res, result.message);
            }

            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error("getDriverSettings controller error :", error);
        return unknownError(res, error.message);
    }
};

export const upsertDriverSettings = async (req, res) => {
    try {
        const result = await upsertDriverSettingsHelper(req.user, req.body);

        if (!result.status) {
            if (
                result.message === "Driver ID (uid) is required." ||
                result.message === "Driver settings validation failed." ||
                result.message === driverSettingsLanguageNotFoundMessage ||
                result.message === driverSettingsLanguageInactiveMessage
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
        console.error("upsertDriverSettings controller error :", error);
        return unknownError(res, error.message);
    }
};

export const resetDriverSettings = async (req, res) => {
    try {
        const result = await resetDriverSettingsHelper(req.user);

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
        console.error("resetDriverSettings controller error :", error);
        return unknownError(res, error.message);
    }
};

export const clearDriverEndOfDayDestination = async (req, res) => {
    try {
        const result = await clearDriverEndOfDayDestinationHelper(req.user);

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
        console.error("clearDriverEndOfDayDestination controller error :", error);
        return unknownError(res, error.message);
    }
};
