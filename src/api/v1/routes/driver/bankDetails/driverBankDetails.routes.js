import express from "express";

import {
    deleteDriverBankDetails,
    getDriverBankDetails,
    upsertDriverBankDetails,
} from "../../../controller/driver/bankDetails/driverBankDetails.controller.js";

const router = express.Router();

router.get("/", getDriverBankDetails);
router.put("/", upsertDriverBankDetails);
router.delete("/", deleteDriverBankDetails);

export default router;
