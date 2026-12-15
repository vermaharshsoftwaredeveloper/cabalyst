

import {
    submitReviewHelper,
    skipReviewHelper,
    getReviewsByTargetHelper,
} from '../../../helper/user/ride/review.helper.js';

import {
    success,
    badRequest,
    notFound,
    unknownError,
} from '../../../helper/response.helper.js';

export const submitReview = async (req, res) => {
    try {
        const result = await submitReviewHelper(req.user, req.body);

        if (!result.status) {
            if (
                result.message === 'Validation failed' ||
                result.message === 'You can review only completed rides.' ||
                result.message === 'Review target is not supported.' ||
                result.message === 'Review already submitted for this target.' ||
                result.message === 'You are not authorized to review this booking.'
            ) {
                return badRequest(res, result.message, result.data);
            }

            if (
                result.message === 'Booking not found.' ||
                result.message === 'Review target not found.'
            ) {
                return notFound(res, result.message);
            }

            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error('submitReview controller error :', error);
        return unknownError(res, error.message);
    }
};

export const skipReview = async (req, res) => {
    try {
        const result = await skipReviewHelper(req.user, req.body);

        if (!result.status) {
            if (
                result.message === 'Validation failed' ||
                result.message === 'You can review only completed rides.' ||
                result.message === 'Review target is not supported.' ||
                result.message === 'Review already submitted for this target.' ||
                result.message === 'You are not authorized to review this booking.'
            ) {
                return badRequest(res, result.message, result.data);
            }

            if (
                result.message === 'Booking not found.' ||
                result.message === 'Review target not found.'
            ) {
                return notFound(res, result.message);
            }

            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error('skipReview controller error :', error);
        return unknownError(res, error.message);
    }
};

export const getReviewsByTarget = async (req, res) => {
    try {
        const result = await getReviewsByTargetHelper(req.params);

        if (!result.status) {
            if (result.message === 'Validation failed') {
                return badRequest(res, result.message, result.data);
            }

            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error('getReviewsByTarget controller error :', error);
        return unknownError(res, error.message);
    }
};