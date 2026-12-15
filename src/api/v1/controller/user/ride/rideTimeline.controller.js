


import {
    getBookingTimelineHelper,
    getActivityHelper,
    getReviewEligibilityHelper,
    shareRideHelper,
    getRideSharesHelper,
    createEmergencyAlertHelper,
    getEmergencyAlertsHelper,
} from '../../../helper/user/ride/rideTimeline.helper.js';

import {
    success,
    badRequest,
    notFound,
    unknownError,
} from '../../../helper/response.helper.js';

export const getBookingTimeline = async (req, res) => {
    try {
        const result = await getBookingTimelineHelper(req.user, req.params.bookingId);

        if (!result.status) {
            return notFound(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        return unknownError(res, error.message);
    }
};

export const getActivity = async (req, res) => {
    try {
        const result = await getActivityHelper(req.user, req.query);

        if (!result.status) {
            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        return unknownError(res, error.message);
    }
};

export const getReviewEligibility = async (req, res) => {
    try {
        const result = await getReviewEligibilityHelper(req.user, req.params.bookingId);

        if (!result.status) {
            return notFound(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        return unknownError(res, error.message);
    }
};

export const shareRide = async (req, res) => {
    try {
        const result = await shareRideHelper(req.user, req.body);

        if (!result.status) {
            if (
                result.message === 'Invalid ride share payload.' ||
                result.message === 'Booking timeline not found'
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

export const getRideShares = async (req, res) => {
    try {
        const result = await getRideSharesHelper(req.user, req.params.bookingId);

        if (!result.status) {
            return notFound(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        return unknownError(res, error.message);
    }
};

export const createEmergencyAlert = async (req, res) => {
    try {
        const result = await createEmergencyAlertHelper(req.user, req.body);

        if (!result.status) {
            if (
                result.message === 'Invalid emergency alert payload.' ||
                result.message === 'Booking timeline not found'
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

export const getEmergencyAlerts = async (req, res) => {
    try {
        const result = await getEmergencyAlertsHelper(req.user, req.query.bookingId);

        if (!result.status) {
            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        return unknownError(res, error.message);
    }
};
