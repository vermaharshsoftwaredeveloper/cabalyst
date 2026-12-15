import {
    markDriverBookingArrivedHelper,
    startDriverBookingHelper,
    startDriverReturnTripHelper,
    completeDriverBookingHelper,
    collectDriverCashPaymentHelper,
    cancelDriverBookingHelper,
    markDriverBookingNoShowHelper,
    switchDriverParcelPayAtDropHelper,
    markDriverBookingStopArrivedHelper,
    completeDriverBookingStopHelper,
    submitDriverBookingReviewHelper,
    skipDriverBookingReviewHelper,
} from "../../../helper/driver/booking/bookingLifecycle.helper.js";

import {
    success,
    badRequest,
    notFound,
    unknownError,
    conflict,
    forbidden,
} from "../../../helper/response.helper.js";

import {
    driverBookingActionsDisabledMessage,
    driverCashRideCollectionOnlyMessage,
    driverCashRideCollectionAfterCompleteMessage,
    driverCashRideCollectionInProgressMessage,
} from "../../../constants/driverMessage.constant.js";

const getDriverId = (req) => req.userId || null;

export const markDriverBookingArrived = async (req, res) => {
    try {
        const result = await markDriverBookingArrivedHelper(
            req.params.bookingId,
            getDriverId(req),
        );

        if (!result.status) {
            if (result.message === driverBookingActionsDisabledMessage) {
                return forbidden(res, result.message);
            }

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

            if (
                result.message === "Booking is not eligible for arrived update." ||
                result.message === "Scheduled booking cannot be marked arrived yet."
            ) {
                return conflict(res, result.message);
            }

            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error("markDriverBookingArrived controller error :", error);
        return unknownError(res, error.message);
    }
};

export const startDriverBooking = async (req, res) => {
    try {
        const result = await startDriverBookingHelper(
            req.params.bookingId,
            getDriverId(req),
            req.body?.rideOtp,
        );

        if (!result.status) {
            if (result.message === driverBookingActionsDisabledMessage) {
                return forbidden(res, result.message);
            }

            if (
                result.message === "Driver ID (uid) is required." ||
                result.message === "Booking id is required." ||
                result.message === "Ride OTP is required."
            ) {
                return badRequest(res, result.message, result.data);
            }

            if (
                result.message === "Driver not found." ||
                result.message === "Driver booking not found."
            ) {
                return notFound(res, result.message);
            }

            if (
                result.message === "Booking is not eligible for ride start." ||
                result.message === "Invalid ride OTP."
            ) {
                return conflict(res, result.message);
            }

            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error("startDriverBooking controller error :", error);
        return unknownError(res, error.message);
    }
};

export const completeDriverBooking = async (req, res) => {
    try {
        const result = await completeDriverBookingHelper(
            req.params.bookingId,
            getDriverId(req),
            req.body,
        );

        if (!result.status) {
            if (result.message === driverBookingActionsDisabledMessage) {
                return forbidden(res, result.message);
            }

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

            if (result.message === "Booking is not eligible for ride completion.") {
                return conflict(res, result.message);
            }

            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error("completeDriverBooking controller error :", error);
        return unknownError(res, error.message);
    }
};

export const collectDriverCashPayment = async (req, res) => {
    try {
        const result = await collectDriverCashPaymentHelper(
            req.params.bookingId,
            getDriverId(req),
            req.body?.paymentTransactionId || req.body?.cashReceiptId || null,
        );

        if (!result.status) {
            if (result.message === driverBookingActionsDisabledMessage) {
                return forbidden(res, result.message);
            }

            if (
                result.message === "Driver ID (uid) is required." ||
                result.message === "Booking id is required."
            ) {
                return badRequest(res, result.message, result.data);
            }

            if (
                result.message === "Driver not found." ||
                result.message === "Driver booking not found." ||
                result.message === driverCashRideCollectionOnlyMessage ||
                result.message === driverCashRideCollectionAfterCompleteMessage ||
                result.message === driverCashRideCollectionInProgressMessage
            ) {
                return conflict(res, result.message);
            }

            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error("collectDriverCashPayment controller error :", error);
        return unknownError(res, error.message);
    }
};

export const cancelDriverBooking = async (req, res) => {
    try {
        const result = await cancelDriverBookingHelper(
            req.params.bookingId,
            getDriverId(req),
            req.body,
        );

        if (!result.status) {
            if (result.message === driverBookingActionsDisabledMessage) {
                return forbidden(res, result.message);
            }

            if (
                result.message === "Driver ID (uid) is required." ||
                result.message === "Booking id is required." ||
                result.message === "Cancel reason is required." ||
                result.message === "Cancel note is required for other reason."
            ) {
                return badRequest(res, result.message, result.data);
            }

            if (
                result.message === "Driver not found." ||
                result.message === "Driver booking not found."
            ) {
                return notFound(res, result.message);
            }

            if (result.message === "Booking is not eligible for cancel.") {
                return conflict(res, result.message);
            }

            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error("cancelDriverBooking controller error :", error);
        return unknownError(res, error.message);
    }
};

export const startDriverReturnTrip = async (req, res) => {
    try {
        const result = await startDriverReturnTripHelper(
            req.params.bookingId,
            getDriverId(req),
        );

        if (!result.status) {
            if (result.message === driverBookingActionsDisabledMessage) {
                return forbidden(res, result.message);
            }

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

            if (result.message === "Booking is not eligible for return trip start.") {
                return conflict(res, result.message);
            }

            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error("startDriverReturnTrip controller error :", error);
        return unknownError(res, error.message);
    }
};

export const markDriverBookingNoShow = async (req, res) => {
    try {
        const result = await markDriverBookingNoShowHelper(
            req.params.bookingId,
            getDriverId(req),
        );

        if (!result.status) {
            if (result.message === driverBookingActionsDisabledMessage) {
                return forbidden(res, result.message);
            }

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

            if (result.message === "Booking is not eligible for no-show.") {
                return conflict(res, result.message);
            }

            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error("markDriverBookingNoShow controller error :", error);
        return unknownError(res, error.message);
    }
};

export const switchDriverParcelPayAtDrop = async (req, res) => {
    try {
        const result = await switchDriverParcelPayAtDropHelper(
            req.params.bookingId,
            getDriverId(req),
        );

        if (!result.status) {
            if (result.message === driverBookingActionsDisabledMessage) {
                return forbidden(res, result.message);
            }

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

            return conflict(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error("switchDriverParcelPayAtDrop controller error :", error);
        return unknownError(res, error.message);
    }
};


export const markDriverBookingStopArrived = async (req, res) => {
    try {
        const bookingId = req.params.bookingId;
        const stopOrder = req.params.stopOrder || req.body?.stopOrder || req.body?.order;
        const result = await markDriverBookingStopArrivedHelper(
            bookingId,
            getDriverId(req),
            stopOrder
        );

        if (!result.status) {
            if (result.message === driverBookingActionsDisabledMessage) {
                return forbidden(res, result.message);
            }
            return badRequest(res, result.message, result.data);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error("markDriverBookingStopArrived controller error:", error);
        return unknownError(res, error.message);
    }
};

export const completeDriverBookingStop = async (req, res) => {
    try {
        const bookingId = req.params.bookingId;
        const stopOrder = req.params.stopOrder || req.body?.stopOrder || req.body?.order;
        const result = await completeDriverBookingStopHelper(
            bookingId,
            getDriverId(req),
            stopOrder
        );

        if (!result.status) {
            if (result.message === driverBookingActionsDisabledMessage) {
                return forbidden(res, result.message);
            }
            return badRequest(res, result.message, result.data);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error("completeDriverBookingStop controller error:", error);
        return unknownError(res, error.message);
    }
};

export const rateDriverBookingPassenger = async (req, res) => {
    try {
        const result = await submitDriverBookingReviewHelper(
            req.params.bookingId,
            getDriverId(req),
            req.body,
        );

        if (!result.status) {
            if (result.message === driverBookingActionsDisabledMessage) {
                return forbidden(res, result.message);
            }
            if (
                result.message === "Driver ID (uid) is required." ||
                result.message === "Booking id is required." ||
                result.message === "Rating must be an integer between 1 and 5." ||
                result.message === "Ride must be completed before rating passenger."
            ) {
                return badRequest(res, result.message, result.data);
            }
            if (
                result.message === "Driver not found." ||
                result.message === "Driver booking not found." ||
                result.message === "Passenger not found for this booking."
            ) {
                return notFound(res, result.message);
            }
            if (result.message === "Review already submitted for this booking.") {
                return conflict(res, result.message, result.data);
            }
            return badRequest(res, result.message, result.data);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error("rateDriverBookingPassenger controller error:", error);
        return unknownError(res, error.message);
    }
};

export const skipDriverBookingPassengerReview = async (req, res) => {
    try {
        const result = await skipDriverBookingReviewHelper(
            req.params.bookingId,
            getDriverId(req),
        );

        if (!result.status) {
            if (result.message === driverBookingActionsDisabledMessage) {
                return forbidden(res, result.message);
            }
            if (
                result.message === "Driver ID (uid) is required." ||
                result.message === "Booking id is required." ||
                result.message === "Ride must be completed before skipping review."
            ) {
                return badRequest(res, result.message, result.data);
            }
            if (
                result.message === "Driver not found." ||
                result.message === "Driver booking not found."
            ) {
                return notFound(res, result.message);
            }
            return badRequest(res, result.message, result.data);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error("skipDriverBookingPassengerReview controller error:", error);
        return unknownError(res, error.message);
    }
};
