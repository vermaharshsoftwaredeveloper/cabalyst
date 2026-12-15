import {
    outstationRideFareEstimateHelper,
    bookOutstationRideHelper,
    updateOutstationRideHelper,
    getOutstationRideDetailsHelper,
    getOutstationRideHistoryHelper,
    cancelOutstationRideHelper,
    getOutstationRideStatusHelper,
    getOutstationRideTrackingHelper,
    applyOutstationRidePromoHelper,
    removeOutstationRidePromoHelper,
    applyOutstationRideRewardHelper,
    removeOutstationRideRewardHelper,
    pauseOutstationRideHelper,
    resumeOutstationRideHelper,
} from '../../../helper/user/outstation/outstationRide.helper.js';
import {
    success,
    created,
    badRequest,
    notFound,
    forbidden,
    unknownError,
} from '../../../helper/response.helper.js';

import { driverPauseRideDisabledMessage } from '../../../constants/userMessage.constant.js';

export const outstationRideFareEstimate = async (req, res) => {
    try {
        const result = await outstationRideFareEstimateHelper(req.user, req.body);

        if (!result.status) {
            return badRequest(res, result.message, result.data);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        return unknownError(res, error);
    }
};

export const bookOutstationRide = async (req, res) => {
    try {
        const result = await bookOutstationRideHelper(req.user, req.body);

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

export const updateOutstationRide = async (req, res) => {
    try {
        const result = await updateOutstationRideHelper(req.user, req.body);

        if (!result.status) {
            if (result.message === 'Outstation ride not found.') {
                return notFound(res, result.message);
            }

            return badRequest(res, result.message, result.data);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        return unknownError(res, error);
    }
};

export const getOutstationRideDetails = async (req, res) => {
    try {
        const bookingId = req.query.bookingId || req.params.bookingId;
        const result = await getOutstationRideDetailsHelper(req.user, bookingId);

        if (!result.status) {
            if (result.message === 'Outstation ride not found.') {
                return notFound(res, result.message);
            }

            return badRequest(res, result.message, result.data);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        return unknownError(res, error);
    }
};

export const getOutstationRideHistory = async (req, res) => {
    try {
        const result = await getOutstationRideHistoryHelper(req.user, req.query);

        if (!result.status) {
            return badRequest(res, result.message, result.data);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        return unknownError(res, error);
    }
};

export const cancelOutstationRide = async (req, res) => {
    try {
        const body = {
            bookingId: req.body.bookingId || req.params.bookingId,
            cancellationReason: req.body.cancellationReason,
        };
        const result = await cancelOutstationRideHelper(req.user, body);

        if (!result.status) {
            if (result.message === 'Outstation ride not found.') {
                return notFound(res, result.message);
            }

            return badRequest(res, result.message, result.data);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        return unknownError(res, error);
    }
};

export const getOutstationRideStatus = async (req, res) => {
    try {
        const bookingId = req.query.bookingId || req.params.bookingId;
        const result = await getOutstationRideStatusHelper(req.user, bookingId);

        if (!result.status) {
            if (result.message === 'Outstation ride not found.') {
                return notFound(res, result.message);
            }

            return badRequest(res, result.message, result.data);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        return unknownError(res, error);
    }
};

export const getOutstationRideTracking = async (req, res) => {
    try {
        const bookingId = req.query.bookingId || req.params.bookingId;
        const result = await getOutstationRideTrackingHelper(req.user, bookingId);

        if (!result.status) {
            if (result.message === 'Outstation ride not found.') {
                return notFound(res, result.message);
            }

            return badRequest(res, result.message, result.data);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        return unknownError(res, error);
    }
};

export const applyOutstationRidePromo = async (req, res) => {
    try {
        const result = await applyOutstationRidePromoHelper(req.user, req.body);

        if (!result.status) {
            if (result.message === 'Outstation ride not found.') {
                return notFound(res, result.message);
            }

            return badRequest(res, result.message, result.data);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        return unknownError(res, error);
    }
};

export const removeOutstationRidePromo = async (req, res) => {
    try {
        const result = await removeOutstationRidePromoHelper(req.user, req.body);

        if (!result.status) {
            if (result.message === 'Outstation ride not found.') {
                return notFound(res, result.message);
            }

            return badRequest(res, result.message, result.data);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        return unknownError(res, error);
    }
};

export const applyOutstationRideReward = async (req, res) => {
    try {
        const result = await applyOutstationRideRewardHelper(req.user, req.body);

        if (!result.status) {
            if (result.message === 'Outstation ride not found.') {
                return notFound(res, result.message);
            }

            return badRequest(res, result.message, result.data);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        return unknownError(res, error);
    }
};

export const removeOutstationRideReward = async (req, res) => {
    try {
        const result = await removeOutstationRideRewardHelper(req.user, req.body);

        if (!result.status) {
            if (result.message === 'Outstation ride not found.') {
                return notFound(res, result.message);
            }

            return badRequest(res, result.message, result.data);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        return unknownError(res, error);
    }
};

export const pauseOutstationRide = async (req, res) => {
    try {
        const result = await pauseOutstationRideHelper(req.user, req.body);

        if (!result.status) {
            if (result.message === driverPauseRideDisabledMessage) {
                return forbidden(res, result.message);
            }

            if (result.message === 'Outstation ride not found.') {
                return notFound(res, result.message);
            }

            return badRequest(res, result.message, result.data);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        return unknownError(res, error);
    }
};

export const resumeOutstationRide = async (req, res) => {
    try {
        const result = await resumeOutstationRideHelper(req.user, req.body);

        if (!result.status) {
            if (result.message === driverPauseRideDisabledMessage) {
                return forbidden(res, result.message);
            }

            if (result.message === 'Outstation ride not found.') {
                return notFound(res, result.message);
            }

            return badRequest(res, result.message, result.data);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        return unknownError(res, error);
    }
};
