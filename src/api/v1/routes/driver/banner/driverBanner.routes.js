import express from "express";
import {
    getDriverBanners,
    getDriverBannerDetails,
} from "../../../controller/driver/banner/driverBanner.controller.js";

const router = express.Router();

// List / Overview of Active Driver Banners
router.get("/", getDriverBanners);
router.get("/list", getDriverBanners);
router.get("/overview", getDriverBanners);

// Driver Banner Details by ID
router.get("/details", getDriverBannerDetails);
router.get("/details/:id", getDriverBannerDetails);
router.get("/:id", getDriverBannerDetails);

export default router;
