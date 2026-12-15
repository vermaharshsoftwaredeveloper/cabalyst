import responseHelper from '../../../helper/response.helper.js';
import {
    getIceServersHelper,
    uploadCallRecordingHelper,
    getBookingCallsHelper,
} from '../../../helper/common/webrtc/webrtc.helper.js';

/**
 * 1. GET ICE SERVERS CONTROLLER
 * GET /v1/webrtc/ice-servers
 */
export const getIceServers = async (req, res) => {
    try {
        const result = await getIceServersHelper();
        if (!result.status) {
            return responseHelper.badRequest(res, result.message, result.data);
        }
        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        console.error('getIceServers controller error:', error);
        return responseHelper.unknownError(res, error.message);
    }
};

/**
 * 2. UPLOAD CALL RECORDING CONTROLLER
 * POST /v1/webrtc/calls/:callSessionId/recording
 */
export const uploadCallRecording = async (req, res) => {
    try {
        const callSessionId = req.params.callSessionId || req.body?.callSessionId;
        const file = req.file || (req.files && req.files[0]);

        if (!callSessionId) {
            return responseHelper.badRequest(res, 'callSessionId route parameter is required.');
        }

        if (!file) {
            return responseHelper.badRequest(res, 'Recording file is required in form-data field "recording".');
        }

        const result = await uploadCallRecordingHelper(req.user, callSessionId, file);

        if (!result.status) {
            if (result.message.startsWith('Unauthorized')) {
                return responseHelper.forbidden(res, result.message);
            }
            if (result.message.includes('not found')) {
                return responseHelper.notFound(res, result.message);
            }
            return responseHelper.badRequest(res, result.message, result.data);
        }

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        console.error('uploadCallRecording controller error:', error);
        return responseHelper.unknownError(res, error.message);
    }
};

/**
 * 3. GET BOOKING CALL HISTORY CONTROLLER
 * GET /v1/webrtc/calls/:bookingId
 */
export const getBookingCalls = async (req, res) => {
    try {
        const bookingId = req.params.bookingId || req.query.bookingId;
        if (!bookingId) {
            return responseHelper.badRequest(res, 'bookingId is required.');
        }

        const result = await getBookingCallsHelper(
            req.user,
            bookingId,
            req.tenantMerchantId || req.merchantId || null,
        );

        if (!result.status) {
            if (result.message.startsWith('Unauthorized')) {
                return responseHelper.forbidden(res, result.message);
            }
            if (result.message.includes('not found')) {
                return responseHelper.notFound(res, result.message);
            }
            return responseHelper.badRequest(res, result.message, result.data);
        }

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        console.error('getBookingCalls controller error:', error);
        return responseHelper.unknownError(res, error.message);
    }
};

