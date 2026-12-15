import {
    badRequest,
    created,
    success,
    unknownError
} from "../../../../../v1/helper/response.helper.js";
import {
    createSaaSPlanHelper,
    getAllSaaSPlansHelper,
    getSaaSPlanDetailsHelper,
    updateSaaSPlanHelper,
    toggleSaaSPlanStatusHelper,
    deleteSaaSPlanHelper,
    getPlanServiceOptionsHelper,
    activateSubscriptionHelper
} from "../../../../helper/admin/entitlement/plan/plan.helper.js";

export async function createPlan(req, res) {
    try {
        const { status, message, data } = await createSaaSPlanHelper(req.body, req.userId || req.user || null);
        return status ? created(res, message, data) : badRequest(res, message);
    } catch (error) {
        return unknownError(res, error);
    }
}

export async function getAllPlans(req, res) {
    try {
        const { status, message, data } = await getAllSaaSPlansHelper(req.query, req.userId || req.user || null);
        return status ? success(res, message, data) : badRequest(res, message);
    } catch (error) {
        return unknownError(res, error);
    }
}

export async function getPlanDetails(req, res) {
    try {
        const { status, message, data } = await getSaaSPlanDetailsHelper(req.params.id, req.userId || req.user || null);
        return status ? success(res, message, data) : badRequest(res, message);
    } catch (error) {
        return unknownError(res, error);
    }
}

export async function updatePlan(req, res) {
    try {
        const { status, message, data } = await updateSaaSPlanHelper(req.params.id, req.body, req.userId || req.user || null);
        return status ? success(res, message, data) : badRequest(res, message);
    } catch (error) {
        return unknownError(res, error);
    }
}

export async function togglePlanStatus(req, res) {
    try {
        const { status, message, data } = await toggleSaaSPlanStatusHelper(req.params.id, req.userId || req.user || null);
        return status ? success(res, message, data) : badRequest(res, message);
    } catch (error) {
        return unknownError(res, error);
    }
}

export async function deletePlan(req, res) {
    try {
        const { status, message, data } = await deleteSaaSPlanHelper(req.params.id, req.userId || req.user || null);
        return status ? success(res, message, data) : badRequest(res, message);
    } catch (error) {
        return unknownError(res, error);
    }
}

export async function getPlanServiceOptions(req, res) {
    try {
        const { status, message, data } = await getPlanServiceOptionsHelper(req.userId || req.user || null);
        return status ? success(res, message, data) : badRequest(res, message);
    } catch (error) {
        return unknownError(res, error);
    }
}

export async function activateSubscription(req, res) {
    try {
        const { merchantId, planId } = req.body;
        if (!merchantId) {
            return badRequest(res, "Merchant ID is required");
        }
        if (!planId) {
            return badRequest(res, "Plan ID is required");
        }
        const { status, message, data } = await activateSubscriptionHelper(req.body, req.userId || req.user || null);
        return status ? created(res, message, data) : badRequest(res, message);
    } catch (error) {
        return unknownError(res, error);
    }
}
