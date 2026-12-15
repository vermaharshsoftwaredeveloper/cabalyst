import {
    createUnifiedBookingHelper,
    createWebBookingHelper,
    getWebContactDetailsHelper,
    updateWebContactDetailsHelper,
    getAvailableCabsHelper,
    getNearbyDriversHelper,
    searchRideHelper,
    getBookingDetailsHelper,
    getBookingHistoryHelper,
    cancelUnifiedBookingHelper,
    getLiveTrackingHelper,
    getActiveUnifiedBookingHelper,
    getActiveUnifiedBookingListHelper,
    pauseRideHelper,
    resumeRideHelper,
    getRentalPackagesUserHelper,
    validatePromoCodeHelper,
    getRecentRidesHelper,
    shareBookingTrackingHelper,
    getPublicLiveTrackingHelper,
    getBookingChatHistoryHelper,
    getRidePaymentSummaryHelper,
    payRideHelper,
    verifyRidePaymentHelper,
    submitBookingReviewHelper,
    skipBookingReviewHelper,
    getBookingCallsHelper,
    sendBookingInvoiceEmailHelper,
} from '../../../helper/user/booking/unifiedBooking.helper.js';
import { success, badRequest, notFound, unknownError, sendResponse } from '../../../helper/response.helper.js';
import prisma from '../../../config/db.js';
import { verifyAppToken } from '../../../utils/jwt.js';
import admin, { ensureFirebaseInitialized } from '../../../config/firebase.js';

export const getAvailableCabs = async (req, res) => {
    try {
        const result = await getAvailableCabsHelper(req.body, req.merchantId || null);
        if (!result.status) return badRequest(res, result.message, result.data);
        return success(res, result.message, result.data);
    } catch (error) {
        return unknownError(res, error.message);
    }
};

export const getNearbyDrivers = async (req, res) => {
    try {
        const result = await getNearbyDriversHelper(req.body, req.merchantId || null);
        if (!result.status) return badRequest(res, result.message, result.data);
        return success(res, result.message, result.data);
    } catch (error) {
        return unknownError(res, error.message);
    }
};

export const resolveOptionalAuthUser = async (req) => {
    let authUser = req.user;
    if (!authUser && req.headers?.authorization) {
        try {
            const authHeader = req.headers.authorization;
            const token = authHeader.startsWith('Bearer ') ? authHeader.split(' ')[1] : authHeader;
            if (token) {
                try {
                    const decoded = verifyAppToken(token);
                    if (decoded?.uid) {
                        authUser = await prisma.user.findUnique({
                            where: { uid: decoded.uid },
                            include: { passengerProfile: true },
                        });
                    }
                } catch (_) {
                    await ensureFirebaseInitialized();
                    const decoded = await admin.auth().verifyIdToken(token);
                    if (decoded?.uid) {
                        authUser = await prisma.user.findUnique({
                            where: { uid: decoded.uid },
                            include: { passengerProfile: true },
                        });
                    }
                    if (!authUser && decoded?.email) {
                        authUser = await prisma.user.findUnique({
                            where: { email: decoded.email },
                            include: { passengerProfile: true },
                        });
                    }
                }
            }
        } catch (_) {}
    }
    return authUser;
};

