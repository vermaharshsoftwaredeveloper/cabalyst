import express from 'express';
import { resolveMerchantContext, requireMerchantAppAccess } from '../../../middlewares/merchant.middleware.js';

import {getProfile,softDeleteUser,recoverUser,
} from '../../../controller/user/user/user.controller.js';

const router = express.Router();
const appAccessGate = [
    resolveMerchantContext({ requireContext: true }),
    requireMerchantAppAccess(),
];

router.get('/profile', ...appAccessGate, getProfile);

// actions on user account
router.delete('/:uid/delete', ...appAccessGate, softDeleteUser);
router.put('/:uid/recover', ...appAccessGate, recoverUser);

export default router;
