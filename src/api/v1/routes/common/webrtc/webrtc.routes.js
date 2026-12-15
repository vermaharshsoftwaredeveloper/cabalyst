import { Router } from 'express';
import multer from 'multer';
import firebaseAuthMiddleware from '../../../middlewares/firebaseAuth.middleware.js';
import {
    resolveMerchantContext,
    requireMerchantAppAccess,
} from '../../../middlewares/merchant.middleware.js';
import responseHelper from '../../../helper/response.helper.js';
import {
    getIceServers,
    uploadCallRecording,
    getBookingCalls,
} from '../../../controller/common/webrtc/webrtc.controller.js';

const router = Router();

// Multer memory storage configuration for audio recording files (max 50 MB)
const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
        fileSize: 50 * 1024 * 1024, // 50MB
    },
    fileFilter: (req, file, cb) => {
        if (
            file.mimetype.startsWith('audio/') ||
            file.mimetype === 'application/octet-stream' ||
            file.mimetype === 'video/webm' ||
            /\.(m4a|aac|mp4|webm|wav|mp3|ogg)$/i.test(file.originalname)
        ) {
            cb(null, true);
        } else {
            cb(new Error('Invalid file type. Only audio files (.m4a, .aac, .webm, .wav, .mp3) are allowed.'));
        }
    },
});

const handleRecordingUpload = (req, res, next) => {
    upload.single('recording')(req, res, (err) => {
        if (err) {
            if (err instanceof multer.MulterError) {
                if (err.code === 'LIMIT_FILE_SIZE') {
                    return responseHelper.sendResponse(
                        res,
                        413,
                        false,
                        'Recording file size exceeds the allowed limit of 50 MB.',
                        'Content Too Large',
                        null,
                    );
                }
                return responseHelper.badRequest(res, `Upload error: ${err.message}`);
            }
            return responseHelper.badRequest(res, err.message || 'File upload failed');
        }
        next();
    });
};

router.use(
    firebaseAuthMiddleware,
    resolveMerchantContext({ requireContext: true }),
    requireMerchantAppAccess(),
);

router.get('/ice-servers', getIceServers);
router.post('/calls/:callSessionId/recording', handleRecordingUpload, uploadCallRecording);
router.get('/calls/:bookingId', getBookingCalls);
router.get('/calls/booking/:bookingId', getBookingCalls);

export default router;

