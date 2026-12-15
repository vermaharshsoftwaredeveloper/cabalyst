import express from "express";
const merchantSubscriptionRouter = express.Router();

import authMiddleware from "../../../middlewares/auth.middleware.js";
import { requireActiveAccount } from "../../../middlewares/permission.middleware.js";
import {
    resolveMerchantContext,
    requireMerchantAdmin
} from "../../../middlewares/merchant.middleware.js";
import * as merchantSubscriptionController from "../../../controller/merchant/subscription/merchantSubscription.controller.js";

// Ensure auth and resolve merchant context
merchantSubscriptionRouter.use(authMiddleware);
merchantSubscriptionRouter.use(requireActiveAccount());
merchantSubscriptionRouter.use(resolveMerchantContext({ requireContext: true }));

// Browse available SaaS plans
merchantSubscriptionRouter.get("/plans", merchantSubscriptionController.getAvailablePlans);

// Merchant self-serve plan purchase
merchantSubscriptionRouter.post("/subscribe", requireMerchantAdmin(), merchantSubscriptionController.subscribePlan);
merchantSubscriptionRouter.post("/activate-subscription", requireMerchantAdmin(), merchantSubscriptionController.subscribePlan);

// Merchant subscription details
merchantSubscriptionRouter.get("/details", merchantSubscriptionController.getSubscriptionDetails);

// Merchant subscription history (all past, active, and queued plans)
merchantSubscriptionRouter.get("/history", merchantSubscriptionController.getSubscriptionHistory);

// Download SaaS subscription invoice PDF
merchantSubscriptionRouter.get("/invoices/:invoiceId/pdf", merchantSubscriptionController.downloadSubscriptionInvoicePdf);

// Merchant token top-ups (must be merchant admin/owner)
merchantSubscriptionRouter.post("/purchase-tokens", requireMerchantAdmin(), merchantSubscriptionController.purchaseTokens);

// Firebase Storage quota details, tracked files, and manual cleanup
merchantSubscriptionRouter.get("/storage", merchantSubscriptionController.getStorageDetails);
merchantSubscriptionRouter.get("/storage/files", merchantSubscriptionController.getStorageFiles);
merchantSubscriptionRouter.delete("/storage/files/:fileId", requireMerchantAdmin(), merchantSubscriptionController.deleteStorageFile);

export default merchantSubscriptionRouter;
