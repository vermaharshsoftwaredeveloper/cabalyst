

import express from "express";
import authMiddleware from "../../../middlewares/auth.middleware.js";
import { requireActiveAccount, requireAnyRole } from "../../../middlewares/permission.middleware.js";
import {
    getDriverStatus,
    toggleDriverStatus,
    getDriverStatusActivity,
} from "../../../controller/driver/driverProfile/driverStatus.controller.js";

const router = express.Router();

router.use(authMiddleware, requireActiveAccount(), requireAnyRole(['DRIVER']));

router.get("/", getDriverStatus);
router.get("/activity", getDriverStatusActivity);
router.patch("/toggle", toggleDriverStatus);

export default router;