export const searchRide = async (req, res) => {
    try {
        const authUser = await resolveOptionalAuthUser(req);
        let payload = req.body || {};
        if (req.method === 'GET') {
            payload = { ...req.query, ...req.body };
            if (typeof payload.common === 'string') {
                try { payload.common = JSON.parse(payload.common); } catch (_) {}
            }
            if (typeof payload.serviceDetails === 'string') {
                try { payload.serviceDetails = JSON.parse(payload.serviceDetails); } catch (_) {}
            }
            if (!payload.common && (payload.bookingType || payload.pickupLocation)) {
                let parsedPickup = payload.pickupLocation;
                if (typeof parsedPickup === 'string') {
                    try { parsedPickup = JSON.parse(parsedPickup); } catch (_) {}
                }
                let parsedDrop = payload.dropLocation;
                if (typeof parsedDrop === 'string') {
                    try { parsedDrop = JSON.parse(parsedDrop); } catch (_) {}
                }
                payload.common = {
                    bookingType: payload.bookingType,
                    bookingMode: payload.bookingMode,
                    tripMode: payload.tripMode,
                    isScheduled: payload.isScheduled,
                    scheduledAt: payload.scheduledAt,
                    pickupLocation: parsedPickup,
                    dropLocation: parsedDrop,
                    tripSource: payload.tripSource || 'APP',
                    promoCode: payload.promoCode,
                    promoCodeId: payload.promoCodeId,
                    vehicleCategoryId: payload.vehicleCategoryId,
                };
            }
        }
        const result = await searchRideHelper(authUser, payload, req.merchantId || null);
        if (!result.status) return badRequest(res, result.message, result.data);
        return success(res, result.message, result.data);
    } catch (error) {
        return unknownError(res, error.message);
    }
};

export const createBooking = async (req, res) => {
    try {
        const result = await createUnifiedBookingHelper(req.user, req.body, req.merchantId || null);

        if (!result.status) {
            if (result.message?.includes('not found') || result.message?.includes('inactive')) {
                return notFound(res, result.message);
            }

            return badRequest(res, result.message, result.data);
        }

        if (result.data?.status === 'PAYMENT_REQUIRED' || result.data?.payment_session_id || result.data?.paymentSessionId) {
            return sendResponse(res, 402, true, result.message || 'Advance payment is required to confirm this booking', '', result.data);
        }

        return success(res, result.message, result.data, 201);
    } catch (error) {
        return unknownError(res, error.message);
    }
};

export const createWebBooking = async (req, res) => {
    try {
        const result = await createWebBookingHelper(req.user, req.body, req.merchantId || null);

        if (!result.status) {
            if (result.message?.includes('not found') || result.message?.includes('inactive')) {
                return notFound(res, result.message);
            }

            return badRequest(res, result.message, result.data);
        }

        if (result.data?.status === 'PAYMENT_REQUIRED' || result.data?.payment_session_id || result.data?.paymentSessionId) {
            return sendResponse(res, 402, true, result.message || 'Advance payment is required to confirm this booking', '', result.data);
        }

        return success(res, result.message, result.data, 201);
    } catch (error) {
        return unknownError(res, error.message);
    }
};

export const getWebContactDetails = async (req, res) => {
    try {
        const result = await getWebContactDetailsHelper(req.user);
        if (!result.status) return badRequest(res, result.message, result.data);
        return success(res, result.message, result.data);
    } catch (error) {
        return unknownError(res, error.message);
    }
};

export const updateWebContactDetails = async (req, res) => {
    try {
        const result = await updateWebContactDetailsHelper(req.user, req.body);
        if (!result.status) return badRequest(res, result.message, result.data);
        return success(res, result.message, result.data);
    } catch (error) {
        return unknownError(res, error.message);
    }
};

export const getBookingDetails = async (req, res) => {
    try {
        const bookingId = req.params.bookingId || req.query.bookingId;
        const result = await getBookingDetailsHelper(req.user, bookingId, req.merchantId || null);
        if (!result.status) return notFound(res, result.message);
        return success(res, result.message, result.data);
    } catch (error) {
        return unknownError(res, error.message);
    }
};

export const getBookingHistory = async (req, res) => {
    try {
        const result = await getBookingHistoryHelper(req.user, req.query, req.merchantId || null);
        if (!result.status) return badRequest(res, result.message);
        return success(res, result.message, result.data);
    } catch (error) {
        return unknownError(res, error.message);
    }
};

export const getRecentRides = async (req, res) => {
    try {
        const result = await getRecentRidesHelper(req.user, req.query, req.merchantId || null);
        if (!result.status) return badRequest(res, result.message, result.data);
        return success(res, result.message, result.data);
    } catch (error) {
        return unknownError(res, error.message);
    }
};

export const cancelBooking = async (req, res) => {
    try {
        const result = await cancelUnifiedBookingHelper(req.user, req.body, req.merchantId || null);
        if (!result.status) return badRequest(res, result.message, result.data);
        return success(res, result.message, result.data);
    } catch (error) {
        return unknownError(res, error.message);
    }
};

