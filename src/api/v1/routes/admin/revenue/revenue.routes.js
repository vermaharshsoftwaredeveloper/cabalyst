import { Router } from 'express';
import { rbacModules } from '../../../constants/rbac.constant.js';
import { requirePermission } from '../../../middlewares/permission.middleware.js';
import * as revenueController from '../../../controller/admin/revenue/revenue.controller.js';

const router = Router();

router.get('/', requirePermission(rbacModules.PRICING, 'read'), revenueController.getRevenue);
router.get('/commission', requirePermission(rbacModules.PRICING, 'read'), revenueController.getRevenueCommission);
router.patch('/commission', requirePermission(rbacModules.PRICING, 'update'), revenueController.updateRevenueCommission);
router.get('/platform-fee-gst', requirePermission(rbacModules.PRICING, 'read'), revenueController.getPlatformFeeGst);
router.patch('/platform-fee-gst', requirePermission(rbacModules.PRICING, 'update'), revenueController.updatePlatformFeeGst);

export default router;
