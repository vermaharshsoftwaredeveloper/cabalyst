

import {
    fareEstimateParcelHelper,
    bookParcelHelper,
    getParcelDetailsHelper,
    getParcelHistoryHelper,
    cancelParcelHelper,
    getParcelStatusHelper,
    updateParcelHelper,
    applyParcelPromoHelper,
    removeParcelPromoHelper,
    applyParcelRewardHelper,
    removeParcelRewardHelper,
} from '../../../helper/user/parcel/parcelBooking.helper.js';

import {
    success,
    created,
    badRequest,
    notFound,
    unknownError,
} from '../../../helper/response.helper.js';

export const fareEstimateParcel = async (req, res) => {
    try {
        const result = await fareEstimateParcelHelper(req.user, req.body);

        if (!result.status) {
            if (
                result.message === 'Validation failed' ||
                result.message === 'Pickup and drop locations are required.' ||
                result.message === 'Vehicle category is required.' ||
                result.message === 'Parcel category is required.' ||
                result.message === 'Pricing not configured for selected vehicle category'
            ) {
                return badRequest(res, result.message, result.data);
            }

            return unknownError(res, result.data || result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error('fareEstimateParcel controller error :', error);
        return unknownError(res, error);
    }
};

export const bookParcel = async (req, res) => {
    try {
        const result = await bookParcelHelper(req.user, req.body);

        if (!result.status) {
            if (
                result.message === 'Validation failed' ||
                result.message === 'Pickup and drop locations are required.' ||
                result.message === 'Vehicle category is required.' ||
                result.message === 'Payment method is required.' ||
                result.message === 'Parcel category is required.' ||
                result.message === 'Sender details are required.' ||
                result.message === 'Pricing not configured for selected vehicle category'
            ) {
                return badRequest(res, result.message, result.data);
            }

            if (result.message === 'Passenger profile not found.') {
                return notFound(res, result.message);
            }

            return unknownError(res, result.data || result.message);
        }

        return created(res, result.message, result.data);
    } catch (error) {
        console.error('bookParcel controller error :', error);
        return unknownError(res, error);
    }
};

export const getParcelDetails = async (req, res) => {
    try {
        const bookingId = req.query.bookingId || req.params.bookingId;
        const result = await getParcelDetailsHelper(req.user, bookingId);

        if (!result.status) {
            if (result.message === 'Booking ID is required.') {
                return badRequest(res, result.message, result.data);
            }

            if (result.message === 'Parcel booking not found.') {
                return notFound(res, result.message);
            }

            return unknownError(res, result.data || result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error('getParcelDetails controller error :', error);
        return unknownError(res, error);
    }
};

export const getParcelHistory = async (req, res) => {
    try {
        const result = await getParcelHistoryHelper(req.user, req.query);

        if (!result.status) {
            return unknownError(res, result.data || result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error('getParcelHistory controller error :', error);
        return unknownError(res, error);
    }
};

export const cancelParcel = async (req, res) => {
    try {
        const body = {
            bookingId: req.body.bookingId || req.params.bookingId,
            cancellationReason: req.body.cancellationReason,
        };

        const result = await cancelParcelHelper(req.user, body);

        if (!result.status) {
            if (
                result.message === 'Validation failed' ||
                result.message === 'Booking ID is required.' ||
                result.message === 'Parcel booking cannot be cancelled in current status.'
            ) {
                return badRequest(res, result.message, result.data);
            }

            if (result.message === 'Parcel booking not found.') {
                return notFound(res, result.message);
            }

            return unknownError(res, result.data || result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error('cancelParcel controller error :', error);
        return unknownError(res, error);
    }
};

export const getParcelStatus = async (req, res) => {
    try {
        const bookingId = req.query.bookingId || req.params.bookingId;
        const result = await getParcelStatusHelper(req.user, bookingId);

        if (!result.status) {
            if (result.message === 'Booking ID is required.') {
                return badRequest(res, result.message, result.data);
            }

            if (result.message === 'Parcel booking not found.') {
                return notFound(res, result.message);
            }

            return unknownError(res, result.data || result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error('getParcelStatus controller error :', error);
        return unknownError(res, error);
    }
};

export const updateParcelBooking = async (req, res) => {
    const result = await updateParcelHelper(req.user, req.body);

    if (!result.status) return badRequest(res, result.message, result.data);

    return success(res, result.message, result.data);
};

export const applyParcelPromo = async (req, res) => {
    try {
        const result = await applyParcelPromoHelper(req.user, req.body);

        if (!result.status) {
            if (
                result.message === 'Validation failed' ||
                result.message === 'Invalid promo code.' ||
                result.message === 'Promo code is not valid for this location.' ||
                result.message === 'Parcel booking not found.'
            ) {
                return badRequest(res, result.message, result.data);
            }

            return unknownError(res, result.data || result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error('applyParcelPromo controller error :', error);
        return unknownError(res, error);
    }
};

export const removeParcelPromo = async (req, res) => {
    try {
        const result = await removeParcelPromoHelper(req.user, req.body);

        if (!result.status) {
            if (
                result.message === 'Validation failed' ||
                result.message === 'Parcel booking not found.'
            ) {
                return badRequest(res, result.message, result.data);
            }

            return unknownError(res, result.data || result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error('removeParcelPromo controller error :', error);
        return unknownError(res, error);
    }
};

export const applyParcelReward = async (req, res) => {
    try {
        const result = await applyParcelRewardHelper(req.user, req.body);

        if (!result.status) {
            if (
                result.message === 'Validation failed' ||
                result.message === 'Parcel booking not found.'
            ) {
                return badRequest(res, result.message, result.data);
            }

            return unknownError(res, result.data || result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error('applyParcelReward controller error :', error);
        return unknownError(res, error);
    }
};

export const removeParcelReward = async (req, res) => {
    try {
        const result = await removeParcelRewardHelper(req.user, req.body);

        if (!result.status) {
            if (
                result.message === 'Validation failed' ||
                result.message === 'Parcel booking not found.'
            ) {
                return badRequest(res, result.message, result.data);
            }

            return unknownError(res, result.data || result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error('removeParcelReward controller error :', error);
        return unknownError(res, error);
    }
};
