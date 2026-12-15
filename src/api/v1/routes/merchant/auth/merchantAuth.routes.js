import express from 'express';
import authMiddleware from '../../../middlewares/auth.middleware.js';
import { requireActiveAccount } from '../../../middlewares/permission.middleware.js';
import {
    resolveMerchantContext,
    requireMerchantAdmin,
    requireMerchantWebAccess,
} from '../../../middlewares/merchant.middleware.js';
import { me, signOut, signinEmail, register, updateMe, changePassword, forgotPassword, verifyOtp, resetPassword } from '../../../controller/merchant/auth/merchantAuth.controller.js';

const router = express.Router();

router.post('/register', register);
router.post('/signin-email', signinEmail);
router.post('/signout', authMiddleware, signOut);
router.get('/me', authMiddleware, requireActiveAccount(), resolveMerchantContext({ requireContext: true }), me);
router.get('/getProfile', authMiddleware, requireActiveAccount(), resolveMerchantContext({ requireContext: true }), me);
router.get('/profile', authMiddleware, requireActiveAccount(), resolveMerchantContext({ requireContext: true }), me);
router.patch(
    '/me',
    authMiddleware,
    requireActiveAccount(),
    resolveMerchantContext({ requireContext: true }),
    requireMerchantWebAccess(),
    requireMerchantAdmin(['MERCHANT_OWNER', 'MERCHANT_ADMIN']),
    updateMe,
);

router.post(
    '/change-password',
    authMiddleware,
    requireActiveAccount(),
    resolveMerchantContext({ requireContext: true }),
    changePassword,
);

router.post('/forgot-password', forgotPassword);
router.post('/verify-otp', verifyOtp);
router.post('/reset-password', resetPassword);

export default router;
