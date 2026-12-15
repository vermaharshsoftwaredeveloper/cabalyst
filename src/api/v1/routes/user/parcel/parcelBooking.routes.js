
import express from 'express';
import firebaseAuthMiddleware from '../../../middlewares/firebaseAuth.middleware.js';
import {
    resolveMerchantContext,
    requireMerchantAppAccess,
    requireMerchantFeature,
} from '../../../middlewares/merchant.middleware.js';
import {
    fareEstimateParcel,
    bookParcel,
    getParcelDetails,
    getParcelHistory,
    cancelParcel,
    getParcelStatus,
    updateParcelBooking,
    applyParcelPromo,
    removeParcelPromo,
    applyParcelReward,
    removeParcelReward,
} from '../../../controller/user/parcel/parcelBooking.controller.js';

const router = express.Router();

router.use(
    firebaseAuthMiddleware,
    resolveMerchantContext({ requireContext: true }),
    requireMerchantAppAccess(),
    requireMerchantFeature('PARCEL'),
);

router.post('/fare-estimate', fareEstimateParcel);
router.post('/book', bookParcel);
router.get('/details', getParcelDetails);
router.get('/history', getParcelHistory);
router.patch('/cancel', cancelParcel);
router.get('/status', getParcelStatus);

router.patch('/update', updateParcelBooking);
router.post('/apply-promo', applyParcelPromo);
router.post('/remove-promo', removeParcelPromo);
router.post('/apply-reward', applyParcelReward);
router.post('/remove-reward', removeParcelReward);


export default router;
