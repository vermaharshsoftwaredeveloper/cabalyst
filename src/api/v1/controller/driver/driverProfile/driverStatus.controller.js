

import {
    getDriverStatusHelper,
    toggleDriverStatusHelper,
    getDriverStatusActivityHelper,
} from "../../../helper/driver/driverProfile/driverStatus.helper.js";

import {
    success,
    badRequest,
    notFound,
    unknownError,
} from "../../../helper/response.helper.js";

import {
    driverNotFoundMessage,
} from "../../../constants/driverMessage.constant.js";

export const getDriverStatus = async (req, res) => {
    try {
        const driverId = req.userId;

        const result = await getDriverStatusHelper(driverId);

        if (!result.status) {
            if (result.message === driverNotFoundMessage) {
                return notFound(res, result.message);
            }

            return badRequest(res, result.message, result.data);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.log("getDriverStatus controller error =>", error);
        return unknownError(res, error.message);
    }
};

export const toggleDriverStatus = async (req, res) => {
    try {
        const driverId = req.userId;

        const result = await toggleDriverStatusHelper(driverId, req.body);

        if (!result.status) {
            if (result.message === driverNotFoundMessage) {
                return notFound(res, result.message);
            }

            return badRequest(res, result.message, result.data);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.log("toggleDriverStatus controller error =>", error);
        return unknownError(res, error.message);
    }
};

export const getDriverStatusActivity = async (req, res) => {
    try {
        const driverId = req.userId;

        const result = await getDriverStatusActivityHelper(driverId);

        if (!result.status) {
            if (result.message === driverNotFoundMessage) {
                return notFound(res, result.message);
            }

            return badRequest(res, result.message, result.data);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.log("getDriverStatusActivity controller error =>", error);
        return unknownError(res, error.message);
    }
};
