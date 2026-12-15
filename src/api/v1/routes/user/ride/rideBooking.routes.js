import express from 'express';
import firebaseAuthMiddleware from '../../../middlewares/firebaseAuth.middleware.js';
import {
    resolveMerchantContext,
    requireMerchantAppAccess,
    requireMerchantFeature,
} from '../../../middlewares/merchant.middleware.js';
import {
    bookRide,
    getActiveBooking,
    getBookingDetails,
    getBookingStatus,
    cancelBooking,
    getBookingHistory,
    getScheduledRide,
    applyPromoCode,
    removePromoCode,
    applyRewardCoins,
    removeRewardCoins,
    getDriverLocation,
    onlinePay,
    initiateRidePayment,
    verifyRidePayment,
} from '../../../controller/user/ride/rideBooking.controller.js';

const router = express.Router();

router.use(
    firebaseAuthMiddleware,
    resolveMerchantContext({ requireContext: true }),
    requireMerchantAppAccess(),
    requireMerchantFeature('LOCAL_RIDE'),
);

router.post('/book', bookRide);
router.get('/active', getActiveBooking);
router.get('/details/:bookingId', getBookingDetails);
router.get('/status/:bookingId', getBookingStatus);
router.patch('/cancel/:bookingId', cancelBooking);
router.get('/history', getBookingHistory);
router.get('/scheduled', getScheduledRide);
router.post('/apply-promo', applyPromoCode);
router.post('/remove-promo', removePromoCode);
router.post('/apply-reward', applyRewardCoins);
router.post('/remove-reward', removeRewardCoins);
router.post('/driver-location', getDriverLocation);
router.post('/online-pay', onlinePay);
router.post('/payment/initiate', initiateRidePayment);
router.post('/payment/verify', verifyRidePayment);

export default router;
