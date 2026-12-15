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
    blockManageUser,
    createManageUser,
    exportManageUserRideHistory,
    exportManageUserWalletTransactions,
    exportManageUsers,
    getAllManageUsers,
    getManageUserDetails,
    getManageUserRideHistory,
    getManageUserWalletTransactions,
    unblockManageUser,
    updateManageUser,
} from '../../../controller/merchant/manageUsers/manageUsers.controller.js';

const router = express.Router();
const merchantAccess = [
    authMiddleware,
    requireActiveAccount(),
    requireMerchantAdmin(['MERCHANT_OWNER', 'MERCHANT_ADMIN', 'MERCHANT_STAFF']),
    resolveMerchantContext({ requireContext: true }),
    requireMerchantWebAccess(),
];

// router.get('/get-all', ...merchantAccess, requireMerchantOperation('USER_MANAGEMENT', 'read'), getAllManageUsers);
// router.post('/create', ...merchantAccess, requireMerchantOperation('USER_MANAGEMENT', 'create'), createManageUser);
// router.get('/details', ...merchantAccess, requireMerchantOperation('USER_MANAGEMENT', 'read'), getManageUserDetails);
// router.put('/update', ...merchantAccess, requireMerchantOperation('USER_MANAGEMENT', 'update'), updateManageUser);
// router.patch('/block', ...merchantAccess, requireMerchantOperation('USER_MANAGEMENT', 'block'), blockManageUser);
// router.patch('/unblock', ...merchantAccess, requireMerchantOperation('USER_MANAGEMENT', 'unblock'), unblockManageUser);
// router.get('/export', ...merchantAccess, requireMerchantOperation('USER_MANAGEMENT', 'export'), exportManageUsers);
// router.get('/ride-history', ...merchantAccess, requireMerchantOperation('USER_MANAGEMENT', 'read'), getManageUserRideHistory);
// router.get('/ride-history/export', ...merchantAccess, requireMerchantOperation('USER_MANAGEMENT', 'export'), exportManageUserRideHistory);
// router.get('/wallet-transactions', ...merchantAccess, requireMerchantOperation('USER_MANAGEMENT', 'read'), getManageUserWalletTransactions);
// router.get('/wallet-transactions/export', ...merchantAccess, requireMerchantOperation('USER_MANAGEMENT', 'export'), exportManageUserWalletTransactions);

router.get('/get-all', ...merchantAccess, requireMerchantOperation('USER_MANAGEMENT', 'read'), getAllManageUsers);
router.post('/create', ...merchantAccess, requireMerchantOperation('USER_MANAGEMENT', 'create'), createManageUser);
router.get('/details', ...merchantAccess, requireMerchantOperation('USER_MANAGEMENT', 'read'), getManageUserDetails);
router.put('/update', ...merchantAccess, requireMerchantOperation('USER_MANAGEMENT', 'update'), updateManageUser);
router.patch('/block', ...merchantAccess, requireMerchantOperation('USER_MANAGEMENT', 'block'), blockManageUser);
router.patch('/unblock', ...merchantAccess, requireMerchantOperation('USER_MANAGEMENT', 'unblock'), unblockManageUser);
router.get('/export', ...merchantAccess, requireMerchantOperation('USER_MANAGEMENT', 'export'), exportManageUsers);
router.get('/ride-history', ...merchantAccess, requireMerchantOperation('USER_MANAGEMENT', 'read'), getManageUserRideHistory);
router.get('/ride-history/export', ...merchantAccess, requireMerchantOperation('USER_MANAGEMENT', 'export'), exportManageUserRideHistory);
router.get('/wallet-transactions', ...merchantAccess, requireMerchantOperation('USER_MANAGEMENT', 'read'), getManageUserWalletTransactions);
router.get('/wallet-transactions/export', ...merchantAccess, requireMerchantOperation('USER_MANAGEMENT', 'export'), exportManageUserWalletTransactions);

export default router;
