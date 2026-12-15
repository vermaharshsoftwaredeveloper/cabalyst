import {
    getPublishedContentHelper,
    getPublishedContentPageBySlugOrIdHelper,
    getPublishedFaqsHelper,
    getMediaConfigHelper,
} from '../../../helper/user/cms/tenantCms.helper.js';

import {
    success,
    notFound,
    unknownError,
} from '../../../helper/response.helper.js';

export const getPublishedContent = async (req, res) => {
    try {
        const result = await getPublishedContentHelper(req.merchantId, req.query);
        if (!result.status) {
            return unknownError(res, result.message);
        }
        return success(res, result.message, result.data);
    } catch (error) {
        console.error('getPublishedContent controller error:', error);
        return unknownError(res, error.message);
    }
};

export const getPublishedContentPageBySlugOrId = async (req, res) => {
    try {
        const shouldIncrement = req.query.incrementView === 'true' || req.query.incrementView === '1';
        const result = await getPublishedContentPageBySlugOrIdHelper(req.merchantId, req.params.idOrSlug, shouldIncrement);
        if (!result.status) {
            if (result.message === 'Content page not found') {
                return notFound(res, result.message);
            }
            return unknownError(res, result.message);
        }
        return success(res, result.message, result.data);
    } catch (error) {
        console.error('getPublishedContentPageBySlugOrId controller error:', error);
        return unknownError(res, error.message);
    }
};

export const getPublishedFaqs = async (req, res) => {
    try {
        const result = await getPublishedFaqsHelper(req.merchantId, req.query);
        if (!result.status) {
            return unknownError(res, result.message);
        }
        return success(res, result.message, result.data);
    } catch (error) {
        console.error('getPublishedFaqs controller error:', error);
        return unknownError(res, error.message);
    }
};

export const getMediaConfig = async (req, res) => {
    try {
        const result = await getMediaConfigHelper(req.merchantId);
        if (!result.status) {
            return unknownError(res, result.message);
        }
        return success(res, result.message, result.data);
    } catch (error) {
        console.error('getMediaConfig controller error:', error);
        return unknownError(res, error.message);
    }
};
