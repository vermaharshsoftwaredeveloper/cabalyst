import { Router } from "express";
import { rbacModules } from "../../../constants/rbac.constant.js";
import { requirePermission } from "../../../middlewares/permission.middleware.js";

import * as adminDocumentController from "../../../controller/admin/document/document.controller.js";

const router = Router();

router.post("/add", requirePermission(rbacModules.DOCUMENTS, "create"), adminDocumentController.saveDocumentConfig);
router.post("/update", requirePermission(rbacModules.DOCUMENTS, "update"), adminDocumentController.updateDocument);
router.patch("/status/:id", requirePermission(rbacModules.DOCUMENTS, "update"), adminDocumentController.updateDocumentStatus);
router.get("/get/:id", requirePermission(rbacModules.DOCUMENTS, "read"), adminDocumentController.getDocument);
router.get("/all", requirePermission(rbacModules.DOCUMENTS, "read"), adminDocumentController.getAllDocuments);
router.get("/type-options", requirePermission(rbacModules.DOCUMENTS, "read"), adminDocumentController.getDocumentTypes);
router.delete("/delete/:id", requirePermission(rbacModules.DOCUMENTS, "delete"), adminDocumentController.deleteDocument);

export default router;
