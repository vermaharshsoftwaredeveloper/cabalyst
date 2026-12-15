import express from "express";
import { rbacModules } from "../../../constants/rbac.constant.js";
import { requirePermission } from "../../../middlewares/permission.middleware.js";
import {
    changeMarketCountryStatus,
    createMarketCountry,
    deleteMarketCountry,
    getAllMarketCountries,
    getAvailableMarketCountries,
    getMarketCountryDetails,
    updateMarketCountry
} from "../../../controller/admin/marketCountry/marketCountry.controller.js";

const router = express.Router();

router.post("/create", requirePermission(rbacModules.SETTINGS, "create"), createMarketCountry);
router.put("/update", requirePermission(rbacModules.SETTINGS, "update"), updateMarketCountry);
router.get("/details", requirePermission(rbacModules.SETTINGS, "read"), getMarketCountryDetails);
router.get("/get-all", requirePermission(rbacModules.SETTINGS, "read"), getAllMarketCountries);
router.patch("/change-status", requirePermission(rbacModules.SETTINGS, "update"), changeMarketCountryStatus);
router.delete("/delete", requirePermission(rbacModules.SETTINGS, "delete"), deleteMarketCountry);

router.get("/available-countries", requirePermission(rbacModules.SETTINGS, "read"), getAvailableMarketCountries);

export default router;
