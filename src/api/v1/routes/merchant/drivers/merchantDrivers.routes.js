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
    approveManageDriver,
    blockManageDriver,
    createManageDriver,
    approveManageDriverDocument,
    exportManageDriverRideHistory,
    exportManageDrivers,
    getAllManageDrivers,
    getManageDriverDocumentById,
    getManageDriverDocumentLogs,
    getManageDriverDocumentSummary,
    getManageDriverDocuments,
    getManageDriverDetails,
    getManageDriverRideHistory,
    rejectManageDriverDocument,
    rejectManageDriver,
    requestManageDriverDocumentReupload,
    unblockManageDriver,
    updateManageDriver,
    getManageDriverWalletTransactions,
    exportManageDriverWalletTransactions,
    getMerchantOwnedDrivers,
} from '../../../controller/merchant/manageDrivers/manageDrivers.controller.js';

const router = express.Router();
const merchantAccess = [
    authMiddleware,
    requireActiveAccount(),
    requireMerchantAdmin(['MERCHANT_OWNER', 'MERCHANT_ADMIN', 'MERCHANT_STAFF']),
    resolveMerchantContext({ requireContext: true }),
    requireMerchantWebAccess(),
];

router.get('/get-all', ...merchantAccess, requireMerchantOperation('DRIVER_MANAGEMENT', 'read'), getAllManageDrivers);
router.get('/isMerchantOWNED', ...merchantAccess, requireMerchantOperation('DRIVER_MANAGEMENT', 'read'), getMerchantOwnedDrivers);
router.post('/create', ...merchantAccess, requireMerchantOperation('DRIVER_MANAGEMENT', 'create'), createManageDriver);
router.get('/details', ...merchantAccess, requireMerchantOperation('DRIVER_MANAGEMENT', 'read'), getManageDriverDetails);
router.put('/update', ...merchantAccess, requireMerchantOperation('DRIVER_MANAGEMENT', 'update'), updateManageDriver);
router.get('/export', ...merchantAccess, requireMerchantOperation('DRIVER_MANAGEMENT', 'export'), exportManageDrivers);
router.get('/ride-history', ...merchantAccess, requireMerchantOperation('DRIVER_MANAGEMENT', 'read'), getManageDriverRideHistory);
router.get('/ride-history/export', ...merchantAccess, requireMerchantOperation('DRIVER_MANAGEMENT', 'export'), exportManageDriverRideHistory);
router.get('/wallet-transactions', ...merchantAccess, requireMerchantOperation('DRIVER_MANAGEMENT', 'read'), getManageDriverWalletTransactions);
router.get('/wallet-transactions/export', ...merchantAccess, requireMerchantOperation('DRIVER_MANAGEMENT', 'export'), exportManageDriverWalletTransactions);
router.get('/documents', ...merchantAccess, requireMerchantOperation('DOCUMENT_MANAGEMENT', 'read'), getManageDriverDocuments);
router.get('/documents/summary', ...merchantAccess, requireMerchantOperation('DOCUMENT_MANAGEMENT', 'read'), getManageDriverDocumentSummary);
router.get('/documents/:documentId', ...merchantAccess, requireMerchantOperation('DOCUMENT_MANAGEMENT', 'read'), getManageDriverDocumentById);
router.get('/documents/:documentId/logs', ...merchantAccess, requireMerchantOperation('DOCUMENT_MANAGEMENT', 'read'), getManageDriverDocumentLogs);
router.patch('/documents/:documentId/approve', ...merchantAccess, requireMerchantOperation('DOCUMENT_MANAGEMENT', 'approve'), approveManageDriverDocument);
router.patch('/documents/:documentId/reject', ...merchantAccess, requireMerchantOperation('DOCUMENT_MANAGEMENT', 'reject'), rejectManageDriverDocument);
router.patch('/documents/:documentId/reupload', ...merchantAccess, requireMerchantOperation('DOCUMENT_MANAGEMENT', 'update'), requestManageDriverDocumentReupload);
router.patch('/approve', ...merchantAccess, requireMerchantOperation('DRIVER_MANAGEMENT', 'approve'), approveManageDriver);
router.patch('/reject', ...merchantAccess, requireMerchantOperation('DRIVER_MANAGEMENT', 'reject'), rejectManageDriver);
router.patch('/block', ...merchantAccess, requireMerchantOperation('DRIVER_MANAGEMENT', 'block'), blockManageDriver);
router.patch('/unblock', ...merchantAccess, requireMerchantOperation('DRIVER_MANAGEMENT', 'unblock'), unblockManageDriver);

export default router;
