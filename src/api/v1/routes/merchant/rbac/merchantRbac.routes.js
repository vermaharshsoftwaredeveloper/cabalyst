import { Router } from 'express';
import authMiddleware from '../../../middlewares/auth.middleware.js';
import { requireActiveAccount } from '../../../middlewares/permission.middleware.js';
import { resolveMerchantContext, requireMerchantAdmin } from '../../../middlewares/merchant.middleware.js';
import {
    listPermissionCatalog,
    seedPermissionCatalog,
    listPermissionGroups,
    createPermissionGroup,
    getPermissionGroupById,
    updatePermissionGroup,
    deletePermissionGroup,
    createAdminUser,
    listAdminUsers,
    getAdminUserById,
    updateAdminUser,
    activateAdminUser,
    deactivateAdminUser,
    getUserAccessGroups,
    replaceUserAccessGroups,
    getUserEffectivePermissions,
    listAdminAuditLogs,
    exportAdminAuditLogs,
    clearAdminAuditLogs,
    getAdminAuditLogById,
} from '../../../controller/merchant/rbac/merchantRbac.controller.js';

const router = Router();

// Apply authMiddleware first to authenticate user and populate req.user/req.merchantId, then verify active account, resolve merchant context, and enforce owner/admin access
router.use(authMiddleware);
router.use(requireActiveAccount());
router.use(resolveMerchantContext({ requireContext: true }));
router.use(requireMerchantAdmin(['MERCHANT_OWNER', 'MERCHANT_ADMIN']));

// Catalog APIs
router.get('/permissions', listPermissionCatalog);
router.post('/permissions/seed', seedPermissionCatalog);

// Role/Group APIs
router.get('/roles', listPermissionGroups);
router.post('/roles', createPermissionGroup);
router.get('/roles/:id', getPermissionGroupById);
router.patch('/roles/:id', updatePermissionGroup);
router.delete('/roles/:id', deletePermissionGroup);

// Staff APIs
router.post('/users', createAdminUser);
router.get('/users', listAdminUsers);
router.get('/users/:id', getAdminUserById);
router.patch('/users/:id', updateAdminUser);
router.patch('/users/:id/activate', activateAdminUser);
router.patch('/users/:id/deactivate', deactivateAdminUser);
router.get('/users/:id/access-groups', getUserAccessGroups);
router.put('/users/:id/access-groups', replaceUserAccessGroups);
router.get('/users/:id/effective-permissions', getUserEffectivePermissions);

// Audit Log APIs
router.get('/audit-logs', listAdminAuditLogs);
router.get('/audit-logs/export', exportAdminAuditLogs);
router.delete('/audit-logs', clearAdminAuditLogs);
router.get('/audit-logs/:id', getAdminAuditLogById);

export default router;
