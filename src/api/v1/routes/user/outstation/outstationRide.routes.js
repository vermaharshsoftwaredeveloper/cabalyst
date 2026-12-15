import express from 'express';
import firebaseAuthMiddleware from '../../../middlewares/firebaseAuth.middleware.js';
import {
    resolveMerchantContext,
    requireMerchantAppAccess,
    requireMerchantFeature,
} from '../../../middlewares/merchant.middleware.js';

import {
    outstationRideFareEstimate,
    bookOutstationRide,
    updateOutstationRide,
    getOutstationRideDetails,
    getOutstationRideHistory,
    cancelOutstationRide,
    getOutstationRideStatus,
    getOutstationRideTracking,
    applyOutstationRidePromo,
    removeOutstationRidePromo,
    applyOutstationRideReward,
    removeOutstationRideReward,
    pauseOutstationRide,
    resumeOutstationRide,
} from '../../../controller/user/outstation/outstationRide.controller.js';

const router = express.Router();

router.use(
    firebaseAuthMiddleware,
    resolveMerchantContext({ requireContext: true }),
    requireMerchantAppAccess(),
    requireMerchantFeature('OUTSTATION'),
);

router.post('/fare-estimate', outstationRideFareEstimate);
router.post('/book', bookOutstationRide);
router.patch('/update', updateOutstationRide);
router.get('/details', getOutstationRideDetails);
router.get('/history', getOutstationRideHistory);
router.patch('/cancel', cancelOutstationRide);
router.get('/status', getOutstationRideStatus);
router.get('/track', getOutstationRideTracking);
router.post('/apply-promo', applyOutstationRidePromo);
router.post('/remove-promo', removeOutstationRidePromo);
router.post('/apply-reward', applyOutstationRideReward);
router.post('/remove-reward', removeOutstationRideReward);
router.post('/pause', pauseOutstationRide);
router.post('/resume', resumeOutstationRide);

export default router;
