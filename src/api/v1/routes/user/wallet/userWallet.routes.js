import express from 'express';
import { initiateTopup, verifyTopup } from '../../../controller/user/wallet/userWallet.controller.js';
import firebaseAuthMiddleware from '../../../middlewares/firebaseAuth.middleware.js';
import { resolveMerchantContext, requireMerchantAppAccess } from '../../../middlewares/merchant.middleware.js';

const router = express.Router();

router.use(
    firebaseAuthMiddleware,
    resolveMerchantContext({ requireContext: true }),
    requireMerchantAppAccess(),
);

router.post('/topup/initiate', initiateTopup);
router.post('/topup/verify', verifyTopup);

export default router;
