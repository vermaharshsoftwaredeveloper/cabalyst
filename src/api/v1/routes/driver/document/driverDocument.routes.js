import express from "express";
import {
    getDriverDocumentById,
    getDriverDocumentConfigs,
    getDriverDocumentLogs,
    getDriverDocuments,
    getDriverDocumentSummary,
    getDriverRejectedDocuments,
    resubmitDriverDocument,
    upsertDriverDocument,
} from "../../../controller/driver/document/driverDocument.controller.js";

const router = express.Router();

router.get("/configs", getDriverDocumentConfigs);
router.get("/", getDriverDocuments);
router.get("/summary", getDriverDocumentSummary);
router.get("/rejected", getDriverRejectedDocuments);
router.get("/:documentId", getDriverDocumentById);
router.post("/upsert", upsertDriverDocument);
router.get("/:documentId/logs", getDriverDocumentLogs);
router.post("/:documentId/resubmit", resubmitDriverDocument);

export default router;
