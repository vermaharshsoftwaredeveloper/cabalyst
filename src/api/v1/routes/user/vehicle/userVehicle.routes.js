import express from 'express';
import firebaseAuthMiddleware from '../../../middlewares/firebaseAuth.middleware.js';
import {
    resolveMerchantContext,
    requireMerchantAppAccess,
    requireMerchantFeature,
} from '../../../middlewares/merchant.middleware.js';
import {
    getAvailableCab,
    getFareEstimate,
    getMerchantVehicleCategories,
} from '../../../controller/user/vehicle/userVehicle.controller.js';

const router = express.Router();

// Public open API
router.get('/categories', resolveMerchantContext({ requireContext: true }), getMerchantVehicleCategories);

router.use(
    firebaseAuthMiddleware,
    resolveMerchantContext({ requireContext: true }),
    requireMerchantAppAccess(),
    requireMerchantFeature('LOCAL_RIDE'),
);

router.post('/available-cab', getAvailableCab);
router.post('/fare-estimate', getFareEstimate);

export default router;
