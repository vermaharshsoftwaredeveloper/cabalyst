import express from 'express';
import firebaseAuthMiddleware from '../../../middlewares/firebaseAuth.middleware.js';
import {
    resolveMerchantContext,
    requireMerchantAppAccess,
} from '../../../middlewares/merchant.middleware.js';
import {
    getAvailableCabs,
    getNearbyDrivers,
    searchRide,
    createBooking,
    createWebBooking,
    getWebContactDetails,
    updateWebContactDetails,
    getBookingDetails,
    getBookingHistory,
    cancelBooking,
    getLiveTracking,
    getActiveBookingList,
    getActiveBooking,
    pauseRide,
    resumeRide,
    getRentalPackages,
    validatePromoCode,
    getRecentRides,
    shareBookingTracking,
    getPublicLiveTracking,
    getBookingChatHistory,
    getRidePaymentSummary,
    payRide,
    verifyRidePayment,
    submitBookingReview,
    skipBookingReview,
    getAvailableRoutes,
    getAvailableRouteDetail,
    getBookingCalls,
    sendBookingInvoiceEmail,
} from '../../../controller/user/booking/unifiedBooking.controller.js';

const router = express.Router();

// Unauthenticated / Public browsing & fare search with merchant context
router.get('/rental-packages', resolveMerchantContext({ requireContext: true }), getRentalPackages);
router.get('/rental/packages', resolveMerchantContext({ requireContext: true }), getRentalPackages);
router.get('/routes', resolveMerchantContext({ requireContext: true }), getAvailableRoutes);
router.get('/routes/available', resolveMerchantContext({ requireContext: true }), getAvailableRoutes);
router.get('/routes/:routeId', resolveMerchantContext({ requireContext: true }), getAvailableRouteDetail);
router.post('/available-cabs', resolveMerchantContext({ requireContext: true }), getAvailableCabs);
router.post('/nearby-drivers', resolveMerchantContext({ requireContext: true }), getNearbyDrivers);
router.get('/search-ride', resolveMerchantContext({ requireContext: true }), searchRide);
router.post('/search-ride', resolveMerchantContext({ requireContext: true }), searchRide);
router.post('/validate-promo', resolveMerchantContext({ requireContext: true }), validatePromoCode);
router.get('/public/track/:token', resolveMerchantContext({ requireContext: false }), getPublicLiveTracking);
router.get('/public/track', resolveMerchantContext({ requireContext: false }), getPublicLiveTracking);

router.use(
    firebaseAuthMiddleware,
    resolveMerchantContext({ requireContext: true }),
    requireMerchantAppAccess(),
);

router.post('/create', createBooking);
router.post('/web/create', createWebBooking);
router.get('/web/contact-details', getWebContactDetails);
router.put('/web/contact-details', updateWebContactDetails);
router.get('/active/list', getActiveBookingList);
router.get('/active/:bookingId', getActiveBooking);
router.get('/active', getActiveBooking);
router.get('/details/:bookingId', getBookingDetails);
router.get('/details', getBookingDetails);
router.get('/history', getBookingHistory);
router.get('/recent', getRecentRides);
router.post('/cancel', cancelBooking);
router.get('/track/:bookingId', getLiveTracking);
router.get('/track', getLiveTracking);
router.post('/pause', pauseRide);
router.post('/resume', resumeRide);
router.post('/share-tracking', shareBookingTracking);
router.get('/chat/:bookingId', getBookingChatHistory);
router.get('/chat', getBookingChatHistory);
router.get('/calls/:bookingId', getBookingCalls);
router.get('/calls', getBookingCalls);
router.get('/:bookingId/calls', getBookingCalls);
router.get('/payment-summary/:bookingId', getRidePaymentSummary);
router.get('/payment-summary', getRidePaymentSummary);
router.post('/pay', payRide);
router.post('/payment/verify', verifyRidePayment);
router.post('/review', submitBookingReview);
router.post('/review/skip', skipBookingReview);
router.post('/invoice/send-email', sendBookingInvoiceEmail);
router.post('/:bookingId/invoice/send-email', sendBookingInvoiceEmail);

export default router;
