

import express from "express";
import authMiddleware from "../../../middlewares/auth.middleware.js";
import { requireActiveAccount, requireAnyRole, requirePermission } from "../../../middlewares/permission.middleware.js";
import { rbacModules } from "../../../constants/rbac.constant.js";
import {
    createVehicleCategory,
    getAllVehicleCategories,
    getVehicleCategoryDetails,
    updateVehicleCategory,
    deleteVehicleCategory,
    changeVehicleCategoryStatus,
    getVehicleCategoryDropdown,
    getVehicleCategoriesByVehicleType
} from "../../../controller/admin/vehicle/vehicleCategory.controller.js";
import {
    getAllCategorySuggestions,
    getCategorySuggestionDetails,
    approveCategorySuggestion,
    rejectCategorySuggestion,
    updateCategorySuggestion,
} from "../../../controller/admin/vehicle/vehicleCategorySuggestion.controller.js";

const router = express.Router();
const adminOnly = [authMiddleware, requireActiveAccount(), requireAnyRole(['ADMIN', 'SUPER_ADMIN', 'STAFF'])];

// Public / Driver / Passenger read routes (accessible during onboarding without active account restriction)
router.get(["/", "/get-all"], authMiddleware, getAllVehicleCategories);
router.get("/dropdown", authMiddleware, getVehicleCategoryDropdown);
router.get("/details", authMiddleware, getVehicleCategoryDetails);
router.get("/by-vehicle-type", authMiddleware, getVehicleCategoriesByVehicleType);

// Admin-only mutation routes
router.post("/create", ...adminOnly, requirePermission(rbacModules.VEHICLES, "create"), createVehicleCategory);
router.put("/update", ...adminOnly, requirePermission(rbacModules.VEHICLES, "update"), updateVehicleCategory);
router.patch("/change-status", ...adminOnly, requirePermission(rbacModules.VEHICLES, "update"), changeVehicleCategoryStatus);
router.delete("/delete", ...adminOnly, requirePermission(rbacModules.VEHICLES, "delete"), deleteVehicleCategory);

// Category Suggestion Routes (Admin only)
router.get("/suggestions", ...adminOnly, requirePermission(rbacModules.VEHICLES, "read"), getAllCategorySuggestions);
router.get("/suggestions/:id", ...adminOnly, requirePermission(rbacModules.VEHICLES, "read"), getCategorySuggestionDetails);
router.put("/suggestions/update/:id", ...adminOnly, requirePermission(rbacModules.VEHICLES, "update"), updateCategorySuggestion);
router.post("/suggestions/:id/approve", ...adminOnly, requirePermission(rbacModules.VEHICLES, "update"), approveCategorySuggestion);
router.post("/suggestions/:id/reject", ...adminOnly, requirePermission(rbacModules.VEHICLES, "update"), rejectCategorySuggestion);

export default router;
