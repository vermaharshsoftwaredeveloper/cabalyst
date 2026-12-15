import express from 'express';
import {
    resolveMerchantContext,
    requireMerchantAppAccess,
    requireMerchantFeature,
} from '../../../middlewares/merchant.middleware.js';
import { getAvailablePromos, getOngoingOffers } from '../../../controller/user/promo/promo.controller.js';

const router = express.Router();

router.use(
    resolveMerchantContext({ requireContext: true }),
    requireMerchantAppAccess(),
    requireMerchantFeature('PROMO_CODES'),
);

router.post('/available', getAvailablePromos);
router.get('/offers', getOngoingOffers);
router.get('/ongoing', getOngoingOffers);
router.post('/offers', getOngoingOffers);

export default router;
