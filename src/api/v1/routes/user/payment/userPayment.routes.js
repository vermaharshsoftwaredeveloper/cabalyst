import express from 'express';
import { verifyAdvancePayment } from '../../../controller/user/payment/userPayment.controller.js';
import firebaseAuthMiddleware from '../../../middlewares/firebaseAuth.middleware.js';
import { resolveMerchantContext, requireMerchantAppAccess } from '../../../middlewares/merchant.middleware.js';

const router = express.Router();

router.use(
    firebaseAuthMiddleware,
    resolveMerchantContext({ requireContext: true }),
    requireMerchantAppAccess(),
);

router.post('/verify-advance', verifyAdvancePayment);

export default router;
