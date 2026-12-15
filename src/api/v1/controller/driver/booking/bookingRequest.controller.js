

import {
    getAllDriverBookingRequestsHelper,
    getDriverBookingRequestByIdHelper,
    acceptDriverBookingRequestHelper,
    rejectDriverBookingRequestHelper,
} from "../../../helper/driver/booking/bookingRequest.helper.js";

import {
    success,
    badRequest,
    notFound,
    unknownError,
    conflict,
    forbidden,
} from "../../../helper/response.helper.js";

import { driverBookingActionsDisabledMessage } from "../../../constants/driverMessage.constant.js";

const getDriverId = (req) => req.userId || null;

export const getAllDriverBookingRequests = async (req, res) => {
    try {
        const result = await getAllDriverBookingRequestsHelper(
            getDriverId(req),
            req.query?.mode,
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
        console.error("getAllDriverBookingRequests controller error :", error);
        return unknownError(res, error.message);
    }
};

export const getDriverBookingRequestById = async (req, res) => {
    try {
        const result = await getDriverBookingRequestByIdHelper(req.params.id, getDriverId(req));

        if (!result.status) {
            if (
                result.message === "Driver ID (uid) is required." ||
                result.message === "Booking request id is required."
            ) {
                return badRequest(res, result.message, result.data);
            }

            if (
                result.message === "Driver not found." ||
                result.message === "Booking request not found."
            ) {
                return notFound(res, result.message);
            }

            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error("getDriverBookingRequestById controller error :", error);
        return unknownError(res, error.message);
    }
};

export const acceptDriverBookingRequest = async (req, res) => {
    try {
        const result = await acceptDriverBookingRequestHelper(req.params.id, getDriverId(req));

        if (!result.status) {
            if (result.message === driverBookingActionsDisabledMessage) {
                return forbidden(res, result.message);
            }

            if (
                result.message === "Driver ID (uid) is required." ||
                result.message === "Booking request id is required." ||
                result.message === "Driver must be online to accept booking." ||
                result.message === "Driver is not available to accept booking."
            ) {
                return badRequest(res, result.message, result.data);
            }

            if (
                result.message === "Driver not found." ||
                result.message === "Booking request not found."
            ) {
                return notFound(res, result.message);
            }

            if (
                result.message === "Booking request is already responded." ||
                result.message === "Booking is already assigned to another driver." ||
                result.message === "Booking is not eligible for accept."
            ) {
                return conflict(res, result.message);
            }

            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error("acceptDriverBookingRequest controller error :", error);
        return unknownError(res, error.message);
    }
};

export const rejectDriverBookingRequest = async (req, res) => {
    try {
        const result = await rejectDriverBookingRequestHelper(req.params.id, getDriverId(req));

        if (!result.status) {
            if (result.message === driverBookingActionsDisabledMessage) {
                return forbidden(res, result.message);
            }

            if (
                result.message === "Driver ID (uid) is required." ||
                result.message === "Booking request id is required."
            ) {
                return badRequest(res, result.message, result.data);
            }

            if (
                result.message === "Driver not found." ||
                result.message === "Booking request not found."
            ) {
                return notFound(res, result.message);
            }

            if (result.message === "Booking request is already responded.") {
                return conflict(res, result.message);
            }

            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error("rejectDriverBookingRequest controller error :", error);
        return unknownError(res, error.message);
    }
};
