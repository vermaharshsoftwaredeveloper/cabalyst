import {
    badRequest,
    created,
    success,
    unknownError
} from "../../../helper/response.helper.js";

import {
    addRule,
    updateRule,
    getRuleInfo,
    getAllRuleInfo,
    deleteRuleInfo
} from "../../../helper/admin/promocode/adminRules.helper.js";

export async function saveRule(req, res) {
    try {
        const { status, message, data } = await addRule(req, req.userId || null);
        return status ? created(res, message, data) : badRequest(res, message);
    } catch (error) {
        return unknownError(res, error);
    }
}

export async function updateRuleData(req, res) {
    try {
        const { status, message, data } = await updateRule(req, req.userId || null);
        return status ? success(res, message, data) : badRequest(res, message);
    } catch (error) {
        return unknownError(res, error);
    }
}

export async function getRule(req, res) {
    try {
        const { status, message, data } = await getRuleInfo(req.params.id);
        return status ? success(res, message, data) : badRequest(res, message);
    } catch (error) {
        return unknownError(res, error);
    }
}

export async function getAllRules(req, res) {
    try {
        const { status, message, data } = await getAllRuleInfo(req.query);
        return status ? success(res, message, data) : badRequest(res, message);
    } catch (error) {
        return unknownError(res, error);
    }
}

export async function deleteRule(req, res) {
    try {
        const { status, message } = await deleteRuleInfo(req.params.id, req.userId || null);
        return status ? success(res, message) : badRequest(res, message);
    } catch (error) {
        return unknownError(res, error);
    }
}
