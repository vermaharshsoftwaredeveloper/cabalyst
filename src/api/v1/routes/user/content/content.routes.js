import express from 'express';
import authMiddleware from '../../../middlewares/auth.middleware.js';
import { requireActiveAccount } from '../../../middlewares/permission.middleware.js';
import { resolveMerchantContext, requireMerchantAppAccess } from '../../../middlewares/merchant.middleware.js';
import {
    getPublishedContentPages,
    getPublishedContentPageBySlug,
    getMerchantSupportDetails,
} from '../../../controller/user/content/content.controller.js';

const router = express.Router();

// Only require the merchant context (x-merchant-id header) for these public routes
const merchantContentGate = [
    resolveMerchantContext({ requireContext: true }),
];

router.get('/pages', ...merchantContentGate, getPublishedContentPages);
router.get('/pages/:slug', ...merchantContentGate, getPublishedContentPageBySlug);
router.get('/support', ...merchantContentGate, getMerchantSupportDetails);

export default router;
