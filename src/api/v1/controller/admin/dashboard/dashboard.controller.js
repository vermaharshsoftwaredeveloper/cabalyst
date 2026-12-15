import responseHelper from "../../../helper/response.helper.js";
import { getAdminDashboardOverviewHelper } from "../../../helper/admin/dashboard/dashboard.helper.js";

export const getAdminDashboardOverview = async (req, res) => {
    try {
        const result = await getAdminDashboardOverviewHelper(req.query, req.userId || null);
        if (!result.status) return responseHelper.badRequest(res, result.message, result.data);
        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error);
    }
};
