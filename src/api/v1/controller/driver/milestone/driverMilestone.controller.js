import {
    getDriverMilestonesOverviewHelper,
    getDriverMilestoneHistoryHelper,
    getDriverMilestoneDetailsHelper,
    claimDriverMilestoneHelper,
} from "../../../helper/driver/milestone/driverMilestone.helper.js";
import {
    success,
    badRequest,
    notFound,
    conflict,
    unknownError,
} from "../../../helper/response.helper.js";
import {
    driverIdRequiredMessage,
    driverNotFoundMessage,
    driverMilestoneNotFoundMessage,
    driverMilestoneAlreadyAchievedMessage,
    driverMilestoneThresholdNotMetMessage,
} from "../../../constants/driverMessage.constant.js";

/**
 * GET /v1/driverMilestone/overview
 */
export const getDriverMilestonesOverview = async (req, res) => {
    try {
        const result = await getDriverMilestonesOverviewHelper(req.user, req.merchantId || null);

        if (!result.status) {
            if (result.message === driverIdRequiredMessage || result.message === "Merchant ID is required") {
                return badRequest(res, result.message, result.data);
            }
            if (result.message === driverNotFoundMessage) {
                return notFound(res, result.message);
            }
            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error("getDriverMilestonesOverview controller error:", error);
        return unknownError(res, error.message);
    }
};

/**
 * GET /v1/driverMilestone/history
 */
export const getDriverMilestoneHistory = async (req, res) => {
    try {
        const result = await getDriverMilestoneHistoryHelper(req.user, req.merchantId || null, req.query);

        if (!result.status) {
            if (result.message === driverIdRequiredMessage || result.message === "Merchant ID is required") {
                return badRequest(res, result.message, result.data);
            }
            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data?.items, 200, {
            total: result.data?.total,
            page: result.data?.page,
            limit: result.data?.limit,
            totalPages: result.data?.totalPages,
        });
    } catch (error) {
        console.error("getDriverMilestoneHistory controller error:", error);
        return unknownError(res, error.message);
    }
};

/**
 * GET /v1/driverMilestone/details/:id
 */
export const getDriverMilestoneDetails = async (req, res) => {
    try {
        const milestoneId = req.params.id || req.params.milestoneId;
        const result = await getDriverMilestoneDetailsHelper(req.user, req.merchantId || null, milestoneId);

        if (!result.status) {
            if (result.message === driverIdRequiredMessage || result.message === "Milestone ID is required" || result.message === "Merchant ID is required") {
                return badRequest(res, result.message, result.data);
            }
            if (result.message === driverMilestoneNotFoundMessage) {
                return notFound(res, result.message);
            }
            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error("getDriverMilestoneDetails controller error:", error);
        return unknownError(res, error.message);
    }
};

/**
 * POST /v1/driverMilestone/claim/:id
 */
export const claimDriverMilestone = async (req, res) => {
    try {
        const milestoneId = req.params.id || req.params.milestoneId;
        const result = await claimDriverMilestoneHelper(req.user, req.merchantId || null, milestoneId);

        if (!result.status) {
            if (result.message === driverIdRequiredMessage || result.message === "Milestone ID is required" || result.message === "Merchant ID is required") {
                return badRequest(res, result.message, result.data);
            }
            if (result.message === driverMilestoneNotFoundMessage) {
                return notFound(res, result.message);
            }
            if (result.message === driverMilestoneAlreadyAchievedMessage || result.message === driverMilestoneThresholdNotMetMessage) {
                return conflict(res, result.message, result.data);
            }
            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error("claimDriverMilestone controller error:", error);
        return unknownError(res, error.message);
    }
};
