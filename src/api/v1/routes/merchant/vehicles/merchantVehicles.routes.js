import express from "express";
import authMiddleware from "../../../middlewares/auth.middleware.js";
import { requireActiveAccount } from "../../../middlewares/permission.middleware.js";
import {
    resolveMerchantContext,
    requireMerchantAdmin,
    requireMerchantWebAccess,
} from "../../../middlewares/merchant.middleware.js";
import {
    changeMerchantVehicleDriver,
    assignMerchantVehicleDriver,
    createMerchantVehicle,
    exportMerchantVehicles,
    getAllMerchantVehicles,
    getMerchantVehicleCategories,
    getMerchantVehicleDetails,
    getMerchantVehicleCategoryRules,
    getMerchantVehicleCreateConfig,
    unassignMerchantVehicleDriver,
    updateMerchantVehicle,
    createCategorySuggestion,
    getCategorySuggestions,
    getCategorySuggestionDetails,
    updateMerchantVehicleCategory,
    toggleMerchantVehicleStatus,
    toggleMerchantVehicleCategoryActive,
} from "../../../controller/merchant/vehicles/merchantVehicles.controller.js";

const router = express.Router();

router.use(
    authMiddleware,
    requireActiveAccount(),
    requireMerchantAdmin(["MERCHANT_OWNER", "MERCHANT_ADMIN", "MERCHANT_STAFF"]),
    resolveMerchantContext({ requireContext: true }),
    requireMerchantWebAccess(),
);

router.get("/get-all", getAllMerchantVehicles);
router.get("/categories", getMerchantVehicleCategories);
router.patch("/categories/update/:id", updateMerchantVehicleCategory);
router.patch("/categories/toggle/:id", toggleMerchantVehicleCategoryActive);
router.get("/categories/:id/rules", getMerchantVehicleCategoryRules);
router.get("/create-config", getMerchantVehicleCreateConfig);
router.post("/create", createMerchantVehicle);
router.get("/details/:id", getMerchantVehicleDetails);
router.patch("/update/:id", updateMerchantVehicle);
router.patch("/status/:id", toggleMerchantVehicleStatus);
router.patch("/assign-driver/:id", assignMerchantVehicleDriver);
router.patch("/unassign-driver/:id", unassignMerchantVehicleDriver);
router.patch("/change-driver/:id", changeMerchantVehicleDriver);
router.get("/export", exportMerchantVehicles);

// Category Suggestion Routes
router.post("/category-suggestions", createCategorySuggestion);
router.get("/category-suggestions", getCategorySuggestions);
router.get("/category-suggestions/:id", getCategorySuggestionDetails);

export default router;
