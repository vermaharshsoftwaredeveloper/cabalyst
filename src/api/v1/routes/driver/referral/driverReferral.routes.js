import express from "express";

import {
    getDriverReferralSummary,
    getDriverReferralHistory,
} from "../../../controller/driver/referral/driverReferral.controller.js";

const router = express.Router();

router.get("/", getDriverReferralSummary);
router.get("/summary", getDriverReferralSummary);
router.get("/history", getDriverReferralHistory);
router.get("/usage-history", getDriverReferralHistory);

export default router;
