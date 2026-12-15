import { Router } from 'express';
import {
    forgotPassword,
    verifyOtp,
    resetPassword,
    signinAdminEmail,
} from '../../../controller/admin/auth/adminAuth.controller.js';

const router = Router();

router.post('/signin-email', signinAdminEmail);
router.post('/forgot-password', forgotPassword);
router.post('/verify-otp', verifyOtp);
router.post('/reset-password', resetPassword);

export default router;
