import { getAvailablePromosHelper, getOngoingOffersHelper } from '../../../helper/user/promo/promo.helper.js';
import {
    success,
    badRequest,
    unknownError,
} from '../../../helper/response.helper.js';

export const getAvailablePromos = async (req, res) => {
    try {
        const result = await getAvailablePromosHelper(req.user, req.body, req.merchantId || null);

        if (!result.status) {
            if (result.message === 'Validation failed') {
                return badRequest(res, result.message, result.data);
            }

            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error('getAvailablePromos controller error :', error);
        return unknownError(res, error.message);
    }
};

export const getOngoingOffers = async (req, res) => {
    try {
        const queryParams = { ...req.query, ...req.body };
        const result = await getOngoingOffersHelper(req.user, queryParams, req.merchantId || null);

        if (!result.status) {
            if (result.message === 'Validation failed') {
                return badRequest(res, result.message, result.data);
            }

            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error('getOngoingOffers controller error :', error);
        return unknownError(res, error.message);
    }
};
