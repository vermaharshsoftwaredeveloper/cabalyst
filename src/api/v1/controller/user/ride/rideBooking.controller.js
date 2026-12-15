import {
    bookRideHelper,
    getActiveBookingHelper,
    getBookingDetailsHelper,
    cancelBookingHelper,
    getBookingStatusHelper,
    getBookingHistoryHelper,
    getScheduledRideHelper,
    rateDriverHelper,
    skipRatingHelper,
    applyPromoCodeHelper,
    removePromoCodeHelper,
    applyRewardCoinsHelper,
    removeRewardCoinsHelper,
    getDriverLocationHelper,
    onlinePayHelper,
} from '../../../helper/user/ride/rideBooking.helper.js'; 

import {
    success,
    badRequest,
    notFound,
    unknownError,
} from '../../../helper/response.helper.js';

export const bookRide = async (req, res) => {
    try {
        const result = await bookRideHelper(req.user, req.body);

        if (!result.status) {
            if (
                result.message === 'Validation failed' ||
                result.message === 'Pickup and drop locations are required.' ||
                result.message === 'Vehicle category is required.'
            ) {
                return badRequest(res, result.message, result.data);
            }

            if (result.message === 'Passenger profile not found.') {
                return notFound(res, result.message);
            }

            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error('bookRide controller error :', error);
        return unknownError(res, error.message);
    }
};

export const getActiveBooking = async (req, res) => {
    try {
        const result = await getActiveBookingHelper(req.user);

        if (!result.status) {
            if (result.message === 'No active booking found') {
                return notFound(res, result.message);
            }

            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error('getActiveBooking controller error :', error);
        return unknownError(res, error.message);
    }
};

export const getBookingDetails = async (req, res) => {
    try {
        const bookingId = req.query.bookingId || req.params.bookingId;
        const result = await getBookingDetailsHelper(req.user, bookingId);

        if (!result.status) {
            if (result.message === 'Booking ID is required.') {
                return badRequest(res, result.message, result.data);
            }

            if (result.message === 'Booking not found.') {
                return notFound(res, result.message);
            }

            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error('getBookingDetails controller error :', error);
        return unknownError(res, error.message);
    }
};

export const cancelBooking = async (req, res) => {
    try {
        const bookingId = req.body?.bookingId || req.params.bookingId;
        const result = await cancelBookingHelper(req.user, bookingId);

        if (!result.status) {
            if (
                result.message === 'Booking ID is required.' ||
                result.message === 'Booking cannot be cancelled in current status.'
            ) {
                return badRequest(res, result.message, result.data);
            }

            if (result.message === 'Booking not found.') {
                return notFound(res, result.message);
            }

            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error('cancelBooking controller error :', error);
        return unknownError(res, error.message);
    }
};

export const getBookingStatus = async (req, res) => {
    try {
        const bookingId = req.query.bookingId || req.params.bookingId;
        const result = await getBookingStatusHelper(req.user, bookingId);

        if (!result.status) {
            if (result.message === 'Booking ID is required.') {
                return badRequest(res, result.message, result.data);
            }

            if (result.message === 'Booking not found.') {
                return notFound(res, result.message);
            }

            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error('getBookingStatus controller error :', error);
        return unknownError(res, error.message);
    }
};

export const getBookingHistory = async (req, res) => {
    try {
        const result = await getBookingHistoryHelper(req.user);

        if (!result.status) {
            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error('getBookingHistory controller error :', error);
        return unknownError(res, error.message);
    }
};

export const getScheduledRide = async (req, res) => {
    try {
        const result = await getScheduledRideHelper(req.user);

        if (!result.status) {
            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error('getScheduledRide controller error :', error);
        return unknownError(res, error.message);
    }
};

export const rateDriver = async (req, res) => {
    try {
        const result = await rateDriverHelper(req.user, req.body);

        if (!result.status) {
            if (
                result.message === 'Validation failed' ||
                result.message === 'Booking not found.'
            ) {
                return badRequest(res, result.message, result.data);
            }

            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        return unknownError(res, error.message);
    }
};

export const skipRating = async (req, res) => {
    try {
        const result = await skipRatingHelper(req.user, req.body.bookingId);

        if (!result.status) {
            if (
                result.message === 'Booking ID is required.' ||
                result.message === 'Booking not found.'
            ) {
                return badRequest(res, result.message, result.data);
            }

            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        return unknownError(res, error.message);
    }
};

export const applyPromoCode = async (req, res) => {
    try {
        const result = await applyPromoCodeHelper(req.user, req.body);

        if (!result.status) {
            if (
                result.message === 'Validation failed' ||
                result.message === 'Invalid promo code.' ||
                result.message === 'Promo code expired.'
            ) {
                return badRequest(res, result.message, result.data);
            }

            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        return unknownError(res, error.message);
    }
};

export const getDriverLocation = async (req, res) => {
    try {
        const result = await getDriverLocationHelper(req.user, req.body.bookingId);

        if (!result.status) {
            if (
                result.message === 'Booking ID is required.' ||
                result.message === 'Failed to fetch driver location.'
            ) {
                return badRequest(res, result.message, result.data);
            }

            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        return unknownError(res, error.message);
    }
};

export const removePromoCode = async (req, res) => {
    try {
        const result = await removePromoCodeHelper(req.user, req.body);

        if (!result.status) {
            if (
                result.message === 'Validation failed' ||
                result.message === 'Booking not found.'
            ) {
                return badRequest(res, result.message, result.data);
            }

            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        return unknownError(res, error.message);
    }
};

export const applyRewardCoins = async (req, res) => {
    try {
        const result = await applyRewardCoinsHelper(req.user, req.body);

        if (!result.status) {
            if (
                result.message === 'Validation failed' ||
                result.message === 'Booking not found.' ||
                result.message === 'Reward redemption is currently disabled.' ||
                result.message === 'Insufficient reward coins.' ||
                result.message === 'Invalid reward coin amount.'
            ) {
                return badRequest(res, result.message, result.data);
            }

            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        return unknownError(res, error.message);
    }
};

export const removeRewardCoins = async (req, res) => {
    try {
        const result = await removeRewardCoinsHelper(req.user, req.body);

        if (!result.status) {
            if (
                result.message === 'Validation failed' ||
                result.message === 'Booking not found.'
            ) {
                return badRequest(res, result.message, result.data);
            }

            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        return unknownError(res, error.message);
    }
};

export const onlinePay = async (req, res) => {
    try {
        const result = await onlinePayHelper(req.user, req.body);

        if (!result.status) {
            if (
                result.message === 'Validation failed' ||
                result.message === 'Booking not found.'
            ) {
                return badRequest(res, result.message, result.data);
            }

            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        return unknownError(res, error.message);
    }
};

export const initiateRidePayment = async (req, res) => {
    try {
        const { bookingId, amount, currency } = req.body;
        if (!bookingId || !amount) {
            return badRequest(res, 'Booking ID and amount are required.');
        }
        
        // Import service dynamically or at the top of file. Since we want a self-contained addition, we can import or use relative import:
        const { initiatePayment } = await import('../../../services/payment/payment.service.js');
        const result = await initiatePayment(req.merchantId, bookingId, amount, currency);
        
        if (!result.status) return badRequest(res, result.message);
        return success(res, result.message, result.data);
    } catch (error) {
        console.error('initiateRidePayment error:', error);
        return unknownError(res, error.message);
    }
};

export const verifyRidePayment = async (req, res) => {
    try {
        const { bookingId, gatewayPayload } = req.body;
        if (!bookingId || !gatewayPayload) {
            return badRequest(res, 'Booking ID and gateway payload are required.');
        }
        
        const { verifyPayment } = await import('../../../services/payment/payment.service.js');
        const result = await verifyPayment(req.merchantId, bookingId, gatewayPayload);
        
        if (!result.status) return badRequest(res, result.message);
        return success(res, result.message, result.data);
    } catch (error) {
        console.error('verifyRidePayment error:', error);
        return unknownError(res, error.message);
    }
};

