

import express from "express";
import authMiddleware from "../../../middlewares/auth.middleware.js";
import { resolveMerchantContext, requireMerchantAppAccess } from "../../../middlewares/merchant.middleware.js";
import { requireActiveAccount, requireAnyRole } from "../../../middlewares/permission.middleware.js";

import {
    getAllDriverBookingRequests,
    getDriverBookingRequestById,
    acceptDriverBookingRequest,
    rejectDriverBookingRequest,
} from "../../../controller/driver/booking/bookingRequest.controller.js";

const router = express.Router();

router.use(
    authMiddleware,
    requireActiveAccount(),
    requireAnyRole(['DRIVER']),
    resolveMerchantContext({ requireContext: true }),
    requireMerchantAppAccess(),
);

router.get("/", getAllDriverBookingRequests);
router.get("/:id", getDriverBookingRequestById);
router.post("/:id/accept", acceptDriverBookingRequest);
router.post("/:id/reject", rejectDriverBookingRequest);

export default router;
