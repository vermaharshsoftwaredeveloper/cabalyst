import express from 'express';
import firebaseAuthMiddleware from '../../../middlewares/firebaseAuth.middleware.js';
import {
    resolveMerchantContext,
    requireMerchantAppAccess,
    requireMerchantFeature,
} from '../../../middlewares/merchant.middleware.js';

import {
    rentalRideFareEstimate,
    bookRentalRide,
    updateRentalRide,
    getRentalRideDetails,
    getRentalRideHistory,
    cancelRentalRide,
    getRentalRideStatus,
    getRentalRideTracking,
    applyRentalRidePromo,
    removeRentalRidePromo,
    applyRentalRideReward,
    removeRentalRideReward,
} from '../../../controller/user/rental/rentalRide.controller.js';

const router = express.Router();

router.use(
    firebaseAuthMiddleware,
    resolveMerchantContext({ requireContext: true }),
    requireMerchantAppAccess(),
    requireMerchantFeature('RENTAL'),
);

router.post('/fare-estimate', rentalRideFareEstimate);
router.post('/book', bookRentalRide);
router.patch('/update', updateRentalRide);
router.get('/details', getRentalRideDetails);
router.get('/history', getRentalRideHistory);
router.patch('/cancel', cancelRentalRide);
router.get('/status', getRentalRideStatus);
router.get('/track', getRentalRideTracking);
router.post('/apply-promo', applyRentalRidePromo);
router.post('/remove-promo', removeRentalRidePromo);
router.post('/apply-reward', applyRentalRideReward);
router.post('/remove-reward', removeRentalRideReward);

export default router;
