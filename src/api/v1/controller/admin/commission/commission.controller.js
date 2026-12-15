import {
    badRequest,
    created,
    success,
    unknownError
} from "../../../helper/response.helper.js";

import {
    addCommissionRule,
    updateCommissionRule,
    getCommissionRuleInfo,
    getAllCommissionRuleInfo,
    deleteCommissionRuleInfo
} from "../../../helper/admin/commission/commission.helper.js";


// -------------------------- create Commission Rule -------------------------------

export async function saveCommissionRule(req, res) {
    try {
        const { status, message, data } = await addCommissionRule(req, req.userId || null);
        return status ? created(res, message, data) : badRequest(res, message);
    } catch (error) {
        return unknownError(res, error);
    }
}


// -------------------------- update Commission Rule -------------------------------

export async function updateCommission(req, res) {
    try {
        const { status, message, data } = await updateCommissionRule(req, req.userId || null);
        return status ? success(res, message, data) : badRequest(res, message);
    } catch (error) {
        return unknownError(res, error);
    }
}


// -------------------------- get Commission Rule -------------------------------

export async function getCommission(req, res) {
    try {
        const { status, message, data } = await getCommissionRuleInfo(req.params.id);
        return status ? success(res, message, data) : badRequest(res, message);
    } catch (error) {
        return unknownError(res, error);
    }
}


// -------------------------- get All Commission Rule -------------------------------

export async function getAllCommissions(req, res) {
    try {
        const { status, message, data } = await getAllCommissionRuleInfo(req.query);
        return status ? success(res, message, data) : badRequest(res, message);
    } catch (error) {
        return unknownError(res, error);
    }
}


// -------------------------- delete Commission Rule -------------------------------

export async function deleteCommission(req, res) {
    try {
        const { status, message } = await deleteCommissionRuleInfo(req.params.id, req.userId || null);
        return status ? success(res, message) : badRequest(res, message);
    } catch (error) {
        return unknownError(res, error);
    }
}
