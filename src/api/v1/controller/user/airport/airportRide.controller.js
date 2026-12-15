

import {
    airportRideFareEstimateHelper,
    bookAirportRideHelper,
    updateAirportRideHelper,
    getAirportRideDetailsHelper,
    getAirportRideHistoryHelper,
    cancelAirportRideHelper,
    getAirportRideStatusHelper,
    getAirportRideTrackingHelper,
    applyAirportRidePromoHelper,
    removeAirportRidePromoHelper,
    applyAirportRideRewardHelper,
    removeAirportRideRewardHelper,
} from '../../../helper/user/airport/airportRide.helper.js';

import {
    success,
    created,
    badRequest,
    notFound,
    unknownError,
} from '../../../helper/response.helper.js';

export const airportRideFareEstimate = async (req, res) => {
    try {
        const result = await airportRideFareEstimateHelper(req.user, req.body);

        if (!result.status) {
            return badRequest(res, result.message, result.data);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        return unknownError(res, error);
    }
};

export const bookAirportRide = async (req, res) => {
    try {
        const result = await bookAirportRideHelper(req.user, req.body);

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

export const updateAirportRide = async (req, res) => {
    try {
        const result = await updateAirportRideHelper(req.user, req.body);

        if (!result.status) {
            if (result.message === 'Airport ride not found.') {
                return notFound(res, result.message);
            }

            return badRequest(res, result.message, result.data);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        return unknownError(res, error);
    }
};

export const getAirportRideDetails = async (req, res) => {
    try {
        const bookingId = req.query.bookingId || req.params.bookingId;
        const result = await getAirportRideDetailsHelper(req.user, bookingId);

        if (!result.status) {
            if (result.message === 'Airport ride not found.') {
                return notFound(res, result.message);
            }

            return badRequest(res, result.message, result.data);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        return unknownError(res, error);
    }
};

export const getAirportRideHistory = async (req, res) => {
    try {
        const result = await getAirportRideHistoryHelper(req.user, req.query);

        if (!result.status) {
            return unknownError(res, result.data || result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        return unknownError(res, error);
    }
};

export const cancelAirportRide = async (req, res) => {
    try {
        const body = {
            bookingId: req.body.bookingId || req.params.bookingId,
            cancellationReason: req.body.cancellationReason,
        };

        const result = await cancelAirportRideHelper(req.user, body);

        if (!result.status) {
            if (result.message === 'Airport ride not found.') {
                return notFound(res, result.message);
            }

            return badRequest(res, result.message, result.data);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        return unknownError(res, error);
    }
};

export const getAirportRideStatus = async (req, res) => {
    try {
        const bookingId = req.query.bookingId || req.params.bookingId;
        const result = await getAirportRideStatusHelper(req.user, bookingId);

        if (!result.status) {
            if (result.message === 'Airport ride not found.') {
                return notFound(res, result.message);
            }

            return badRequest(res, result.message, result.data);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        return unknownError(res, error);
    }
};

export const getAirportRideTracking = async (req, res) => {
    try {
        const bookingId = req.query.bookingId || req.params.bookingId;
        const result = await getAirportRideTrackingHelper(req.user, bookingId);

        if (!result.status) {
            if (result.message === 'Airport ride not found.') {
                return notFound(res, result.message);
            }

            return badRequest(res, result.message, result.data);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        return unknownError(res, error);
    }
};

export const applyAirportRidePromo = async (req, res) => {
    try {
        const result = await applyAirportRidePromoHelper(req.user, req.body);

        if (!result.status) {
            if (result.message === 'Airport ride not found.') {
                return notFound(res, result.message);
            }

            return badRequest(res, result.message, result.data);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        return unknownError(res, error);
    }
};

export const removeAirportRidePromo = async (req, res) => {
    try {
        const result = await removeAirportRidePromoHelper(req.user, req.body);

        if (!result.status) {
            if (result.message === 'Airport ride not found.') {
                return notFound(res, result.message);
            }

            return badRequest(res, result.message, result.data);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        return unknownError(res, error);
    }
};

export const applyAirportRideReward = async (req, res) => {
    try {
        const result = await applyAirportRideRewardHelper(req.user, req.body);

        if (!result.status) {
            if (result.message === 'Airport ride not found.') {
                return notFound(res, result.message);
            }

            return badRequest(res, result.message, result.data);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        return unknownError(res, error);
    }
};

export const removeAirportRideReward = async (req, res) => {
    try {
        const result = await removeAirportRideRewardHelper(req.user, req.body);

        if (!result.status) {
            if (result.message === 'Airport ride not found.') {
                return notFound(res, result.message);
            }

            return badRequest(res, result.message, result.data);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        return unknownError(res, error);
    }
};
