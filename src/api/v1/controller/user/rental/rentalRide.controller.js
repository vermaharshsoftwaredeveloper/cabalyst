import {
    rentalRideFareEstimateHelper,
    bookRentalRideHelper,
    updateRentalRideHelper,
    getRentalRideDetailsHelper,
    getRentalRideHistoryHelper,
    cancelRentalRideHelper,
    getRentalRideStatusHelper,
    getRentalRideTrackingHelper,
    applyRentalRidePromoHelper,
    removeRentalRidePromoHelper,
    applyRentalRideRewardHelper,
    removeRentalRideRewardHelper,
} from '../../../helper/user/rental/rentalRide.helper.js';
import {
    success,
    created,
    badRequest,
    notFound,
    unknownError,
} from '../../../helper/response.helper.js';

export const rentalRideFareEstimate = async (req, res) => {
    try {
        const result = await rentalRideFareEstimateHelper(req.user, req.body);

        if (!result.status) {
            return badRequest(res, result.message, result.data);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        return unknownError(res, error);
    }
};

export const bookRentalRide = async (req, res) => {
    try {
        const result = await bookRentalRideHelper(req.user, req.body);

        if (!result.status) {
            if (result.message === 'Passenger profile not found.') {
                return notFound(res, result.message);
            }

            return badRequest(res, result.message, result.data);
        }

        return created(res, result.message, result.data);
    } catch (error) {
        return unknownError(res, error);
    }
};

export const updateRentalRide = async (req, res) => {
    try {
        const result = await updateRentalRideHelper(req.user, req.body);

        if (!result.status) {
            if (result.message === 'Rental ride not found.') {
                return notFound(res, result.message);
            }

            return badRequest(res, result.message, result.data);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        return unknownError(res, error);
    }
};

export const getRentalRideDetails = async (req, res) => {
    try {
        const bookingId = req.query.bookingId || req.params.bookingId;
        const result = await getRentalRideDetailsHelper(req.user, bookingId);

        if (!result.status) {
            if (result.message === 'Rental ride not found.') {
                return notFound(res, result.message);
            }

            return badRequest(res, result.message, result.data);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        return unknownError(res, error);
    }
};

export const getRentalRideHistory = async (req, res) => {
    try {
        const result = await getRentalRideHistoryHelper(req.user, req.query);

        if (!result.status) {
            return badRequest(res, result.message, result.data);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        return unknownError(res, error);
    }
};

export const cancelRentalRide = async (req, res) => {
    try {
        const body = {
            bookingId: req.body.bookingId || req.params.bookingId,
            cancellationReason: req.body.cancellationReason,
        };
        const result = await cancelRentalRideHelper(req.user, body);

        if (!result.status) {
            if (result.message === 'Rental ride not found.') {
                return notFound(res, result.message);
            }

            return badRequest(res, result.message, result.data);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        return unknownError(res, error);
    }
};

export const getRentalRideStatus = async (req, res) => {
    try {
        const bookingId = req.query.bookingId || req.params.bookingId;
        const result = await getRentalRideStatusHelper(req.user, bookingId);

        if (!result.status) {
            if (result.message === 'Rental ride not found.') {
                return notFound(res, result.message);
            }

            return badRequest(res, result.message, result.data);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        return unknownError(res, error);
    }
};

export const getRentalRideTracking = async (req, res) => {
    try {
        const bookingId = req.query.bookingId || req.params.bookingId;
        const result = await getRentalRideTrackingHelper(req.user, bookingId);

        if (!result.status) {
            if (result.message === 'Rental ride not found.') {
                return notFound(res, result.message);
            }

            return badRequest(res, result.message, result.data);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        return unknownError(res, error);
    }
};

export const applyRentalRidePromo = async (req, res) => {
    try {
        const result = await applyRentalRidePromoHelper(req.user, req.body);

        if (!result.status) {
            if (result.message === 'Rental ride not found.') {
                return notFound(res, result.message);
            }

            return badRequest(res, result.message, result.data);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        return unknownError(res, error);
    }
};

export const removeRentalRidePromo = async (req, res) => {
    try {
        const result = await removeRentalRidePromoHelper(req.user, req.body);

        if (!result.status) {
            if (result.message === 'Rental ride not found.') {
                return notFound(res, result.message);
            }

            return badRequest(res, result.message, result.data);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        return unknownError(res, error);
    }
};

export const applyRentalRideReward = async (req, res) => {
    try {
        const result = await applyRentalRideRewardHelper(req.user, req.body);

        if (!result.status) {
            if (result.message === 'Rental ride not found.') {
                return notFound(res, result.message);
            }

            return badRequest(res, result.message, result.data);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        return unknownError(res, error);
    }
};

export const removeRentalRideReward = async (req, res) => {
    try {
        const result = await removeRentalRideRewardHelper(req.user, req.body);

        if (!result.status) {
            if (result.message === 'Rental ride not found.') {
                return notFound(res, result.message);
            }

            return badRequest(res, result.message, result.data);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        return unknownError(res, error);
    }
};
