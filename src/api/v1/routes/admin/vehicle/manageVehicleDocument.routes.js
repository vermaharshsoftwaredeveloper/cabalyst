import { Router } from "express";
import { rbacModules } from "../../../constants/rbac.constant.js";
import { requirePermission } from "../../../middlewares/permission.middleware.js";
import {
    approveManageVehicle,
    approveManageVehicleDocument,
    getManageVehicleDocumentById,
    getManageVehicleDocumentLogs,
    getManageVehicleDocumentSummary,
    getManageVehicleDocuments,
    rejectManageVehicle,
    rejectManageVehicleDocument,
    requestManageVehicleDocumentReupload,
} from "../../../controller/admin/vehicle/manageVehicleDocument.controller.js";

const router = Router();

router.get("/documents/list", requirePermission(rbacModules.DOCUMENTS, "read"), getManageVehicleDocuments);
router.get("/documents/summary", requirePermission(rbacModules.DOCUMENTS, "read"), getManageVehicleDocumentSummary);
router.get("/documents/:documentId", requirePermission(rbacModules.DOCUMENTS, "read"), getManageVehicleDocumentById);
router.get("/documents/:documentId/logs", requirePermission(rbacModules.DOCUMENTS, "read"), getManageVehicleDocumentLogs);
router.patch("/documents/:documentId/approve", requirePermission(rbacModules.DOCUMENTS, "approve"), approveManageVehicleDocument);
router.patch("/documents/:documentId/reject", requirePermission(rbacModules.DOCUMENTS, "reject"), rejectManageVehicleDocument);
router.patch("/documents/:documentId/request-reupload", requirePermission(rbacModules.DOCUMENTS, "update"), requestManageVehicleDocumentReupload);
router.patch("/approve", requirePermission(rbacModules.VEHICLES, "approve"), approveManageVehicle);
router.patch("/reject", requirePermission(rbacModules.VEHICLES, "reject"), rejectManageVehicle);

export default router;
