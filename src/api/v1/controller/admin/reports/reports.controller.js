import responseHelper from "../../../helper/response.helper.js";
import {
    getPromocodeReportHelper,
    getTripsReportHelper
} from "../../../helper/admin/reports/reports.helper.js";

export const getTripsReport = async (req, res) => {
    try {
        const result = await getTripsReportHelper(req.query);
        if (!result.status) return responseHelper.badRequest(res, result.message);
        const report = Array.isArray(result.data) ? result.data : result.data?.items || result.data;
        const summary = Array.isArray(report)
            ? { totalRows: report.length }
            : result.data?.summary || null;
        return responseHelper.success(res, result.message, { report, summary });
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};

export const getPromocodeReport = async (req, res) => {
    try {
        const result = await getPromocodeReportHelper(req.query);
        if (!result.status) return responseHelper.badRequest(res, result.message);
        const report = Array.isArray(result.data) ? result.data : result.data?.items || result.data;
        const summary = Array.isArray(report)
            ? { totalRows: report.length }
            : result.data?.summary || null;
        return responseHelper.success(res, result.message, { report, summary });
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};
