import {
    badRequest,
    created,
    success,
    unknownError
} from '../../../helper/response.helper.js';
import {
    createDriverSubscriptionPlan,
    getDriverSubscriptionPlans,
    getDriverSubscriptionPlanDetails,
    updateDriverSubscriptionPlan,
    deleteDriverSubscriptionPlan,
    getDriverSubscriptionPurchases,
    generateSubscriptionPurchasePdfHelper
} from '../../../helper/merchant/driverSubscription/driverSubscription.helper.js';

export async function createPlan(req, res) {
    try {
        const merchantId = req.merchantId || req.merchant?.merchantId;
        if (!merchantId) {
            return badRequest(res, 'Merchant context not resolved.');
        }

        const { status, message, data } = await createDriverSubscriptionPlan(merchantId, req.body);
        return status ? created(res, message, data) : badRequest(res, message);
    } catch (error) {
        return unknownError(res, error);
    }
}

export async function getPlans(req, res) {
    try {
        const merchantId = req.merchantId || req.merchant?.merchantId;
        if (!merchantId) {
            return badRequest(res, 'Merchant context not resolved.');
        }

        const { status, message, data } = await getDriverSubscriptionPlans(merchantId, req.query);
        return status ? success(res, message, data) : badRequest(res, message);
    } catch (error) {
        return unknownError(res, error);
    }
}

export async function getPlanDetails(req, res) {
    try {
        const merchantId = req.merchantId || req.merchant?.merchantId;
        if (!merchantId) {
            return badRequest(res, 'Merchant context not resolved.');
        }

        const { status, message, data } = await getDriverSubscriptionPlanDetails(merchantId, req.params.id);
        return status ? success(res, message, data) : badRequest(res, message);
    } catch (error) {
        return unknownError(res, error);
    }
}

export async function updatePlan(req, res) {
    try {
        const merchantId = req.merchantId || req.merchant?.merchantId;
        if (!merchantId) {
            return badRequest(res, 'Merchant context not resolved.');
        }

        const { status, message, data } = await updateDriverSubscriptionPlan(merchantId, req.params.id, req.body);
        return status ? success(res, message, data) : badRequest(res, message);
    } catch (error) {
        return unknownError(res, error);
    }
}

export async function deletePlan(req, res) {
    try {
        const merchantId = req.merchantId || req.merchant?.merchantId;
        if (!merchantId) {
            return badRequest(res, 'Merchant context not resolved.');
        }

        const { status, message } = await deleteDriverSubscriptionPlan(merchantId, req.params.id);
        return status ? success(res, message) : badRequest(res, message);
    } catch (error) {
        return unknownError(res, error);
    }
}

export async function getPurchases(req, res) {
    try {
        const merchantId = req.merchantId || req.merchant?.merchantId;
        if (!merchantId) {
            return badRequest(res, 'Merchant context not resolved.');
        }

        const { status, message, data } = await getDriverSubscriptionPurchases(merchantId, req.query);
        return status ? success(res, message, data) : badRequest(res, message);
    } catch (error) {
        return unknownError(res, error);
    }
}

export async function downloadPurchasePdf(req, res) {
    try {
        const merchantId = req.merchantId || req.merchant?.merchantId;
        if (!merchantId) {
            return badRequest(res, 'Merchant context not resolved.');
        }

        const { id: purchaseId } = req.params;
        const { status, message, data } = await generateSubscriptionPurchasePdfHelper(merchantId, purchaseId);

        if (!status) {
            return badRequest(res, message);
        }

        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `attachment; filename="subscription-invoice-${purchaseId.slice(-6).toUpperCase()}.pdf"`);
        return res.send(data);
    } catch (error) {
        return unknownError(res, error);
    }
}
