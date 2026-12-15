import {
    onboardHelper,
    getProfileHelper,
    updateProfileHelper,
    getPassengerRewardsDashboardHelper,
    getPassengerRewardsHistoryHelper,
} from '../../../helper/user/user/passenger.helper.js';
import {
    getReferralSummary,
    referralSelfUseMessage,
    referralUsageLimitReachedMessage,
} from '../../../helper/common/referral/referral.helper.js';

import { success, badRequest,created, notFound, unknownError } from '../../../helper/response.helper.js';

export const onboard = async (req, res) => {
    try {
        const result = await onboardHelper(req.user, req.body);

        if (!result.status) {
            if (
                result.message === 'This onboarding endpoint is for passengers only.' ||
                result.message === 'Validation failed' ||
                result.message === 'Invalid referral code provided.' ||
                result.message === referralUsageLimitReachedMessage ||
                result.message === referralSelfUseMessage
            ) {
                return badRequest(res, result.message, result.data);
            }

            if (result.message === 'Onboarding already completed for this user.') {
                return badRequest(res, result.message, result.data);
            }

            return unknownError(res, result.message);
        }

        return created(res, result.message, result.data);
    } catch (error) {
        console.error('onboard controller error :', error);
        return unknownError(res, error.message);
    }
};

export const getProfile = async (req, res) => {
    try {
        const result = await getProfileHelper(req.user);

        if (!result.status) {
            if (result.message === 'Passenger profile not found.') {
                return notFound(res, result.message);
            }

            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error('getPassengerProfile controller error :', error);
        return unknownError(res, error.message);
    }
};

export const updateProfile = async (req, res) => {
    try {
        const result = await updateProfileHelper(req.user, req.body);

        if (!result.status) {
            if (result.message === 'Validation failed') {
                return badRequest(res, result.message, result.data);
            }

            if (result.message === 'Email or phone number is already in use.') {
                return badRequest(res, result.message, result.data);
            }

            if (result.message === 'Profile not found to update.') {
                return notFound(res, result.message);
            }

            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error('updatePassengerProfile controller error :', error);
        return unknownError(res, error.message);
    }
};

export const getPassengerReferralSummary = async (req, res) => {
    try {
        const result = await getReferralSummary({
            referralType: 'RIDER',
            userId: req.user.uid,
            merchantId: req.user.merchantId || null,
            query: req.query,
        });

        if (!result.status) {
            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error('getPassengerReferralSummary controller error :', error);
        return unknownError(res, error.message);
    }
};

export const getPassengerRewardsDashboard = async (req, res) => {
    try {
        const result = await getPassengerRewardsDashboardHelper(req.user, req.merchantId || null);

        if (!result.status) {
            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error('getPassengerRewardsDashboard controller error :', error);
        return unknownError(res, error.message);
    }
};

export const getPassengerRewardsHistory = async (req, res) => {
    try {
        const result = await getPassengerRewardsHistoryHelper(req.user, req.query);

        if (!result.status) {
            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error('getPassengerRewardsHistory controller error :', error);
        return unknownError(res, error.message);
    }
};

