import express from "express";
import {
    getDriverMilestonesOverview,
    getDriverMilestoneHistory,
    getDriverMilestoneDetails,
    claimDriverMilestone,
} from "../../../controller/driver/milestone/driverMilestone.controller.js";

const router = express.Router();

// Driver Milestone Overview / List
router.get("/", getDriverMilestonesOverview);
router.get("/overview", getDriverMilestonesOverview);
router.get("/summary", getDriverMilestonesOverview);
router.get("/list", getDriverMilestonesOverview);

// Driver Milestone Achievement History
router.get("/history", getDriverMilestoneHistory);
router.get("/achievements", getDriverMilestoneHistory);

// Driver Milestone Details
router.get("/details/:id", getDriverMilestoneDetails);
router.get("/:id", getDriverMilestoneDetails);

// Claim / Verify Driver Milestone
router.post("/claim/:id", claimDriverMilestone);

export default router;
