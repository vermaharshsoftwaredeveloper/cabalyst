import express from 'express';
import authMiddleware from '../../../middlewares/auth.middleware.js';
import { requireActiveAccount } from '../../../middlewares/permission.middleware.js';
import {
    resolveMerchantContext,
    requireMerchantAdmin,
} from '../../../middlewares/merchant.middleware.js';
import {
    getStorageOverview,
    getKycDriverFolders,
    getKycDriverFiles,
    getCallRecordingBookingFolders,
    getBookingCallRecordingFiles,
    cleanupStorageFiles,
    deleteSingleStorageFile,
    downloadSingleStorageFile,
    downloadBatchStorageFiles,
} from '../../../controller/merchant/storage/merchantStorage.controller.js';

const router = express.Router();

const merchantReadAccess = [
    authMiddleware,
    requireActiveAccount(),
    requireMerchantAdmin(['MERCHANT_OWNER', 'MERCHANT_ADMIN', 'MERCHANT_STAFF']),
    resolveMerchantContext({ requireContext: true }),
];

const merchantCleanupAccess = [
    authMiddleware,
    requireActiveAccount(),
    requireMerchantAdmin(['MERCHANT_OWNER', 'MERCHANT_ADMIN']),
    resolveMerchantContext({ requireContext: true }),
];

// Root File Manager overview (Quota + 2 folders: KYC Documents, Call Recordings)
router.get('/overview', ...merchantReadAccess, getStorageOverview);

// Folder 1: KYC Documents (Driver folders & files)
router.get('/kyc-documents/drivers', ...merchantReadAccess, getKycDriverFolders);
router.get('/kyc-documents/drivers/:driverId/files', ...merchantReadAccess, getKycDriverFiles);

// Folder 2: Call Recordings (Booking folders & recording files)
router.get('/call-recordings/bookings', ...merchantReadAccess, getCallRecordingBookingFolders);
router.get('/call-recordings/bookings/:bookingId/files', ...merchantReadAccess, getBookingCallRecordingFiles);

// Clean Up: Single & Multiple file/folder deletion
router.delete('/files', ...merchantCleanupAccess, cleanupStorageFiles);
router.post('/files/delete', ...merchantCleanupAccess, cleanupStorageFiles);
router.delete('/files/:fileId', ...merchantCleanupAccess, deleteSingleStorageFile);

// Download: Single file & Multiple files (.zip or mode=urls)
router.get('/download', ...merchantReadAccess, downloadSingleStorageFile);
router.post('/download-batch', ...merchantReadAccess, downloadBatchStorageFiles);

export default router;

