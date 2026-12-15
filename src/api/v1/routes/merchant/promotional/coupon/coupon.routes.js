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
    createCoupon,
    listCoupons,
    getCouponHistoryList,
    getCouponDetails,
    updateCoupon,
    deleteCoupon,
    getMyCoupons,
} from "../../../../controller/merchant/promotional/coupon/coupon.controller.js";

const router = express.Router();

// Merchant permissions guards block
router.use(
    authMiddleware,
    requireActiveAccount(),
    requireMerchantAdmin(['MERCHANT_OWNER', 'MERCHANT_ADMIN', 'MERCHANT_STAFF']),
    resolveMerchantContext({ requireContext: true }),
    requireMerchantWebAccess(),
);

router.post("/create", requireMerchantOperation("PROMOTIONAL", "create"), createCoupon);
router.get("/list", requireMerchantOperation("PROMOTIONAL", "read"), listCoupons);
router.get("/history-list", requireMerchantOperation("PROMOTIONAL", "read"), getCouponHistoryList);
router.get("/details/:id", requireMerchantOperation("PROMOTIONAL", "read"), getCouponDetails);
router.patch("/update/:id", requireMerchantOperation("PROMOTIONAL", "update"), updateCoupon);
router.delete("/delete/:id", requireMerchantOperation("PROMOTIONAL", "delete"), deleteCoupon);
router.get("/my-coupons/:passengerId", requireMerchantOperation("PROMOTIONAL", "read"), getMyCoupons);

export default router;
