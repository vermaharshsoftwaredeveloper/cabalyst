import { Router } from 'express';
import authMiddleware from '../v1/middlewares/auth.middleware.js';
import { requireActiveAccount, requireAnyRole } from '../v1/middlewares/permission.middleware.js';
import { resolveMerchantContext, requireMerchantAdmin } from '../v1/middlewares/merchant.middleware.js';
import adminPlanEntitlementRoutes from './routes/admin/entitlement/plan/plan.routes.js';
import merchantPlanRoutes from './routes/merchant/plan/merchantPlan.routes.js';
import { handleRazorpayWebhook } from './controller/merchant/plan/merchantPlan.controller.js';
import v1Router from '../v1/index.js';

const router = Router();
const adminOnly = [authMiddleware, requireActiveAccount(), requireAnyRole(['ADMIN', 'SUPER_ADMIN', 'STAFF'])];
const merchantAccess = [
    authMiddleware,
    requireActiveAccount(),
    resolveMerchantContext({ requireContext: true }),
    requireMerchantAdmin(['MERCHANT_OWNER', 'MERCHANT_ADMIN'])
];

// Public Webhook route for Razorpay subscription auto-pay (verified via x-razorpay-signature)
router.post(['/merchant/plan/webhook/razorpay', '/plan/webhook/razorpay'], handleRazorpayWebhook);

// Admin Plan routes (Entitlement module)
router.use(["/plan", "/admin/plan"], ...adminOnly, adminPlanEntitlementRoutes);

// Merchant Plan routes
router.use("/merchant/plan", ...merchantAccess, merchantPlanRoutes);

// Fallback all remaining v1 routes onto /v2
router.use(v1Router);

export default router;

