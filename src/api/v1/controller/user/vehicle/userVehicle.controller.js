import {
    getAvailableCabHelper,
    getFareEstimateHelper,
    getMerchantVehicleCategoriesHelper,
} from '../../../helper/user/vehicle/userVehicle.helper.js';

import {
    success,
    badRequest,
    notFound,
    unknownError,
} from '../../../helper/response.helper.js';

export const getMerchantVehicleCategories = async (req, res) => {
    try {
        const result = await getMerchantVehicleCategoriesHelper(req.merchantId);

        if (!result.status) {
            return badRequest(res, result.message, result.data);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        return unknownError(res, error.message);
    }
};

export const getAvailableCab = async (req, res) => {
    try {
        const result = await getAvailableCabHelper(req.body, req.merchantId || null);

        if (!result.status) {
            if (
                result.message === 'Pickup and drop coordinates are required' ||
                result.message === 'Invalid booking type'
            ) {
                return badRequest(res, result.message, result.data);
            }

            if (
                result.message === 'Could not determine pickup state' ||
                result.message === 'No vehicle category available for this service'
            ) {
                return notFound(res, result.message);
            }

            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        return unknownError(res, error.message);
    }
};

export const getFareEstimate = async (req, res) => {
    try {
        const result = await getFareEstimateHelper(req.body, req.merchantId || null);

        if (!result.status) {
            if (
                result.message === 'Pickup and drop coordinates are required' ||
                result.message === 'Invalid booking type'
            ) {
                return badRequest(res, result.message, result.data);
            }

            if (
                result.message === 'Vehicle category not found' ||
                result.message === 'Pricing not configured for selected vehicle category' ||
                result.message === 'Could not determine pickup state'
            ) {
                return notFound(res, result.message);
            }

            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        return unknownError(res, error.message);
    }
};
