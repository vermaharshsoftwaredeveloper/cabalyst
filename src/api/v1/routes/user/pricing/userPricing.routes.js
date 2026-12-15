import express from 'express';
import firebaseAuthMiddleware from '../../../middlewares/firebaseAuth.middleware.js';
import { resolveMerchantContext, requireMerchantAppAccess } from '../../../middlewares/merchant.middleware.js';
import { getApplicableUserPricing } from '../../../controller/user/pricing/userPricing.controller.js';

const router = express.Router();

router.use(
    firebaseAuthMiddleware,
    resolveMerchantContext({ requireContext: true }),
    requireMerchantAppAccess(),
);

router.get('/applicable', getApplicableUserPricing);

export default router;
