import {
    success,
    badRequest,
    notFound,
    unknownError,
} from '../../../helper/response.helper.js';
import {
    getMerchantFileManagerOverviewHelper,
    getKycDriverFoldersHelper,
    getKycDriverFilesHelper,
    getCallRecordingBookingFoldersHelper,
    getBookingCallRecordingFilesHelper,
    cleanupMerchantStorageFilesHelper,
    downloadMerchantStorageFileHelper,
    downloadBatchMerchantStorageFilesHelper,
} from '../../../helper/merchant/storage/merchantStorage.helper.js';
import { batchStorageTargetSchema } from '../../../validators/merchant/storage/merchantStorage.validator.js';

export async function getStorageOverview(req, res) {
    try {
        const result = await getMerchantFileManagerOverviewHelper(req.merchantId);
        return result.status ? success(res, result.message, result.data) : notFound(res, result.message);
    } catch (error) {
        console.error('getStorageOverview error:', error);
        return unknownError(res, error.message || error);
    }
}

export async function getKycDriverFolders(req, res) {
    try {
        const result = await getKycDriverFoldersHelper(req.merchantId, req.query);
        return result.status ? success(res, result.message, result.data) : badRequest(res, result.message);
    } catch (error) {
        console.error('getKycDriverFolders error:', error);
        return unknownError(res, error.message || error);
    }
}

export async function getKycDriverFiles(req, res) {
    try {
        const result = await getKycDriverFilesHelper(req.merchantId, req.params.driverId);
        return result.status ? success(res, result.message, result.data) : notFound(res, result.message);
    } catch (error) {
        console.error('getKycDriverFiles error:', error);
        return unknownError(res, error.message || error);
    }
}

export async function getCallRecordingBookingFolders(req, res) {
    try {
        const result = await getCallRecordingBookingFoldersHelper(req.merchantId, req.query);
        return result.status ? success(res, result.message, result.data) : badRequest(res, result.message);
    } catch (error) {
        console.error('getCallRecordingBookingFolders error:', error);
        return unknownError(res, error.message || error);
    }
}

export async function getBookingCallRecordingFiles(req, res) {
    try {
        const result = await getBookingCallRecordingFilesHelper(req.merchantId, req.params.bookingId);
        return result.status ? success(res, result.message, result.data) : notFound(res, result.message);
    } catch (error) {
        console.error('getBookingCallRecordingFiles error:', error);
        return unknownError(res, error.message || error);
    }
}

export async function cleanupStorageFiles(req, res) {
    try {
        const validation = batchStorageTargetSchema.safeParse(req.body || {});
        if (!validation.success) {
            return badRequest(res, validation.error.issues?.[0]?.message || 'Invalid cleanup payload.', validation.error.issues);
        }
        const result = await cleanupMerchantStorageFilesHelper(req.merchantId, validation.data);
        return result.status ? success(res, result.message, result.data) : badRequest(res, result.message, result.data);
    } catch (error) {
        console.error('cleanupStorageFiles error:', error);
        return unknownError(res, error.message || error);
    }
}

export async function deleteSingleStorageFile(req, res) {
    try {
        const fileId = req.params.fileId;
        if (!fileId) {
            return badRequest(res, 'File identifier is required.');
        }
        const result = await cleanupMerchantStorageFilesHelper(req.merchantId, {
            items: [decodeURIComponent(fileId)],
        });
        return result.status ? success(res, result.message, result.data) : notFound(res, result.message, result.data);
    } catch (error) {
        console.error('deleteSingleStorageFile error:', error);
        return unknownError(res, error.message || error);
    }
}

export async function downloadSingleStorageFile(req, res) {
    try {
        if (!req.query?.storageObjectId && !req.query?.filePath && !req.query?.fileUrl) {
            return badRequest(res, 'Provide storageObjectId, filePath, or fileUrl query parameter.');
        }

        const result = await downloadMerchantStorageFileHelper(req.merchantId, req.query);
        if (!result.status) {
            return notFound(res, result.message);
        }

        if (String(req.query?.mode || '').toLowerCase() === 'url') {
            return success(res, result.message, result.data);
        }

        res.setHeader('Content-Type', result.data.mimeType || 'application/octet-stream');
        res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(result.data.fileName || 'file')}"`);
        return res.send(result.data.buffer);
    } catch (error) {
        console.error('downloadSingleStorageFile error:', error);
        return unknownError(res, error.message || error);
    }
}

export async function downloadBatchStorageFiles(req, res) {
    try {
        const validation = batchStorageTargetSchema.safeParse(req.body || {});
        if (!validation.success) {
            return badRequest(res, validation.error.issues?.[0]?.message || 'Invalid download payload.', validation.error.issues);
        }

        const result = await downloadBatchMerchantStorageFilesHelper(req.merchantId, validation.data, req.query);
        if (!result.status) {
            return notFound(res, result.message, result.data);
        }

        const mode = String(req.query?.mode || validation.data.mode || '').toLowerCase();
        if (mode === 'urls') {
            return success(res, result.message, result.data);
        }

        res.setHeader('Content-Type', result.data.mimeType || 'application/octet-stream');
        res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(result.data.fileName || 'download.zip')}"`);
        return res.send(result.data.buffer);
    } catch (error) {
        console.error('downloadBatchStorageFiles error:', error);
        return unknownError(res, error.message || error);
    }
}

