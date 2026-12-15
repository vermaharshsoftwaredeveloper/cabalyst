
import express from 'express';
import { resolveMerchantContext, requireMerchantAppAccess } from '../../../middlewares/merchant.middleware.js';
import {
    getBookingTimeline,
    getActivity,
    getReviewEligibility,
    shareRide,
    getRideShares,
    createEmergencyAlert,
    getEmergencyAlerts,
} from '../../../controller/user/ride/rideTimeline.controller.js';

const router = express.Router();

router.use(
    resolveMerchantContext({ requireContext: true }),
    requireMerchantAppAccess(),
);

router.get('/timeline/:bookingId', getBookingTimeline);
router.get('/activity', getActivity);
router.get('/review-eligibility/:bookingId', getReviewEligibility);
router.post('/share', shareRide);
router.get('/share/:bookingId', getRideShares);
router.post('/emergency', createEmergencyAlert);
router.get('/emergency', getEmergencyAlerts);

export default router;
