import express from 'express';
import authMiddleware from '../../../middlewares/auth.middleware.js';
import { requireAnyRole } from '../../../middlewares/permission.middleware.js';
import { requireMerchantTenantHeader } from '../../../middlewares/merchant.middleware.js';
import {
    driverLogin,
    driverLogout,
    driverMe,
    sendDriverMsg91PhoneOtp,
    driverMsg91PhoneSignIn,
} from '../../../controller/driver/auth/driverAuth.controller.js';

const router = express.Router();

// Driver authentication - open for drivers of all merchants using merchant displayId
router.post('/login', driverLogin);
router.post('/signin', driverLogin);

// Driver MSG91 Phone Authentication
router.post('/phone/msg91/send-otp', requireMerchantTenantHeader, sendDriverMsg91PhoneOtp);
router.post('/phone/msg91/signin', requireMerchantTenantHeader, driverMsg91PhoneSignIn);
router.post('/phone/msg91/login', requireMerchantTenantHeader, driverMsg91PhoneSignIn);

// Driver profile - fetch currently authenticated driver profile (short & sweet)
router.get('/me', authMiddleware, requireAnyRole(['DRIVER']), driverMe);

// Driver logout - revokes token and session
router.post('/logout', authMiddleware, requireAnyRole(['DRIVER']), driverLogout);
router.post('/signout', authMiddleware, requireAnyRole(['DRIVER']), driverLogout);

export default router;
