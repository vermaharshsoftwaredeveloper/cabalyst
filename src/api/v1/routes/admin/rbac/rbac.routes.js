import { Router } from 'express';
import { rbacModules } from '../../../constants/rbac.constant.js';
import { requireModulePermission } from '../../../middlewares/routePermission.middleware.js';
import {
    activateAdminUser,
    createAdminUser,
    deactivateAdminUser,
    createPermissionGroup,
    deletePermissionGroup,
    getPermissionGroupById,
    getAdminAuditLogById,
    getUserAccessGroups,
    getUserEffectivePermissions,
    listAdminUsers,
    getAdminUserById,
    listAdminAuditLogs,
    exportAdminAuditLogs,
    listPermissionCatalog,
    listPermissionGroups,
    replaceUserAccessGroups,
    seedPermissionCatalog,
    updatePermissionGroup,
    updateAdminUser,
    clearAdminAuditLogs,
} from '../../../controller/admin/rbac/rbac.controller.js';

const router = Router();

router.get('/permissions', requireModulePermission(rbacModules.PERMISSIONS), listPermissionCatalog);
router.post('/permissions/seed', requireModulePermission(rbacModules.PERMISSIONS), seedPermissionCatalog);

router.get('/roles', requireModulePermission(rbacModules.ROLES), listPermissionGroups);
router.post('/roles', requireModulePermission(rbacModules.ROLES), createPermissionGroup);
router.get('/roles/:id', requireModulePermission(rbacModules.ROLES), getPermissionGroupById);
router.patch('/roles/:id', requireModulePermission(rbacModules.ROLES), updatePermissionGroup);
router.delete('/roles/:id', requireModulePermission(rbacModules.ROLES), deletePermissionGroup);

router.post('/users', requireModulePermission(rbacModules.ROLES), createAdminUser);
router.get('/users', requireModulePermission(rbacModules.ROLES), listAdminUsers);
router.get('/users/:id', requireModulePermission(rbacModules.ROLES), getAdminUserById);
router.patch('/users/:id', requireModulePermission(rbacModules.ROLES), updateAdminUser);
router.patch('/users/:id/activate', requireModulePermission(rbacModules.ROLES), activateAdminUser);
router.patch('/users/:id/deactivate', requireModulePermission(rbacModules.ROLES), deactivateAdminUser);
router.get('/users/:id/access-groups', requireModulePermission(rbacModules.ROLES), getUserAccessGroups);
router.put('/users/:id/access-groups', requireModulePermission(rbacModules.ROLES), replaceUserAccessGroups);
router.get('/users/:id/effective-permissions', requireModulePermission(rbacModules.ROLES), getUserEffectivePermissions);

router.get('/audit-logs', requireModulePermission(rbacModules.AUDIT), listAdminAuditLogs);
router.get('/audit-logs/export', requireModulePermission(rbacModules.AUDIT), exportAdminAuditLogs);
router.delete('/audit-logs', requireModulePermission(rbacModules.AUDIT), clearAdminAuditLogs);
router.get('/audit-logs/:id', requireModulePermission(rbacModules.AUDIT), getAdminAuditLogById);

export default router;
