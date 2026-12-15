import express from "express";

import {
    clearDriverEndOfDayDestination,
    getDriverSettings,
    resetDriverSettings,
    upsertDriverSettings,
} from "../../../controller/driver/settings/driverSettings.controller.js";

const router = express.Router();

router.get("/", getDriverSettings);
router.put("/", upsertDriverSettings);
router.post("/reset", resetDriverSettings);
router.delete("/end-of-day-destination", clearDriverEndOfDayDestination);

export default router;
