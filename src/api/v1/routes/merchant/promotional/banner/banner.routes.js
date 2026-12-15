import express from "express";
import authMiddleware from "../../../../middlewares/auth.middleware.js";
import { requireActiveAccount } from "../../../../middlewares/permission.middleware.js";
import {
    resolveMerchantContext,
    requireMerchantAdmin,
    requireMerchantOperation,
    requireMerchantWebAccess,
} from "../../../../middlewares/merchant.middleware.js";
import {
    changeBannerStatus,
    createBanner,
    deleteBanner,
    getAllBanners,
    getBannerDetails,
    updateBanner
} from "../../../../controller/merchant/promotional/banner/banner.controller.js";

const router = express.Router();

router.use(
    authMiddleware,
    requireActiveAccount(),
    requireMerchantAdmin(['MERCHANT_OWNER', 'MERCHANT_ADMIN', 'MERCHANT_STAFF']),
    resolveMerchantContext({ requireContext: true }),
    requireMerchantWebAccess(),
);

router.post("/create", requireMerchantOperation('PROMOTIONAL', 'create'), createBanner);
router.put("/update", requireMerchantOperation('PROMOTIONAL', 'update'), updateBanner);
router.get("/details", requireMerchantOperation('PROMOTIONAL', 'read'), getBannerDetails);
router.get("/get-all", requireMerchantOperation('PROMOTIONAL', 'read'), getAllBanners);
router.patch("/change-status", requireMerchantOperation('PROMOTIONAL', 'update'), changeBannerStatus);
router.delete("/delete", requireMerchantOperation('PROMOTIONAL', 'delete'), deleteBanner);

export default router;
