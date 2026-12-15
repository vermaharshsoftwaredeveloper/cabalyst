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
    createPlan,
    getPlans,
    getPlanDetails,
    updatePlan,
    deletePlan,
    getPurchases,
    downloadPurchasePdf
} from '../../../controller/merchant/driverSubscription/driverSubscription.controller.js';

const router = express.Router();
const merchantAccess = [
    authMiddleware,
    requireActiveAccount(),
    requireMerchantAdmin(['MERCHANT_OWNER', 'MERCHANT_ADMIN', 'MERCHANT_STAFF']),
    resolveMerchantContext({ requireContext: true }),
    requireMerchantWebAccess(),
];

router.post('/plans', ...merchantAccess, requireMerchantOperation('DRIVER_MANAGEMENT', 'create'), createPlan);
router.get('/plans', ...merchantAccess, requireMerchantOperation('DRIVER_MANAGEMENT', 'read'), getPlans);
router.get('/plans/:id', ...merchantAccess, requireMerchantOperation('DRIVER_MANAGEMENT', 'read'), getPlanDetails);
router.put('/plans/:id', ...merchantAccess, requireMerchantOperation('DRIVER_MANAGEMENT', 'update'), updatePlan);
router.delete('/plans/:id', ...merchantAccess, requireMerchantOperation('DRIVER_MANAGEMENT', 'delete'), deletePlan);
router.get('/purchases', ...merchantAccess, requireMerchantOperation('DRIVER_MANAGEMENT', 'read'), getPurchases);
router.get('/purchases/:id/pdf', ...merchantAccess, requireMerchantOperation('DRIVER_MANAGEMENT', 'read'), downloadPurchasePdf);

export default router;