export const getLiveTracking = async (req, res) => {
    try {
        const bookingId = req.params.bookingId || req.query.bookingId;
        const result = await getLiveTrackingHelper(req.user, bookingId, req.merchantId || null);
        if (!result.status) return notFound(res, result.message);
        return success(res, result.message, result.data);
    } catch (error) {
        return unknownError(res, error.message);
    }
};

export const getActiveBookingList = async (req, res) => {
    try {
        const result = await getActiveUnifiedBookingListHelper(req.user, req.merchantId || null);
        if (!result.status) {
            return badRequest(res, result.message, result.data);
        }
        return success(res, result.message, result.data);
    } catch (error) {
        return unknownError(res, error.message);
    }
};

export const getActiveBooking = async (req, res) => {
    try {
        const bookingId = req.params.bookingId || req.query.bookingId || null;
        const result = await getActiveUnifiedBookingHelper(req.user, req.merchantId || null, bookingId);
        if (!result.status) {
            if (result.message === 'No active booking found') {
                return notFound(res, result.message);
            }
            return badRequest(res, result.message, result.data);
        }
        return success(res, result.message, result.data);
    } catch (error) {
        return unknownError(res, error.message);
    }
};

export const pauseRide = async (req, res) => {
    try {
        const result = await pauseRideHelper(req.user, req.body);
        if (!result.status) return badRequest(res, result.message, result.data);
        return success(res, result.message, result.data);
    } catch (error) {
        return unknownError(res, error.message);
    }
};

export const resumeRide = async (req, res) => {
    try {
        const result = await resumeRideHelper(req.user, req.body);
        if (!result.status) return badRequest(res, result.message, result.data);
        return success(res, result.message, result.data);
    } catch (error) {
        return unknownError(res, error.message);
    }
};

export const getRentalPackages = async (req, res) => {
    try {
        const result = await getRentalPackagesUserHelper(req.query, req.merchantId || null);
        if (!result.status) return badRequest(res, result.message, result.data);
        return success(res, result.message, result.data);
    } catch (error) {
        return unknownError(res, error.message || error);
    }
};

export const validatePromoCode = async (req, res) => {
    try {
        const authUser = await resolveOptionalAuthUser(req);
        const result = await validatePromoCodeHelper(authUser, req.body, req.merchantId || null);
        if (!result.status) return badRequest(res, result.message, result.data);
        return success(res, result.message, result.data);
    } catch (error) {
        return unknownError(res, error.message || error);
    }
};

export const shareBookingTracking = async (req, res) => {
    try {
        const result = await shareBookingTrackingHelper(req.user, req.body, req.merchantId || null);
        if (!result.status) return badRequest(res, result.message, result.data);
        return success(res, result.message, result.data);
    } catch (error) {
        return unknownError(res, error.message || error);
    }
};

export const getPublicLiveTracking = async (req, res) => {
    try {
        const token = req.params.token || req.query.token;
        const result = await getPublicLiveTrackingHelper(token);
        if (!result.status) {
            const statusCode = result.code || 400;
            const errType = statusCode === 410 ? 'TRACKING_EXPIRED' : (statusCode === 404 ? 'NOT_FOUND' : 'BAD_REQUEST');
            return sendResponse(res, statusCode, false, result.message, errType, result.data);
        }
        return success(res, result.message, result.data);
    } catch (error) {
        return unknownError(res, error.message || error);
    }
};

export const getBookingChatHistory = async (req, res) => {
    try {
        const bookingId = req.params.bookingId || req.query.bookingId || null;
        const result = await getBookingChatHistoryHelper(
            req.user?.uid,
            req.user?.userRole || 'PASSENGER',
            bookingId,
            req.merchantId || null
        );
        if (!result.status) {
            return badRequest(res, result.message, result.data);
        }
        return success(res, result.message, result.data);
    } catch (error) {
        return unknownError(res, error.message || error);
    }
};

