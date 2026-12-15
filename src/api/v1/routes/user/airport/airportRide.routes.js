

import express from 'express';
import firebaseAuthMiddleware from '../../../middlewares/firebaseAuth.middleware.js';
import {
    resolveMerchantContext,
    requireMerchantAppAccess,
    requireMerchantFeature,
} from '../../../middlewares/merchant.middleware.js';

import {
    airportRideFareEstimate,
    bookAirportRide,
    updateAirportRide,
    getAirportRideDetails,
    getAirportRideHistory,
    cancelAirportRide,
    getAirportRideStatus,
    getAirportRideTracking,
    applyAirportRidePromo,
    removeAirportRidePromo,
    applyAirportRideReward,
    removeAirportRideReward,
} from '../../../controller/user/airport/airportRide.controller.js';

const router = express.Router();

router.use(
    firebaseAuthMiddleware,
    resolveMerchantContext({ requireContext: true }),
    requireMerchantAppAccess(),
    requireMerchantFeature('AIRPORT'),
);

router.post('/fare-estimate', airportRideFareEstimate);
router.post('/book', bookAirportRide);
router.patch('/update', updateAirportRide);
router.get('/details', getAirportRideDetails);
router.get('/history', getAirportRideHistory);
router.patch('/cancel', cancelAirportRide);
router.get('/status', getAirportRideStatus);
router.get('/track', getAirportRideTracking);
router.post('/apply-promo', applyAirportRidePromo);
router.post('/remove-promo', removeAirportRidePromo);
router.post('/apply-reward', applyAirportRideReward);
router.post('/remove-reward', removeAirportRideReward);

export default router;  
