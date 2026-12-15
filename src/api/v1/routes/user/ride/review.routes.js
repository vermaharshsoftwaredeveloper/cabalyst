

import express from 'express';
import firebaseAuthMiddleware from '../../../middlewares/firebaseAuth.middleware.js';
import { resolveMerchantContext, requireMerchantAppAccess } from '../../../middlewares/merchant.middleware.js';


import {
    submitReview,
    skipReview,
    getReviewsByTarget,

} from '../../../controller/user/ride/review.controller.js';

const router = express.Router();
const appAccessGate = [
    firebaseAuthMiddleware,
    resolveMerchantContext({ requireContext: true }),
    requireMerchantAppAccess(),
];

router.post('/', ...appAccessGate, submitReview);
router.post('/skip', ...appAccessGate, skipReview);
router.get('/:targetType/:targetId', getReviewsByTarget);

export default router;
