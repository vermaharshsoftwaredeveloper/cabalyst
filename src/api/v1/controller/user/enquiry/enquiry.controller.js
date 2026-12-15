import {
    createEnquiryHelper,
    getEnquiriesHelper,
} from '../../../helper/user/enquiry/enquiry.helper.js';
import {
    created,
    success,
    badRequest,
    unknownError,
} from '../../../helper/response.helper.js';

export const createEnquiry = async (req, res) => {
    try {
        const result = await createEnquiryHelper(req.user || null, req.body, req.merchantId || null);

        if (!result.status) {
            if (
                result.message === 'Validation failed' ||
                result.message === 'Merchant context required'
            ) {
                return badRequest(res, result.message, result.data);
            }

            return unknownError(res, result.message);
        }

        return created(res, result.message, result.data);
    } catch (error) {
        console.error('createEnquiry controller error :', error);
        return unknownError(res, error.message);
    }
};

export const getEnquiries = async (req, res) => {
    try {
        const result = await getEnquiriesHelper(req.user || null, req.merchantId || null, req.query);

        if (!result.status) {
            if (result.message === 'Merchant context required') {
                return badRequest(res, result.message, result.data);
            }

            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error('getEnquiries controller error :', error);
        return unknownError(res, error.message);
    }
};
