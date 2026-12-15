import { getCommonFaqsHelper } from '../../../helper/common/faq/faq.helper.js';
import responseHelper from '../../../helper/response.helper.js';

/**
 * Controller to get FAQs for common/user/driver apps.
 */
export const getFaqs = async (req, res) => {
    try {
        const merchantId =
            req.merchantId ||
            req.merchant?.merchantId ||
            req.user?.merchantId ||
            req.headers?.['x-merchant-id'] ||
            req.headers?.['merchant-id'] ||
            req.query?.merchantId ||
            null;

        const tokenUserRole = String(
            req.authContext?.internalRole ||
            req.user?.userRole ||
            req.user?.role ||
            req.userRole ||
            ''
        ).trim().toUpperCase();

        const result = await getCommonFaqsHelper({
            merchantId,
            tokenUserRole,
            query: req.query,
        });

        if (!result.status) {
            return responseHelper.badRequest(res, result.message, result.data);
        }

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        console.error('getFaqs controller error:', error);
        return responseHelper.internalError(res, 'Failed to retrieve FAQs.', error);
    }
};
