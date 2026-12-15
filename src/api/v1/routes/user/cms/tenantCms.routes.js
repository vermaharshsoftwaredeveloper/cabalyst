import express from 'express';
import {
    getPublishedContent,
    getPublishedContentPageBySlugOrId,
    getPublishedFaqs,
    getMediaConfig,
} from '../../../controller/user/cms/tenantCms.controller.js';

import { resolveMerchantContext } from '../../../middlewares/merchant.middleware.js';

const router = express.Router();

router.use(resolveMerchantContext({ requireContext: true }));

router.get('/content', getPublishedContent);
router.get('/content/:idOrSlug', getPublishedContentPageBySlugOrId);
router.get('/faqs', getPublishedFaqs);
router.get('/media', getMediaConfig);

export default router;
