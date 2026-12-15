import express from 'express';
import authMiddleware from '../../../middlewares/auth.middleware.js';
import { requireActiveAccount } from '../../../middlewares/permission.middleware.js';
import {
    resolveMerchantContext,
    requireMerchantAdmin,
    requireMerchantOperation,
    requireMerchantWebAccess,
} from '../../../middlewares/merchant.middleware.js';
import {
    createMerchantAccessGrant,
    getMerchantAccessAuditLogById,
    getMerchantAccessGrantById,
    listMerchantAccessAuditLogs,
    listMerchantAccessGrants,
    revokeMerchantAccessGrant,
    updateMerchantAccessGrant,
} from '../../../controller/merchant/access/merchantAccess.controller.js';

const router = express.Router();

router.use(
    authMiddleware,
    requireActiveAccount(),
    requireMerchantAdmin(['MERCHANT_OWNER']),
    resolveMerchantContext({ requireContext: true }),
    requireMerchantWebAccess(),
);

router.get('/grants', requireMerchantOperation('USER_MANAGEMENT', 'read'), listMerchantAccessGrants);
router.post('/grants', requireMerchantOperation('USER_MANAGEMENT', 'create'), createMerchantAccessGrant);
router.get('/grants/:id', requireMerchantOperation('USER_MANAGEMENT', 'read'), getMerchantAccessGrantById);
router.put('/grants/:id', requireMerchantOperation('USER_MANAGEMENT', 'update'), updateMerchantAccessGrant);
router.patch('/grants/:id/revoke', requireMerchantOperation('USER_MANAGEMENT', 'delete'), revokeMerchantAccessGrant);

router.get('/audit-logs', requireMerchantOperation('REPORTS', 'read'), listMerchantAccessAuditLogs);
router.get('/audit-logs/:id', requireMerchantOperation('REPORTS', 'read'), getMerchantAccessAuditLogById);

export default router;
