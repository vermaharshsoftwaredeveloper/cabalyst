import {
    getStatsHelper,
    findAllContentHelper,
    findOneContentHelper,
    updateContentHelper,
    createFaqHelper,
    findAllFaqsHelper,
    findOneFaqHelper,
    updateFaqHelper,
    removeFaqHelper,
    getMediaHelper,
    updateMediaHelper,
} from '../../../helper/merchant/cms/merchantCms.helper.js';

import {
    success,
    notFound,
    unknownError,
    badRequest,
} from '../../../helper/response.helper.js';

// ================= CMS CONTENT =================
export const getStats = async (req, res) => {
    try {
        const result = await getStatsHelper(req.merchantId);
        if (!result.status) {
            return unknownError(res, result.message);
        }
        return success(res, result.message, result.data);
    } catch (error) {
        console.error('getStats controller error:', error);
        return unknownError(res, error.message);
    }
};

export const findAllContent = async (req, res) => {
    try {
        const result = await findAllContentHelper(req.merchantId, req.query);
        if (!result.status) {
            return unknownError(res, result.message);
        }
        return success(res, result.message, result.data);
    } catch (error) {
        console.error('findAllContent controller error:', error);
        return unknownError(res, error.message);
    }
};

export const findOneContent = async (req, res) => {
    try {
        const result = await findOneContentHelper(req.merchantId, req.params.id);
        if (!result.status) {
            if (result.message === 'Content not found') {
                return notFound(res, result.message);
            }
            return unknownError(res, result.message);
        }
        return success(res, 'Content fetched successfully', result.data);
    } catch (error) {
        console.error('findOneContent controller error:', error);
        return unknownError(res, error.message);
    }
};

export const updateContent = async (req, res) => {
    try {
        const result = await updateContentHelper(req.merchantId, req.params.id, req.body);
        if (!result.status) {
            if (result.message === 'Content not found') {
                return notFound(res, result.message);
            }
            return badRequest(res, result.message);
        }
        return success(res, result.message, result.data);
    } catch (error) {
        console.error('updateContent controller error:', error);
        return unknownError(res, error.message);
    }
};

// ================= CMS FAQ =================
export const createFaq = async (req, res) => {
    try {
        const result = await createFaqHelper(req.merchantId, req.body);
        if (!result.status) {
            return badRequest(res, result.message);
        }
        return success(res, result.message, result.data);
    } catch (error) {
        console.error('createFaq controller error:', error);
        return unknownError(res, error.message);
    }
};

export const findAllFaqs = async (req, res) => {
    try {
        const result = await findAllFaqsHelper(req.merchantId, req.query);
        if (!result.status) {
            if (String(result.message || '').includes('Invalid userRole')) {
                return badRequest(res, result.message);
            }
            return unknownError(res, result.message);
        }
        return success(res, result.message, result.data);
    } catch (error) {
        console.error('findAllFaqs controller error:', error);
        return unknownError(res, error.message);
    }
};

export const findOneFaq = async (req, res) => {
    try {
        const result = await findOneFaqHelper(req.merchantId, req.params.id);
        if (!result.status) {
            if (result.message === 'FAQ not found') {
                return notFound(res, result.message);
            }
            return unknownError(res, result.message);
        }
        return success(res, result.message, result.data);
    } catch (error) {
        console.error('findOneFaq controller error:', error);
        return unknownError(res, error.message);
    }
};

export const updateFaq = async (req, res) => {
    try {
        const result = await updateFaqHelper(req.merchantId, req.params.id, req.body);
        if (!result.status) {
            if (result.message === 'FAQ not found') {
                return notFound(res, result.message);
            }
            return badRequest(res, result.message);
        }
        return success(res, result.message, result.data);
    } catch (error) {
        console.error('updateFaq controller error:', error);
        return unknownError(res, error.message);
    }
};

export const removeFaq = async (req, res) => {
    try {
        const result = await removeFaqHelper(req.merchantId, req.params.id);
        if (!result.status) {
            if (result.message === 'FAQ not found') {
                return notFound(res, result.message);
            }
            return unknownError(res, result.message);
        }
        return success(res, result.message, result.data);
    } catch (error) {
        console.error('removeFaq controller error:', error);
        return unknownError(res, error.message);
    }
};

// ================= CMS MEDIA =================
export const getMedia = async (req, res) => {
    try {
        const result = await getMediaHelper(req.merchantId);
        if (!result.status) {
            return unknownError(res, result.message);
        }
        return success(res, result.message, result.data);
    } catch (error) {
        console.error('getMedia controller error:', error);
        return unknownError(res, error.message);
    }
};

export const updateMedia = async (req, res) => {
    try {
        const result = await updateMediaHelper(req.merchantId, req.body);
        if (!result.status) {
            return badRequest(res, result.message);
        }
        return success(res, result.message, result.data);
    } catch (error) {
        console.error('updateMedia controller error:', error);
        return unknownError(res, error.message);
    }
};
