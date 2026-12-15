

import {
    getDriverActiveBookingHelper,
    getDriverBookingByIdHelper,
    getDriverBookingHistoryHelper,
    getDriverCancellationReasonsHelper,
    getDriverScheduledBookingHelper,
    getDriverUpcomingAndOngoingRidesHelper,
    getDriverCleanBookingByIdHelper,
    updateDriverRideStatusHelper,
} from "../../../helper/driver/booking/driverBooking.helper.js";
import { getBookingChatHistoryHelper } from "../../../helper/user/booking/unifiedBooking.helper.js";

import {
    success,
    badRequest,
    notFound,
    forbidden,
    unknownError,
} from "../../../helper/response.helper.js";

import {
    driverBookingHistoryNotFoundMessage,
    driverScheduledBookingNotFoundMessage,
    driverNotFoundMessage,
    driverActiveBookingNotFoundMessage,
} from "../../../constants/driverMessage.constant.js";

const getDriverId = (req) => req.userId || null;

export const getDriverActiveBooking = async (req, res) => {
    try {
        const result = await getDriverActiveBookingHelper(getDriverId(req));

        if (!result.status) {
            if (result.message === "Driver ID (uid) is required.") {
                return badRequest(res, result.message, result.data);
            }

            if (result.message === driverNotFoundMessage || result.message === "Driver not found.") {
                return notFound(res, result.message);
            }

            if (
                result.message === driverActiveBookingNotFoundMessage ||
                result.message === "No active booking found for driver."
            ) {
                return success(res, result.message, null);
            }

            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error("getDriverActiveBooking controller error :", error);
        return unknownError(res, error.message);
    }
};

export const getDriverBookingById = async (req, res) => {
    try {
        const result = await getDriverBookingByIdHelper(
            req.params.bookingId,
            getDriverId(req),
        );

        if (!result.status) {
            if (
                result.message === "Driver ID (uid) is required." ||
                result.message === "Booking id is required."
            ) {
                return badRequest(res, result.message, result.data);
            }

            if (
                result.message === "Driver not found." ||
                result.message === "Driver booking not found."
            ) {
                return notFound(res, result.message);
            }

            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error("getDriverBookingById controller error :", error);
        return unknownError(res, error.message);
    }
};

export const getDriverBookingHistory = async (req, res) => {
    try {
        const result = await getDriverBookingHistoryHelper(getDriverId(req), req.query);

        if (!result.status) {
            if (result.message === "Driver ID (uid) is required.") {
                return badRequest(res, result.message, result.data);
            }

            if (
                result.message === driverNotFoundMessage ||
                result.message === driverBookingHistoryNotFoundMessage
            ) {
                return notFound(res, result.message);
            }

            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error("getDriverBookingHistory controller error :", error);
        return unknownError(res, error.message);
    }
};

export const getDriverScheduledBooking = async (req, res) => {
    try {
        const result = await getDriverScheduledBookingHelper(getDriverId(req), req.query);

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
        console.error("getDriverScheduledBooking controller error :", error);
        return unknownError(res, error.message);
    }
};

export const getDriverCancellationReasons = async (_req, res) => {
    try {
        const result = await getDriverCancellationReasonsHelper();

        if (!result.status) {
            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error("getDriverCancellationReasons controller error :", error);
        return unknownError(res, error.message);
    }
};

export const getDriverRides = async (req, res) => {
    try {
        const result = await getDriverUpcomingAndOngoingRidesHelper(
            getDriverId(req),
            req.merchantId || null,
        );

        if (!result.status) {
            if (result.message === "Driver ID (uid) is required.") {
                return badRequest(res, result.message, result.data);
            }
            if (result.message === "Driver not found.") {
                return notFound(res, result.message);
            }
            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error("getDriverRides controller error:", error);
        return unknownError(res, error.message);
    }
};

export const getDriverRideById = async (req, res) => {
    try {
        const result = await getDriverCleanBookingByIdHelper(
            req.params.bookingId,
            getDriverId(req),
            req.merchantId || null,
        );

        if (!result.status) {
            if (
                result.message === "Driver ID (uid) is required." ||
                result.message === "Booking id is required."
            ) {
                return badRequest(res, result.message, result.data);
            }

            if (
                result.message === "Driver not found." ||
                result.message === "Driver booking not found."
            ) {
                return notFound(res, result.message);
            }

            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error("getDriverRideById controller error:", error);
        return unknownError(res, error.message);
    }
};

export const updateDriverRideStatus = async (req, res) => {
    try {
        const result = await updateDriverRideStatusHelper(
            req.params.bookingId,
            getDriverId(req),
            req.body,
            req.merchantId || null,
        );

        if (!result.status) {
            if (result.code === 403 || String(result.message).toLowerCase().includes("not authorized")) {
                return forbidden(res, result.message, "", result.data || {});
            }
            if (result.code === 404 || String(result.message).toLowerCase().includes("not found")) {
                return notFound(res, result.message);
            }
            if (
                result.code === 400 ||
                String(result.message).toLowerCase().includes("required") ||
                String(result.message).toLowerCase().includes("invalid") ||
                String(result.message).toLowerCase().includes("cannot") ||
                String(result.message).toLowerCase().includes("already")
            ) {
                return badRequest(res, result.message, result.data);
            }

            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error("updateDriverRideStatus controller error:", error);
        return unknownError(res, error.message);
    }
};

export const startDriverRide = async (req, res) => {
    req.body = { ...req.body, action: "START" };
    return updateDriverRideStatus(req, res);
};

export const completeDriverRide = async (req, res) => {
    req.body = { ...req.body, action: "COMPLETE" };
    return updateDriverRideStatus(req, res);
};

export const getDriverBookingChat = async (req, res) => {
    try {
        const driverId = getDriverId(req);
        const bookingId = req.params.bookingId || req.query.bookingId || null;
        const result = await getBookingChatHistoryHelper(driverId, 'DRIVER', bookingId, req.merchantId || null);
        if (!result.status) {
            return badRequest(res, result.message, result.data);
        }
        return success(res, result.message, result.data);
    } catch (error) {
        return unknownError(res, error.message);
    }
};


