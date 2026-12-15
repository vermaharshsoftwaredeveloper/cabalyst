import express from "express";
import authMiddleware from "../../../middlewares/auth.middleware.js";
import { resolveMerchantContext, requireMerchantAppAccess } from "../../../middlewares/merchant.middleware.js";
import { requireActiveAccount, requireAnyRole } from "../../../middlewares/permission.middleware.js";

import {
    getDriverActiveBooking,
    getDriverBookingById,
    getDriverCancellationReasons,
    getDriverBookingHistory,
    getDriverScheduledBooking,
    getDriverRides,
    getDriverRideById,
    updateDriverRideStatus,
    startDriverRide,
    completeDriverRide,
    getDriverBookingChat,
} from "../../../controller/driver/booking/driverBooking.controller.js";

import {
    markDriverBookingArrived,
    startDriverBooking,
    startDriverReturnTrip,
    completeDriverBooking,
    collectDriverCashPayment,
    cancelDriverBooking,
    markDriverBookingNoShow,
    switchDriverParcelPayAtDrop,
    markDriverBookingStopArrived,
    completeDriverBookingStop,
    rateDriverBookingPassenger,
    skipDriverBookingPassengerReview,
} from "../../../controller/driver/booking/bookingLifecycle.controller.js";


const router = express.Router();

router.use(
    authMiddleware,
    requireActiveAccount(),
    requireAnyRole(['DRIVER']),
    resolveMerchantContext({ requireContext: false }),
);

// Upcoming and Ongoing rides for driver (excludes past history)
router.get("/rides", getDriverRides);
router.get("/rides/:bookingId", getDriverRideById);

// Driver ride status transitions (Start & Complete) by booking ID
router.patch("/rides/:bookingId/status", updateDriverRideStatus);
router.post("/rides/:bookingId/status", updateDriverRideStatus);
router.post("/rides/:bookingId/start", startDriverRide);
router.post("/rides/:bookingId/complete", completeDriverRide);

router.get("/active", getDriverActiveBooking);
router.get("/history", getDriverBookingHistory);
router.get("/scheduled", getDriverScheduledBooking);
router.get("/cancellation-reasons", getDriverCancellationReasons);
router.get("/:bookingId", getDriverRideById);
router.get("/:bookingId/chat", getDriverBookingChat);

// Booking lifecycle routes
// `start` is intentionally kept as a backward-compatible alias of `verify-otp`.

router.post("/:bookingId/arrived", markDriverBookingArrived);
router.post("/:bookingId/verify-otp", startDriverBooking);
router.post("/:bookingId/start", startDriverBooking);
router.post("/:bookingId/start-return", startDriverReturnTrip);
router.post("/:bookingId/no-show", markDriverBookingNoShow);
// Driver reach intermediate stop (completes stop and advances to next leg)
router.post(["/:bookingId/stops/:stopOrder/reach", "/:bookingId/stops/:stopOrder/arrived", "/:bookingId/stops/:stopOrder/complete"], markDriverBookingStopArrived);
router.post(["/:bookingId/stops/reach", "/:bookingId/stops/arrived", "/:bookingId/stops/complete"], markDriverBookingStopArrived);
router.post("/:bookingId/complete", completeDriverBooking);
router.post("/:bookingId/cash-collect", collectDriverCashPayment);
router.post(["/:bookingId/review", "/:bookingId/rating"], rateDriverBookingPassenger);
router.post(["/:bookingId/review/skip", "/:bookingId/rating/skip"], skipDriverBookingPassengerReview);
router.patch("/:bookingId/switch-pay-at-drop", switchDriverParcelPayAtDrop);
router.patch("/:bookingId/pay-at-drop", switchDriverParcelPayAtDrop);
router.post("/:bookingId/cancel", cancelDriverBooking);

export default router;
