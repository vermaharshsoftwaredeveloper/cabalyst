import { getApplicableUserPricingHelper } from '../../../helper/user/pricing/userPricing.helper.js';
import { success, badRequest, notFound, unknownError } from '../../../helper/response.helper.js';

export const getApplicableUserPricing = async (req, res) => {
    try {
        const result = await getApplicableUserPricingHelper(req.query, req.merchantId || null);

        if (!result.status) {
            if (result.message === 'Pricing not configured for selected vehicle category') {
                return notFound(res, result.message, result.data || null);
            }

            return badRequest(res, result.message, result.data || null);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        return unknownError(res, error.message);
    }
};