export const getRidePaymentSummary = async (req, res) => {
    try {
        const bookingId = req.params.bookingId || req.query.bookingId;
        const result = await getRidePaymentSummaryHelper(req.user, bookingId);
        if (!result.status) return badRequest(res, result.message, result.data);
        return success(res, result.message, result.data);
    } catch (error) {
        return unknownError(res, error.message || error);
    }
};

export const payRide = async (req, res) => {
    try {
        const result = await payRideHelper(req.user, req.body, req.merchantId || null);
        if (!result.status) return badRequest(res, result.message, result.data);
        return success(res, result.message, result.data);
    } catch (error) {
        return unknownError(res, error.message || error);
    }
};

export const verifyRidePayment = async (req, res) => {
    try {
        const result = await verifyRidePaymentHelper(req.user, req.body, req.merchantId || null);
        if (!result.status) return badRequest(res, result.message, result.data);
        return success(res, result.message, result.data);
    } catch (error) {
        return unknownError(res, error.message || error);
    }
};

export const submitBookingReview = async (req, res) => {
    try {
        const result = await submitBookingReviewHelper(req.user, req.body);
        if (!result.status) return badRequest(res, result.message, result.data);
        return success(res, result.message, result.data);
    } catch (error) {
        return unknownError(res, error.message || error);
    }
};

import {
    getUserAvailableRoutesHelper,
} from '../../../helper/merchant/route/merchantRoute.helper.js';
import { formatUserRouteItem } from '../../../formatters/merchant/route/merchantRoute.formatter.js';

export const skipBookingReview = async (req, res) => {
    try {
        const result = await skipBookingReviewHelper(req.user, req.body);
        if (!result.status) return badRequest(res, result.message, result.data);
        return success(res, result.message, result.data);
    } catch (error) {
        return unknownError(res, error.message || error);
    }
};

export const getAvailableRoutes = async (req, res) => {
    try {
        const merchantId = req.merchantId || req.query.merchantId || null;
        const result = await getUserAvailableRoutesHelper(merchantId, req.query);
        if (!result.status) return badRequest(res, result.message, result.data);
        return success(res, result.message, result.data);
    } catch (error) {
        return unknownError(res, error.message || error);
    }
};

export const getAvailableRouteDetail = async (req, res) => {
    try {
        const routeId = req.params.routeId || req.params.id;
        const route = await prisma.intercityRoute.findFirst({
            where: {
                id: routeId,
                status: 'ACTIVE',
                ...(req.merchantId ? { merchantId: req.merchantId } : {}),
            },
            include: {
                originCity: { include: { state: true } },
                destinationCity: { include: { state: true } },
                fares: true,
            },
        });
        if (!route) return badRequest(res, 'Route not found or inactive.');
        return success(res, 'Route details fetched successfully.', formatUserRouteItem(route));
    } catch (error) {
        return unknownError(res, error.message || error);
    }
};

export const getBookingCalls = async (req, res) => {
    try {
        const bookingId = req.params.bookingId || req.query.bookingId;
        if (!bookingId) {
            return badRequest(res, 'bookingId is required.');
        }

        const result = await getBookingCallsHelper(
            req.user,
            bookingId,
            req.tenantMerchantId || req.merchantId || null,
        );

        if (!result.status) {
            if (result.message.startsWith('Unauthorized')) {
                return sendResponse(res, 403, false, result.message, 'FORBIDDEN', null);
            }
            if (result.message.includes('not found')) {
                return notFound(res, result.message);
            }
            return badRequest(res, result.message, result.data);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        return unknownError(res, error.message || error);
    }
};

export const sendBookingInvoiceEmail = async (req, res) => {
    try {
        const bookingId = req.params.bookingId || req.body?.bookingId || req.query?.bookingId;
        const email = req.body?.email ?? req.query?.email ?? null;

        const result = await sendBookingInvoiceEmailHelper(
            req.user,
            { bookingId, email },
            req.merchantId || null,
        );

        if (!result.status) {
            if (result.message?.toLowerCase().includes('not found')) {
                return notFound(res, result.message);
            }
            return badRequest(res, result.message, result.data);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        return unknownError(res, error.message || error);
    }
};




