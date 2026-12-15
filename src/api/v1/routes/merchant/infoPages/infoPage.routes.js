import { Router } from "express";
import authMiddleware from "../../../middlewares/auth.middleware.js";
import { requireActiveAccount } from "../../../middlewares/permission.middleware.js";
import {
    requireMerchantAdmin,
    requireMerchantWebAccess,
    resolveMerchantContext,
} from "../../../middlewares/merchant.middleware.js";
import * as merchantInfoPageController from "../../../controller/merchant/infoPages/infoPages.controller.js";

const router = Router();
const merchantInfoPageGate = [
    authMiddleware,
    requireActiveAccount(),
    resolveMerchantContext({ requireContext: true }),
    requireMerchantWebAccess(),
    requireMerchantAdmin(["MERCHANT_OWNER", "MERCHANT_ADMIN"]),
];

router.post("/add", ...merchantInfoPageGate, merchantInfoPageController.saveInfoPage);
router.post("/update", ...merchantInfoPageGate, merchantInfoPageController.updateInfoPageData);
router.get("/get/:id", ...merchantInfoPageGate, merchantInfoPageController.getInfoPage);
router.get("/all", ...merchantInfoPageGate, merchantInfoPageController.getAllInfoPages);
router.delete("/delete/:id", ...merchantInfoPageGate, merchantInfoPageController.deleteInfoPage);

export default router;
