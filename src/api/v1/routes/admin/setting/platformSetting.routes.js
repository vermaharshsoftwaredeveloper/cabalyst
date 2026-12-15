import { Router } from 'express';
import { rbacModules } from '../../../constants/rbac.constant.js';
import { requirePermission } from '../../../middlewares/permission.middleware.js';
import * as platformSettingController from '../../../controller/admin/setting/platformSetting.controller.js';
import * as platformSettingAccessController from '../../../controller/admin/setting/platformSettingAccess.controller.js';

const router = Router();

router.post('/add', requirePermission(rbacModules.SETTINGS, 'create'), platformSettingController.createPlatformSetting);
router.post('/seed', requirePermission(rbacModules.SETTINGS, 'create'), platformSettingController.seedPlatformSettings);

router.post('/update', requirePermission(rbacModules.SETTINGS, 'update'), platformSettingController.updatePlatformSetting);
router.patch('/features/bulk', requirePermission(rbacModules.SETTINGS, 'update'), platformSettingController.bulkUpdatePlatformSettings);
router.patch('/features/:key/toggle', requirePermission(rbacModules.SETTINGS, 'update'), platformSettingController.togglePlatformSetting);
router.patch('/features/:key', requirePermission(rbacModules.SETTINGS, 'update'), platformSettingController.updatePlatformSetting);

router.get('/get/:id', requirePermission(rbacModules.SETTINGS, 'read'), platformSettingController.getPlatformSetting);
router.get('/all', requirePermission(rbacModules.SETTINGS, 'read'), platformSettingController.listPlatformSettings);
router.get('/features', requirePermission(rbacModules.SETTINGS, 'read'), platformSettingController.listPlatformSettings);
router.get('/features/:key', requirePermission(rbacModules.SETTINGS, 'read'), platformSettingController.getPlatformSetting);
router.get('/history', requirePermission(rbacModules.SETTINGS, 'read'), platformSettingController.getPlatformSettingHistory);

router.get('/access', requirePermission(rbacModules.SETTINGS, 'assign'), platformSettingAccessController.listPlatformSettingAccess);
router.get('/access/:adminId', requirePermission(rbacModules.SETTINGS, 'assign'), platformSettingAccessController.getPlatformSettingAccess);
router.post('/access', requirePermission(rbacModules.SETTINGS, 'assign'), platformSettingAccessController.assignPlatformSettingAccess);
router.put('/access', requirePermission(rbacModules.SETTINGS, 'assign'), platformSettingAccessController.assignPlatformSettingAccess);
router.delete('/access/:adminId', requirePermission(rbacModules.SETTINGS, 'assign'), platformSettingAccessController.revokePlatformSettingAccess);

router.delete('/delete/:id', requirePermission(rbacModules.SETTINGS, 'delete'), platformSettingController.deletePlatformSetting);
router.delete('/features/:key', requirePermission(rbacModules.SETTINGS, 'delete'), platformSettingController.deletePlatformSetting);

export default router;
