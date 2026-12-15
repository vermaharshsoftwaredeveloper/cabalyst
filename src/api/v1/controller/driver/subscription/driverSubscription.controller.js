import {
    badRequest,
    success,
    unknownError
} from '../../../helper/response.helper.js';
import {
    getAvailableSubscriptions,
    purchaseSubscription,
    getActiveSubscription
} from '../../../helper/driver/subscription/driverSubscription.helper.js';

export async function getAvailable(req, res) {
    try {
        const driverId = req.userId || req.user?.uid;
        const merchantId = req.merchantId || req.merchant?.merchantId || req.user?.merchantId;

        if (!driverId) {
            return badRequest(res, 'Driver authentication failed.');
        }

        const { status, message, data } = await getAvailableSubscriptions(driverId, merchantId);
        return status ? success(res, message, data) : badRequest(res, message);
    } catch (error) {
        return unknownError(res, error);
    }
}

export async function purchase(req, res) {
    try {
        const driverId = req.userId || req.user?.uid;
        const merchantId = req.merchantId || req.merchant?.merchantId || req.user?.merchantId;

        if (!driverId) {
            return badRequest(res, 'Driver authentication failed.');
        }

        const { status, message, data } = await purchaseSubscription(driverId, merchantId, req.body);
        return status ? success(res, message, data) : badRequest(res, message);
    } catch (error) {
        return unknownError(res, error);
    }
}

export async function getActive(req, res) {
    try {
        const driverId = req.userId || req.user?.uid;
        if (!driverId) {
            return badRequest(res, 'Driver authentication failed.');
        }

        const { status, message, data } = await getActiveSubscription(driverId);
        return status ? success(res, message, data) : badRequest(res, message);
    } catch (error) {
        return unknownError(res, error);
    }
}
