import {
    badRequest,
    created,
    success,
    unknownError
} from "../../../helper/response.helper.js";
import {
    getAvailablePlansForMerchantHelper,
    activateMerchantSubscriptionHelper,
    getMerchantSubscriptionDetailsHelper,
    purchaseTokensHelper,
    getMerchantSubscriptionHistoryHelper,
    generateMerchantSubscriptionInvoicePdfHelper,
    getMerchantStorageDetailsHelper,
    getMerchantStorageFilesHelper,
    deleteMerchantStorageFileHelper,
} from "../../../helper/merchant/subscription/merchantSubscription.helper.js";

// Browse available SaaS plans for merchant
export async function getAvailablePlans(req, res) {
    try {
        const merchantId = req.merchantId || req.params.merchantId || null;
        const { status, message, data } = await getAvailablePlansForMerchantHelper(merchantId);
        return status ? success(res, message, data) : badRequest(res, message);
    } catch (error) {
        return unknownError(res, error);
    }
}

// Merchant self-serve plan purchase
export async function subscribePlan(req, res) {
    try {
        const merchantId = req.merchantId || req.body.merchantId;
        const { planId, billingCycle, paymentMethod } = req.body;
        if (!merchantId) {
            return badRequest(res, "Merchant ID context is required");
        }
        if (!planId) {
            return badRequest(res, "Plan ID is required");
        }

        const { status, message, data } = await activateMerchantSubscriptionHelper(
            merchantId,
            planId,
            req.userId || req.user?.uid || null,
            billingCycle,
            paymentMethod
        );
        return status ? created(res, message, data) : badRequest(res, message);
    } catch (error) {
        return unknownError(res, error);
    }
}

// Endpoint to assign a plan to a merchant (deprecated for Admin, aliased for Merchant)
export async function activateSubscription(req, res) {
    try {
        const merchantId = req.merchantId || req.body.merchantId;
        const { planId, billingCycle, paymentMethod } = req.body;
        if (!merchantId) {
            return badRequest(res, "Merchant ID context is required");
        }
        if (!planId) {
            return badRequest(res, "Plan ID is required");
        }

        const { status, message, data } = await activateMerchantSubscriptionHelper(
            merchantId,
            planId,
            req.userId || req.user?.uid || null,
            billingCycle,
            paymentMethod
        );
        return status ? created(res, message, data) : badRequest(res, message);
    } catch (error) {
        return unknownError(res, error);
    }
}

// Get merchant's current subscription details
export async function getSubscriptionDetails(req, res) {
    try {
        const merchantId = req.merchantId || req.params.merchantId;
        if (!merchantId) {
            return badRequest(res, "Merchant ID context is required");
        }

        const { status, message, data } = await getMerchantSubscriptionDetailsHelper(merchantId);
        return status ? success(res, message, data) : badRequest(res, message);
    } catch (error) {
        return unknownError(res, error);
    }
}

// Top-up SMS/Google tokens (Merchant purchases tokens while plan is active)
export async function purchaseTokens(req, res) {
    try {
        const merchantId = req.merchantId;
        if (!merchantId) {
            return badRequest(res, "Merchant ID context is required");
        }

        const { status, message, data } = await purchaseTokensHelper(merchantId, req.body);
        return status ? success(res, message, data) : badRequest(res, message);
    } catch (error) {
        return unknownError(res, error);
    }
}

// Get merchant's complete subscription history
export async function getSubscriptionHistory(req, res) {
    try {
        const merchantId = req.merchantId || req.params.merchantId;
        if (!merchantId) {
            return badRequest(res, "Merchant ID context is required");
        }

        const { status, message, data } = await getMerchantSubscriptionHistoryHelper(merchantId, req.query);
        return status ? success(res, message, data) : badRequest(res, message);
    } catch (error) {
        return unknownError(res, error);
    }
}

// Download SaaS subscription invoice PDF
export async function downloadSubscriptionInvoicePdf(req, res) {
    try {
        const merchantId = req.merchantId;
        const { invoiceId } = req.params;

        if (!merchantId) {
            return badRequest(res, "Merchant ID context is required");
        }
        if (!invoiceId) {
            return badRequest(res, "Invoice ID is required");
        }

        const result = await generateMerchantSubscriptionInvoicePdfHelper(merchantId, invoiceId);
        if (!result.status) {
            return badRequest(res, result.message);
        }

        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `attachment; filename="Invoice-${result.data.invoiceNumber || invoiceId}.pdf"`);
        return res.send(result.data.pdfBuffer);
    } catch (error) {
        return unknownError(res, error);
    }
}

export async function getStorageDetails(req, res) {
    try {
        const merchantId = req.merchantId;
        if (!merchantId) return badRequest(res, "Merchant ID context is required");

        const { status, message, data } = await getMerchantStorageDetailsHelper(merchantId);
        return status ? success(res, message, data) : badRequest(res, message);
    } catch (error) {
        return unknownError(res, error);
    }
}

export async function getStorageFiles(req, res) {
    try {
        const merchantId = req.merchantId;
        if (!merchantId) return badRequest(res, "Merchant ID context is required");

        const { status, message, data } = await getMerchantStorageFilesHelper(merchantId, req.query);
        return status ? success(res, message, data) : badRequest(res, message);
    } catch (error) {
        return unknownError(res, error);
    }
}

export async function deleteStorageFile(req, res) {
    try {
        const merchantId = req.merchantId;
        if (!merchantId) return badRequest(res, "Merchant ID context is required");

        const { status, message, data } = await deleteMerchantStorageFileHelper(merchantId, req.params.fileId);
        return status ? success(res, message, data) : badRequest(res, message);
    } catch (error) {
        return unknownError(res, error);
    }
}

