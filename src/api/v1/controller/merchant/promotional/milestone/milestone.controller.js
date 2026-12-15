import responseHelper from "../../../../helper/response.helper.js";
import {
    createMilestoneRuleHelper,
    deleteMilestoneRuleHelper,
    getMilestoneHistoryHelper,
    listMilestoneRulesHelper,
    updateMilestoneRuleHelper,
    getMilestoneRuleDetailsHelper,
    updateMilestoneRuleStatusHelper,
    getMilestoneUsageHistoryHelper,
} from "../../../../helper/merchant/promotional/milestone/milestone.helper.js";
import { invalidMilestoneRuleIdMessage } from "../../../../constants/adminMessage.constant.js";

export const listMilestoneRules = async (req, res) => {
    try {
        const result = await listMilestoneRulesHelper(req.query, req.merchantId || null);
        if (!result.status) return responseHelper.badRequest(res, result.message);
        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};

export const createMilestoneRule = async (req, res) => {
    try {
        const result = await createMilestoneRuleHelper(req.body, req.userId || null, req.merchantId || null);
        if (!result.status) return responseHelper.badRequest(res, result.message);
        return responseHelper.created(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};

export const updateMilestoneRule = async (req, res) => {
    try {
        const { id } = req.body;
        if (!id) return responseHelper.badRequest(res, invalidMilestoneRuleIdMessage);

        const result = await updateMilestoneRuleHelper(id, req.body, req.userId || null, req.merchantId || null);
        if (!result.status) return responseHelper.badRequest(res, result.message);
        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};

export const deleteMilestoneRule = async (req, res) => {
    try {
        const { id } = req.body;
        if (!id) return responseHelper.badRequest(res, invalidMilestoneRuleIdMessage);

        const result = await deleteMilestoneRuleHelper(id, req.userId || null, req.merchantId || null);
        if (!result.status) return responseHelper.badRequest(res, result.message);
        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};

export const getMilestoneHistory = async (req, res) => {
    try {
        const result = await getMilestoneHistoryHelper(req.query, req.merchantId || null);
        if (!result.status) return responseHelper.badRequest(res, result.message);
        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};

export const getMilestoneRuleDetails = async (req, res) => {
    try {
        const { id } = req.params;
        if (!id) return responseHelper.badRequest(res, invalidMilestoneRuleIdMessage);

        const result = await getMilestoneRuleDetailsHelper(id, req.merchantId || null);
        if (!result.status) return responseHelper.badRequest(res, result.message);
        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};

export const updateMilestoneRuleStatus = async (req, res) => {
    try {
        const { id } = req.params;
        const { isActive } = req.body;
        if (!id) return responseHelper.badRequest(res, invalidMilestoneRuleIdMessage);
        if (isActive === undefined) return responseHelper.badRequest(res, "isActive is required");

        const result = await updateMilestoneRuleStatusHelper(id, isActive, req.userId || null, req.merchantId || null);
        if (!result.status) return responseHelper.badRequest(res, result.message);
        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};

export const getMilestoneUsageHistory = async (req, res) => {
    try {
        const { milestoneId } = req.params;
        if (!milestoneId) return responseHelper.badRequest(res, invalidMilestoneRuleIdMessage);

        const result = await getMilestoneUsageHistoryHelper(milestoneId, req.query, req.merchantId || null);
        if (!result.status) return responseHelper.badRequest(res, result.message);
        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};
