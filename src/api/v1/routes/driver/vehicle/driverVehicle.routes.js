


import express from "express";

import {
    createDriverVehicle,
    getDriverVehicleById,
    getAllDriverVehicles,
    updateDriverVehicle,
    deleteDriverVehicle,
    setDefaultDriverVehicle,
    setActiveDriverVehicle,
    getMyApprovedDriverVehicles,
    getMyPendingDriverVehicles,
    getMyActiveDriverVehicle,
} from "../../../controller/driver/vehicle/driverVehicle.controller.js";

const router = express.Router();

router.post("/create", createDriverVehicle);
router.get("/", getAllDriverVehicles);
router.get("/approved", getMyApprovedDriverVehicles);
router.get("/pending", getMyPendingDriverVehicles);
router.get("/active", getMyActiveDriverVehicle);
router.get("/:id", getDriverVehicleById);
router.put("/:id", updateDriverVehicle);
router.delete("/:id/delete", deleteDriverVehicle);
router.patch("/:id/default", setDefaultDriverVehicle);
router.patch("/:id/active", setActiveDriverVehicle);

export default router;