import multer from 'multer';
import path from 'path';
import { uploadFileToFirebase } from '../../../utils/uploadFile.js';
import responseHelper from '../../../helper/response.helper.js';
import {
  checkMerchantStorageEligibility,
  consumeMerchantStorage,
} from '../../../services/tokenTracking.service.js';

// Configure multer instance with memory storage and size limits
export const MAX_UPLOAD_FILE_SIZE_BYTES = parseInt(process.env.MAX_UPLOAD_FILE_SIZE_BYTES || process.env.MAX_FILE_SIZE_BYTES || 15 * 1024 * 1024, 10); // 15MB default
export const MAX_UPLOAD_FILE_SIZE_MB = Math.round(MAX_UPLOAD_FILE_SIZE_BYTES / (1024 * 1024));

export const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_UPLOAD_FILE_SIZE_BYTES,
  },
});

// Controller logic for handling file uploads
export const uploadController = async (req, res) => {
  try {
    const { files, user } = req;

    if (!files || files.length === 0) {
      return responseHelper.badRequest(res, "No file was uploaded.");
    }

    if (files.length > 1) {
      return responseHelper.badRequest(res, "Only one file can be uploaded at a time.");
    }

    const file = files[0];
    const fileKey = file.fieldname;

    if (!fileKey) {
      return responseHelper.badRequest(res, "File key (form-data key) is missing.");
    }

    // Determine user identifier and role fallback safely
    const userId = user?.uid || user?.id || 'anonymous';
    const userRole = user?.userRole || user?.role || 'user';
    const userFolder = String(userId);

    // Construct descriptive and unique file name
    const headerMerchantId = req.headers?.['x-merchant-id'] ? String(req.headers['x-merchant-id']).trim() : null;
    const rawMerchantId = req.tenantMerchantId || req.merchantId || user?.merchantId || headerMerchantId || null;
    const resolvedMerchantId = rawMerchantId && rawMerchantId !== 'general' ? rawMerchantId : null;
    const fileSizeBytes = file.size || file.buffer?.length || 0;

    if (resolvedMerchantId) {
      const storageEligibility = await checkMerchantStorageEligibility(resolvedMerchantId, fileSizeBytes);
      if (!storageEligibility.allowed) {
        return responseHelper.sendResponse(
          res,
          403,
          false,
          storageEligibility.reason,
          'STORAGE_QUOTA_EXCEEDED',
          storageEligibility.summary,
        );
      }
    }

    const merchantFolder = resolvedMerchantId || 'general';
    const fileName = `${userRole}-${fileKey}-${Date.now()}-${file.originalname}`;
    const filePath = `merchants/${merchantFolder}/${userFolder}/${fileName}`;

    // Upload to Firebase storage
    const url = await uploadFileToFirebase(file.buffer, filePath, file.mimetype);

    if (resolvedMerchantId) {
      const mimeLower = String(file.mimetype || '').toLowerCase();
      const mediaType = mimeLower.startsWith('image/')
        ? 'IMAGE'
        : mimeLower.startsWith('audio/')
          ? 'CALL_RECORDING'
          : (mimeLower.includes('pdf') || mimeLower.includes('document'))
            ? 'DOCUMENT'
            : 'OTHER';

      await consumeMerchantStorage(resolvedMerchantId, {
        filePath,
        fileUrl: url,
        sizeBytes: fileSizeBytes,
        mediaType,
        mimeType: file.mimetype,
        uploadedById: userId !== 'anonymous' ? userId : null,
        reason: `File upload (${fileKey})`,
      });
    }

    return responseHelper.success(res, "File uploaded successfully", {
      url,
      fieldName: fileKey,
      filePath,
      sizeBytes: fileSizeBytes,
    });
  } catch (error) {
    console.error("Upload controller failed:", error);
    return responseHelper.unknownError(res, error.message);
  }
};
