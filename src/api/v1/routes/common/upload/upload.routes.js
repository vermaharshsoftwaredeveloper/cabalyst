import { Router } from 'express';
import multer from 'multer';
import authMiddleware from '../../../middlewares/auth.middleware.js';
import responseHelper from '../../../helper/response.helper.js';
import { upload, uploadController, MAX_UPLOAD_FILE_SIZE_MB } from '../../../controller/common/upload/upload.controller.js';

const router = Router();

// Safe Multer upload handler that catches errors and returns structured JSON responses
const handleMulterUpload = (req, res, next) => {
    upload.any()(req, res, (err) => {
        if (err) {
            if (err instanceof multer.MulterError) {
                if (err.code === 'LIMIT_FILE_SIZE') {
                    return responseHelper.sendResponse(
                        res,
                        413,
                        false,
                        `File size exceeds the allowed limit of ${MAX_UPLOAD_FILE_SIZE_MB} MB. Please upload a smaller file.`,
                        'Content Too Large',
                        null,
                    );
                }
                if (err.code === 'LIMIT_FILE_COUNT') {
                    return responseHelper.badRequest(res, 'Only one file can be uploaded at a time.');
                }
                if (err.code === 'LIMIT_UNEXPECTED_FILE') {
                    return responseHelper.badRequest(res, `Unexpected form-data field: ${err.field}`);
                }
                return responseHelper.badRequest(res, `File upload error: ${err.message}`);
            }

            if (err.type === 'entity.too.large' || err.status === 413 || err.statusCode === 413) {
                return responseHelper.sendResponse(
                    res,
                    413,
                    false,
                    `Request payload too large. Maximum allowed size is ${MAX_UPLOAD_FILE_SIZE_MB} MB.`,
                    'Content Too Large',
                    null,
                );
            }

            return responseHelper.badRequest(res, err.message || 'File upload failed');
        }
        next();
    });
};

router.post('/', authMiddleware, handleMulterUpload, uploadController);

export default router;
