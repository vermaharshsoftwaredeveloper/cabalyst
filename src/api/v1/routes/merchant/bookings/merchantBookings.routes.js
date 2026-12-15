import express from 'express';
import authMiddleware from '../../../middlewares/auth.middleware.js';
import { requireActiveAccount } from '../../../middlewares/permission.middleware.js';
import responseHelper from '../../../helper/response.helper.js';
import {
    resolveMerchantContext,
    requireMerchantAdmin,
    requireMerchantWebAccess,
} from '../../../middlewares/merchant.middleware.js';
import {
    assignBookingDriver,
    cancelBooking,
    createManualBooking,
    exportBookings,
    getAllBookings,
    getBookingDetails,
    getScheduledBookings,
    updateBooking,
    updateBookingStatus,
    getMerchantAllowedServices,
    getAvailableDriversDropdown,
} from '../../../controller/merchant/bookings/bookings.controller.js';

const router = express.Router();

const featureSet = [
    'LOCAL_RIDE',
    'RENTAL',
    'OUTSTATION',
    'AIRPORT',
    'PARCEL',
    'SCHEDULED_BOOKING',
];

const requireAnyMerchantFeature = (features = []) => (req, res, next) => {
    if (!req.user) {
        return responseHelper.unauthorized(res, 'Unauthorized');
    }

    if (!req.merchantId) {
        return responseHelper.unauthorized(res, 'Invalid merchant token.');
    }

    if (features.some((feature) => req.merchantFeatures?.[feature]?.enabled)) {
        return next();
    }

    return responseHelper.forbidden(res, 'This feature is not enabled for your merchant.');
};

router.use(
    authMiddleware,
    requireActiveAccount(),
    requireMerchantAdmin(['MERCHANT_OWNER', 'MERCHANT_ADMIN', 'MERCHANT_STAFF']),
    resolveMerchantContext({ requireContext: true }),
    requireMerchantWebAccess(),
    requireAnyMerchantFeature(featureSet),
);

router.get('/get-all', getAllBookings);
router.get('/scheduled/get-all', getScheduledBookings);
router.get('/details', getBookingDetails);
router.post('/manual-booking', createManualBooking);
router.patch('/assign-driver', assignBookingDriver);
router.patch('/update-status', updateBookingStatus);
router.patch('/update', updateBooking);
router.patch('/cancel', cancelBooking);
router.get('/export', exportBookings);
router.get('/allowed-services', getMerchantAllowedServices);
router.get('/available-drivers-dropdown', getAvailableDriversDropdown);

export default router;
