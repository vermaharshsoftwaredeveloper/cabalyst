import { Router } from 'express';
import { requirePermission } from '../../../middlewares/permission.middleware.js';
import {
    getAdminSettings,
    updateAdminSettings,
} from '../../../controller/admin/setting/adminSetting.controller.js';

const router = Router();

router.get('/', requirePermission('ADMIN_SETTING', 'read'), getAdminSettings);
router.patch('/', requirePermission('ADMIN_SETTING', 'update'), updateAdminSettings);

export default router;
