import express from 'express';
import authMiddleware, { optionalAuthMiddleware } from '../../../middlewares/auth.middleware.js';
import { resolveMerchantContext, requireMerchantAppAccess } from '../../../middlewares/merchant.middleware.js';
import { requireActiveAccount, requireAnyRole } from '../../../middlewares/permission.middleware.js';

import {
    registerDriver,
    getDriverById,
    getDriverMe,
    getDriverSummary,
    getDriverDashboardSummary,
    getAllDrivers,
    updateDriver,
    updateDriverMe,
    requestDriverAccountDeletion,
    recoverDriverAccount,
    softDeleteDriver,
    recoverDriver,
} from '../../../controller/driver/driverProfile/driverProfile.controller.js';
import { getFaqs } from '../../../controller/common/faq/faq.controller.js';
import { updateFcmToken } from '../../../controller/user/userProfile/profile.controller.js';

const router = express.Router();
const driverOnly = [authMiddleware, requireActiveAccount(), requireAnyRole(['DRIVER'])];
const driverAppOnly = [
    ...driverOnly,
    resolveMerchantContext({ requireContext: true }),
    requireMerchantAppAccess(),
];
const driverAccountGate = [
    authMiddleware,
    requireAnyRole(['DRIVER']),
    resolveMerchantContext({ requireContext: true }),
    requireMerchantAppAccess(),
];
const adminOnly = [authMiddleware, requireActiveAccount(), requireAnyRole(['ADMIN', 'SUPER_ADMIN', 'STAFF'])];

router.post('/register', optionalAuthMiddleware, registerDriver);
router.post('/fcm-token', ...driverAccountGate, updateFcmToken);
router.get('/me', ...driverAccountGate, getDriverMe);
router.put('/me', ...driverAccountGate, updateDriverMe);
router.put('/profile/update', ...driverAccountGate, updateDriverMe);
router.get('/summary', ...driverAppOnly, getDriverSummary);
router.get(['/dashboard/summary', '/dashboard'], ...driverAppOnly, getDriverDashboardSummary);
router.get('/faqs', ...driverAppOnly, getFaqs);

// account lifecycle (self deletion and 30-day recovery)
router.delete('/account/delete', ...driverAccountGate, requestDriverAccountDeletion);
router.delete('/account', ...driverAccountGate, requestDriverAccountDeletion);
router.put('/account/recover', ...driverAccountGate, recoverDriverAccount);
router.delete('/delete', ...driverAccountGate, softDeleteDriver);
router.put('/recover', ...driverAccountGate, recoverDriver);

// admin-only driver management routes
router.get('/', ...adminOnly, getAllDrivers);
router.get('/:uid', ...adminOnly, getDriverById);
router.put('/:uid', ...adminOnly, updateDriver);

export default router;
