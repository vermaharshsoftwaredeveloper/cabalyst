import express from 'express';
import authMiddleware from '../../../middlewares/auth.middleware.js';
import { requireActiveAccount } from '../../../middlewares/permission.middleware.js';
import {
    resolveMerchantContext,
    requireMerchantAdmin,
    requireMerchantWebAccess,
    requireMerchantOperation
} from '../../../middlewares/merchant.middleware.js';
import {
    getStats,
    findAllContent,
    findOneContent,
    updateContent,
    createFaq,
    findAllFaqs,
    findOneFaq,
    updateFaq,
    removeFaq,
    getMedia,
    updateMedia
} from '../../../controller/merchant/cms/merchantCms.controller.js';

const router = express.Router();

const merchantAccess = [
    authMiddleware,
    requireActiveAccount(),
    requireMerchantAdmin(['MERCHANT_OWNER', 'MERCHANT_ADMIN', 'MERCHANT_STAFF']),
    resolveMerchantContext({ requireContext: true }),
    requireMerchantWebAccess(),
];

// Content Routes
router.get('/content/stats', ...merchantAccess, requireMerchantOperation('CMS', 'read'), getStats);
router.get('/content', ...merchantAccess, requireMerchantOperation('CMS', 'read'), findAllContent);
router.get('/content/:id', ...merchantAccess, requireMerchantOperation('CMS', 'read'), findOneContent);
router.put('/content/:id', ...merchantAccess, requireMerchantOperation('CMS', 'update'), updateContent);

// FAQ Routes
router.post('/faqs', ...merchantAccess, requireMerchantOperation('CMS', 'create'), createFaq);
router.get('/faqs', ...merchantAccess, requireMerchantOperation('CMS', 'read'), findAllFaqs);
router.get('/faqs/:id', ...merchantAccess, requireMerchantOperation('CMS', 'read'), findOneFaq);
router.put('/faqs/:id', ...merchantAccess, requireMerchantOperation('CMS', 'update'), updateFaq);
router.delete('/faqs/:id', ...merchantAccess, requireMerchantOperation('CMS', 'delete'), removeFaq);

// Media Routes
router.get('/media', ...merchantAccess, requireMerchantOperation('CMS', 'read'), getMedia);
router.post('/media', ...merchantAccess, requireMerchantOperation('CMS', 'update'), updateMedia);
router.put('/media', ...merchantAccess, requireMerchantOperation('CMS', 'update'), updateMedia);

export default router;
