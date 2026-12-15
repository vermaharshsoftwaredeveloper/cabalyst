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
    getRevenueReport,
    getTripsReport,
    getPromocodesReport,
    getReferralsReport,
    getDriversReport,
    getCancelledReport,
    exportReport,
} from '../../../controller/merchant/reports/merchantReports.controller.js';

const router = express.Router();

const merchantAccess = [
    authMiddleware,
    requireActiveAccount(),
    requireMerchantAdmin(['MERCHANT_OWNER', 'MERCHANT_ADMIN', 'MERCHANT_STAFF']),
    resolveMerchantContext({ requireContext: true }),
    requireMerchantWebAccess(),
];

// ─── Reports tabs & query parameters ─────────────────────────────────────────
//
// GET /revenue
//   ?startDate  ?endDate
//
// GET /trips
//   ?startDate  ?endDate
//   ?search     → booking type label (local | outstation | airport | rental | parcel)
//
// GET /promocodes
//   ?startDate  ?endDate
//   ?status     → ACTIVE | INACTIVE | ALL
//   ?search     → code name, title, discountType (PERCENTAGE | FIXED)
//
// GET /referrals
//   ?startDate    ?endDate
//   ?rewardStatus → PENDING | CREDITED | CANCELLED | EXPIRED | ALL
//   ?referralType → RIDER | DRIVER | ALL
//   ?search       → referralCodeUsed, referralType, rewardStatus
//
// GET /drivers
//   ?startDate  ?endDate
//   ?status     → ONLINE | OFFLINE | BLOCKED | ALL
//   ?search     → firstName, lastName, driverId, vehicle registrationNumber
//
// GET /cancelled
//   ?startDate   ?endDate
//   ?cancelledBy → PASSENGER | DRIVER | ALL
//   ?bookingType → NORMAL | OUTSTATION | AIRPORT | RENTAL | PARCEL | ALL
//   ?page        ?limit
//   ?search      → bookingId, displayId, cancellationReason, pickupAddress,
//                  driver name, passenger name, cancelledBy, bookingType label
//
// GET /export?tab=revenue|trips|promocodes|referrals|drivers|cancelled
//   + all filters of the chosen tab

router.get('/revenue',    ...merchantAccess, requireMerchantOperation('REPORTS', 'read'), getRevenueReport);
router.get('/trips',      ...merchantAccess, requireMerchantOperation('REPORTS', 'read'), getTripsReport);
router.get('/promocodes', ...merchantAccess, requireMerchantOperation('REPORTS', 'read'), getPromocodesReport);
router.get('/referrals',  ...merchantAccess, requireMerchantOperation('REPORTS', 'read'), getReferralsReport);
router.get('/drivers',    ...merchantAccess, requireMerchantOperation('REPORTS', 'read'), getDriversReport);
router.get('/cancelled',  ...merchantAccess, requireMerchantOperation('REPORTS', 'read'), getCancelledReport);
router.get('/export',     ...merchantAccess, requireMerchantOperation('REPORTS', 'read'), exportReport);

export default router;
