import { Router } from "express";
const merchantPlanRouter = Router();

import * as merchantPlanController from "../../../controller/merchant/plan/merchantPlan.controller.js";

// Browse active SaaS plans
merchantPlanRouter.get("/available", merchantPlanController.getAvailablePlans);

// Direct subscribe (e.g. via Merchant Wallet)
merchantPlanRouter.post("/subscribe", merchantPlanController.subscribePlan);

// Razorpay One-Time Checkout
merchantPlanRouter.post("/checkout/initiate", merchantPlanController.initiateCheckout);
merchantPlanRouter.post("/checkout/verify", merchantPlanController.verifyCheckout);

// Razorpay Auto-Pay Mandate (Recurring Subscription)
merchantPlanRouter.post("/mandate/initiate", merchantPlanController.initiateMandate);
merchantPlanRouter.post("/mandate/verify", merchantPlanController.verifyMandate);

// Razorpay Webhook (Exempt from auth middleware at index level)
merchantPlanRouter.post("/webhook/razorpay", merchantPlanController.handleRazorpayWebhook);

export default merchantPlanRouter;
