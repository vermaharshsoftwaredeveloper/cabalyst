import express from 'express';
import authMiddleware from '../../../middlewares/auth.middleware.js';
import { requireActiveAccount } from '../../../middlewares/permission.middleware.js';
import {
  resolveMerchantContext,
  requireMerchantAdmin,
  requireMerchantWebAccess,
} from '../../../middlewares/merchant.middleware.js';
import {
  getRoutes,
  getRouteCities,
  getRouteVehicleCategories,
  createRoute,
  getRouteDetail,
  updateRoute,
  updateRouteStatus,
  deleteRoute,
} from '../../../controller/merchant/route/merchantRoute.controller.js';

const router = express.Router();

router.use(
  authMiddleware,
  requireActiveAccount(),
  requireMerchantAdmin(['MERCHANT_OWNER', 'MERCHANT_ADMIN', 'MERCHANT_STAFF']),
  resolveMerchantContext({ requireContext: true }),
  requireMerchantWebAccess(),
);

router.get('/cities', getRouteCities);
router.get('/vehicle-categories', getRouteVehicleCategories);
router.get('/all', getRoutes);
router.get('/', getRoutes);
router.post('/', createRoute);
router.get('/:id', getRouteDetail);
router.put('/:id', updateRoute);
router.patch('/:id', updateRoute);
router.patch('/:id/status', updateRouteStatus);
router.delete('/:id', deleteRoute);

export default router;

