import express from "express";
import {
    getDriverVehicleDocumentById,
    getDriverVehicleDocumentConfigs,
    getDriverVehicleDocumentLogs,
    getDriverVehicleDocumentSummary,
    getDriverVehicleDocuments,
    resubmitDriverVehicleDocument,
    upsertDriverVehicleDocument,
} from "../../../controller/driver/vehicle/driverVehicleDocument.controller.js";

const router = express.Router();

router.get("/configs", getDriverVehicleDocumentConfigs);
router.get("/", getDriverVehicleDocuments);
router.get("/summary", getDriverVehicleDocumentSummary);
router.get("/:documentId", getDriverVehicleDocumentById);
router.post("/upsert", upsertDriverVehicleDocument);
router.get("/:documentId/logs", getDriverVehicleDocumentLogs);
router.post("/:documentId/resubmit", resubmitDriverVehicleDocument);

export default router;
