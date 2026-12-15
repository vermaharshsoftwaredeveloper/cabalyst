import {
    badRequest,
    created,
    success,
    unknownError
} from "../../../../v1/helper/response.helper.js";
import {
    getAvailablePlansForMerchantHelper,
    subscribeMerchantPlanHelper,
    initiatePlanCheckoutHelper,
    verifyPlanCheckoutHelper,
    initiatePlanMandateHelper,
    verifyPlanMandateHelper,
    processRazorpayPlanWebhookHelper
} from "../../../helper/merchant/plan/merchantPlan.helper.js";

// Browse available SaaS plans
export async function getAvailablePlans(req, res) {
    try {
        const { status, message, data } = await getAvailablePlansForMerchantHelper();
        return status ? success(res, message, data) : badRequest(res, message);
    } catch (error) {
        return unknownError(res, error);
    }
}

// Direct subscribe (e.g. via Merchant Wallet)
export async function subscribePlan(req, res) {
    try {
        const merchantId = req.merchantId || req.body.merchantId || req.user?.merchantId;
        if (!merchantId) {
            return badRequest(res, "Merchant context could not be resolved");
        }
        const { status, message, data } = await subscribeMerchantPlanHelper(merchantId, req.body, req.user || null);
        return status ? created(res, message, data) : badRequest(res, message);
    } catch (error) {
        return unknownError(res, error);
    }
}

// Razorpay One-Time Checkout — Initiate
export async function initiateCheckout(req, res) {
    try {
        const merchantId = req.merchantId || req.body.merchantId || req.user?.merchantId;
        if (!merchantId) {
            return badRequest(res, "Merchant context could not be resolved");
        }
        const { status, message, data } = await initiatePlanCheckoutHelper(merchantId, req.body, req.user || null);
        return status ? success(res, message, data) : badRequest(res, message);
    } catch (error) {
        return unknownError(res, error);
    }
}

// Razorpay One-Time Checkout — Verify
export async function verifyCheckout(req, res) {
    try {
        const merchantId = req.merchantId || req.body.merchantId || req.user?.merchantId;
        if (!merchantId) {
            return badRequest(res, "Merchant context could not be resolved");
        }
        const { status, message, data } = await verifyPlanCheckoutHelper(merchantId, req.body, req.user || null);
        return status ? created(res, message, data) : badRequest(res, message);
    } catch (error) {
        return unknownError(res, error);
    }
}

// Razorpay Auto-Pay Mandate — Initiate
export async function initiateMandate(req, res) {
    try {
        const merchantId = req.merchantId || req.body.merchantId || req.user?.merchantId;
        if (!merchantId) {
            return badRequest(res, "Merchant context could not be resolved");
        }
        const { status, message, data } = await initiatePlanMandateHelper(merchantId, req.body, req.user || null);
        return status ? success(res, message, data) : badRequest(res, message);
    } catch (error) {
        return unknownError(res, error);
    }
}

// Razorpay Auto-Pay Mandate — Verify
export async function verifyMandate(req, res) {
    try {
        const merchantId = req.merchantId || req.body.merchantId || req.user?.merchantId;
        if (!merchantId) {
            return badRequest(res, "Merchant context could not be resolved");
        }
        const { status, message, data } = await verifyPlanMandateHelper(merchantId, req.body, req.user || null);
        return status ? created(res, message, data) : badRequest(res, message);
    } catch (error) {
        return unknownError(res, error);
    }
}

// Razorpay Plan Webhook
export async function handleRazorpayWebhook(req, res) {
    try {
        const signature = req.headers["x-razorpay-signature"];
        const rawPayload = req.rawBody ? req.rawBody.toString("utf8") : req.body;
        const { status, message, data } = await processRazorpayPlanWebhookHelper(rawPayload, signature, req.headers);
        return status ? success(res, message, data) : badRequest(res, message);
    } catch (error) {
        return unknownError(res, error);
    }
}
