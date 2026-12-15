
import express from 'express';
import authMiddleware from '../../../middlewares/auth.middleware.js';
import { requireActiveAccount } from '../../../middlewares/permission.middleware.js';
import { requireMerchantTenantHeader } from '../../../middlewares/merchant.middleware.js';
import {
    socialAuth, signupEmail, signinEmail, verifyEmailOtp, sendLink, passwordReset, verifyPasswordToken, firebasePhoneSignIn, testLogin,
    signOut, me, forgotPassword, verifyOtp, resetPassword, changePassword, sendMsg91PhoneOtp, msg91PhoneSignIn,
    sendSignupPhoneOtp, sendEmailVerificationOtp, verifyEmailVerificationOtp, onboardingUser
} from '../../../controller/user/auth/auth.controller.js';

const router = express.Router();

router.get('/me', authMiddleware, requireActiveAccount(), me);
router.post('/signout', signOut);
router.post('/social', socialAuth);
router.post('/signup-email', signupEmail);
router.post('/signup/send-phone-otp', requireMerchantTenantHeader, sendSignupPhoneOtp);
router.post('/email/send-otp', requireMerchantTenantHeader, sendEmailVerificationOtp);
router.post('/email/verify-otp', requireMerchantTenantHeader, verifyEmailVerificationOtp);
router.post('/verify-email-otp', verifyEmailOtp);
router.post('/signin-email', signinEmail);
router.post('/forgot/password/link', sendLink);
router.post('/forgot/password', passwordReset);
router.post('/forgot/password/verify-token', verifyPasswordToken);
router.post('/forgot-password', forgotPassword);
router.post('/verify-otp', verifyOtp);
router.post('/reset-password', resetPassword);
router.post('/change-password', authMiddleware, requireActiveAccount(), changePassword);
router.post('/phone/firebase-signin', firebasePhoneSignIn);
router.post('/phone/msg91/send-otp', requireMerchantTenantHeader, sendMsg91PhoneOtp);
router.post('/phone/msg91/signin', requireMerchantTenantHeader, msg91PhoneSignIn);
router.post('/onboarding', requireMerchantTenantHeader, authMiddleware, onboardingUser);
router.post('/phone/test-login', requireMerchantTenantHeader, testLogin);

export default router;