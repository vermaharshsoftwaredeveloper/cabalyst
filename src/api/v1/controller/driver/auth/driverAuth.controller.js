import {
    driverLoginHelper,
    driverLogoutHelper,
    driverMeHelper,
    sendDriverMsg91PhoneOtpHelper,
    driverMsg91PhoneSignInHelper,
} from '../../../helper/driver/auth/driverAuth.helper.js';
import { buildSessionMetadata } from '../../../helper/auth/session.helper.js';
import {
    success,
    badRequest,
    notFound,
    unauthorized,
    forbidden,
    unknownError,
} from '../../../helper/response.helper.js';

export const driverLogin = async (req, res) => {
    try {
        const displayId = req.body?.displayId || req.body?.merchantDisplayId;
        const { email, password } = req.body || {};
        const metadata = buildSessionMetadata(req, req.body);

        const result = await driverLoginHelper({
            displayId,
            email,
            password,
            metadata,
        });

        if (!result.status) {
            const msg = result.message || '';
            if (msg.includes('required')) {
                return badRequest(res, msg, result.data);
            }
            if (msg.includes('not found')) {
                return notFound(res, msg, result.data);
            }
            if (msg.includes('Invalid email or password')) {
                return unauthorized(res, msg, result.data);
            }
            if (msg.includes('blocked') || msg.includes('inactive') || msg.includes('suspended')) {
                return forbidden(res, msg, result.data);
            }
            return badRequest(res, msg, result.data);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error('driverLogin controller error:', error);
        return unknownError(res, error.message);
    }
};

export const driverLogout = async (req, res) => {
    try {
        const result = await driverLogoutHelper(req.headers.authorization);

        if (!result.status) {
            return badRequest(res, result.message, result.data);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error('driverLogout controller error:', error);
        return unknownError(res, error.message);
    }
};

export const driverMe = async (req, res) => {
    try {
        const driverId = req.userId || req.user?.uid;
        const result = await driverMeHelper(driverId);

        if (!result.status) {
            if (result.message === 'Driver ID is required.') {
                return badRequest(res, result.message, result.data);
            }
            if (result.message === 'Driver not found.') {
                return notFound(res, result.message, result.data);
            }
            return unknownError(res, result.message, result.data);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error('driverMe controller error:', error);
        return unknownError(res, error.message);
    }
};

export const sendDriverMsg91PhoneOtp = async (req, res) => {
    try {
        const result = await sendDriverMsg91PhoneOtpHelper(req.body, req);

        if (!result.status) {
            if (result.message.includes('not found') || result.message.includes('not registered')) {
                return notFound(res, result.message, result.data);
            }
            return badRequest(res, result.message, result.data);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error('sendDriverMsg91PhoneOtp controller error:', error);
        return unknownError(res, error.message);
    }
};

export const driverMsg91PhoneSignIn = async (req, res) => {
    try {
        const result = await driverMsg91PhoneSignInHelper(req.body, req);

        if (!result.status) {
            const msg = result.message || '';
            if (msg.includes('not registered') || msg.includes('not found')) {
                return notFound(res, msg, result.data);
            }
            if (msg.includes('blocked') || msg.includes('suspended')) {
                return forbidden(res, msg, result.data);
            }
            return badRequest(res, msg, result.data);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error('driverMsg91PhoneSignIn controller error:', error);
        return unknownError(res, error.message);
    }
};

