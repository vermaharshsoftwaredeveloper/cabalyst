import express from "express";

import {
    getDriverSafetyContacts,
    createDriverSafetyContact,
    updateDriverSafetyContact,
    deleteDriverSafetyContact,
    setDriverSafetyPrimaryContact,
    createDriverSafetyAlert,
    getDriverSafetyAlerts,
    getDriverSafetyAlertById,
    getDriverSafetyAlertHistory,
} from "../../../controller/driver/safety/driverSafety.controller.js";

const router = express.Router();

router.get("/contacts", getDriverSafetyContacts);
router.post("/contacts", createDriverSafetyContact);
router.put("/contacts/:contactId", updateDriverSafetyContact);
router.delete("/contacts/:contactId", deleteDriverSafetyContact);
router.patch("/contacts/:contactId/primary", setDriverSafetyPrimaryContact);

router.post("/sos", createDriverSafetyAlert);
router.get("/alerts", getDriverSafetyAlerts);
router.get("/alerts/history", getDriverSafetyAlertHistory);
router.get("/alerts/:alertId", getDriverSafetyAlertById);

export default router;
