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
    changePromoCodeStatus,
    createPromoCode,
    deletePromoCode,
    getAllPromoCodes,
    getPromoCodeDetails,
    updatePromoCode
} from "../../../../controller/merchant/promotional/promocode/promocode.controller.js";

const router = express.Router();

router.use(
    authMiddleware,
    requireActiveAccount(),
    requireMerchantAdmin(['MERCHANT_OWNER', 'MERCHANT_ADMIN', 'MERCHANT_STAFF']),
    resolveMerchantContext({ requireContext: true }),
    requireMerchantWebAccess(),
);

router.post("/create", requireMerchantOperation('PROMOTIONAL', 'create'), createPromoCode);
router.put("/update", requireMerchantOperation('PROMOTIONAL', 'update'), updatePromoCode);
router.get("/details", requireMerchantOperation('PROMOTIONAL', 'read'), getPromoCodeDetails);
router.get("/get-all", requireMerchantOperation('PROMOTIONAL', 'read'), getAllPromoCodes);
router.patch("/change-status", requireMerchantOperation('PROMOTIONAL', 'update'), changePromoCodeStatus);
router.delete("/delete", requireMerchantOperation('PROMOTIONAL', 'delete'), deletePromoCode);

export default router;
