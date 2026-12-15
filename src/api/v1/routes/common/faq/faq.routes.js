import express from 'express';
import authMiddleware from '../../../middlewares/auth.middleware.js';
import { requireActiveAccount } from '../../../middlewares/permission.middleware.js';
import { resolveMerchantContext, requireMerchantAppAccess } from '../../../middlewares/merchant.middleware.js';
import { getFaqs } from '../../../controller/common/faq/faq.controller.js';

const router = express.Router();

const commonGate = [
    authMiddleware,
    requireActiveAccount(),
    resolveMerchantContext({ requireContext: true }),
    requireMerchantAppAccess(),
];

// GET /v1/faqs (usable by both Passenger and Driver)
router.get('/', ...commonGate, getFaqs);

export default router;
