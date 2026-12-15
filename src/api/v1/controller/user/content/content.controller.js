import {
    getPublishedContentPagesHelper,
    getPublishedContentPageBySlugHelper,
    getMerchantSupportDetailsHelper,
} from '../../../helper/user/content/content.helper.js';
import {
    success,
    notFound,
    badRequest,
    unknownError,
} from '../../../helper/response.helper.js';

export const getPublishedContentPages = async (req, res) => {
    try {
        const result = await getPublishedContentPagesHelper(req.merchantId || null);

        if (!result.status) {
            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error('getPublishedContentPages controller error :', error);
        return unknownError(res, error.message);
    }
};

export const getPublishedContentPageBySlug = async (req, res) => {
    try {
        const result = await getPublishedContentPageBySlugHelper(req.params.slug, req.merchantId || null);

        if (!result.status) {
            if (result.message === 'Content page not found.') {
                return notFound(res, result.message);
            }

            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error('getPublishedContentPageBySlug controller error :', error);
        return unknownError(res, error.message);
    }
};

export const getMerchantSupportDetails = async (req, res) => {
    try {
        const result = await getMerchantSupportDetailsHelper(req.user, req.merchantId || null);

        if (!result.status) {
            if (result.message === 'Merchant context required' || result.message === 'Merchant settings not found') {
                return notFound(res, result.message);
            }
            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error('getMerchantSupportDetails controller error :', error);
        return unknownError(res, error.message);
    }
};
