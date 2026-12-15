import ExcelJS from "exceljs";
import responseHelper from "../../../helper/response.helper.js";
import {
    getRidesAnalyticsHelper,
    getDemandAnalyticsHelper,
    getTimeAnalyticsHelper,
    getDaysAnalyticsHelper,
    getUsersAnalyticsHelper,
    getDriversAnalyticsHelper,
    exportAnalyticsHelper
} from "../../../helper/merchant/analytics/analytics.helper.js";

const styleWorksheetHeader = (worksheet, endColumn) => {
    worksheet.views = [{ state: "frozen", ySplit: 1 }];
    worksheet.getRow(1).font = {
        bold: true,
        color: { argb: "FFFFFFFF" },
    };
    worksheet.getRow(1).fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FF1F2937" },
    };
    worksheet.getRow(1).alignment = {
        vertical: "middle",
        horizontal: "center",
    };
    worksheet.getRow(1).height = 24;
};

const applyWorksheetBorders = (worksheet) => {
    worksheet.eachRow((row, rowNumber) => {
        row.eachCell((cell) => {
            cell.border = {
                top: { style: "thin", color: { argb: "FFE5E7EB" } },
                left: { style: "thin", color: { argb: "FFE5E7EB" } },
                bottom: { style: "thin", color: { argb: "FFE5E7EB" } },
                right: { style: "thin", color: { argb: "FFE5E7EB" } },
            };
        });
    });
};

export const getRidesAnalytics = async (req, res) => {
    try {
        const result = await getRidesAnalyticsHelper(req.merchantId, req.query, req.merchantFeatures || {});
        if (!result.status) {
            return responseHelper.badRequest(res, result.message, result.data);
        }
        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        console.error("getRidesAnalytics controller error:", error);
        return responseHelper.unknownError(res, error.message);
    }
};

export const getDemandAnalytics = async (req, res) => {
    try {
        const result = await getDemandAnalyticsHelper(req.merchantId, req.query);
        if (!result.status) {
            return responseHelper.badRequest(res, result.message, result.data);
        }
        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        console.error("getDemandAnalytics controller error:", error);
        return responseHelper.unknownError(res, error.message);
    }
};

export const getTimeAnalytics = async (req, res) => {
    try {
        const result = await getTimeAnalyticsHelper(req.merchantId, req.query);
        if (!result.status) {
            return responseHelper.badRequest(res, result.message, result.data);
        }
        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        console.error("getTimeAnalytics controller error:", error);
        return responseHelper.unknownError(res, error.message);
    }
};

export const getDaysAnalytics = async (req, res) => {
    try {
        const result = await getDaysAnalyticsHelper(req.merchantId, req.query);
        if (!result.status) {
            return responseHelper.badRequest(res, result.message, result.data);
        }
        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        console.error("getDaysAnalytics controller error:", error);
        return responseHelper.unknownError(res, error.message);
    }
};

export const getUsersAnalytics = async (req, res) => {
    try {
        const result = await getUsersAnalyticsHelper(req.merchantId, req.query);
        if (!result.status) {
            return responseHelper.badRequest(res, result.message, result.data);
        }
        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        console.error("getUsersAnalytics controller error:", error);
        return responseHelper.unknownError(res, error.message);
    }
};

export const getDriversAnalytics = async (req, res) => {
    try {
        const result = await getDriversAnalyticsHelper(req.merchantId, req.query);
        if (!result.status) {
            return responseHelper.badRequest(res, result.message, result.data);
        }
        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        console.error("getDriversAnalytics controller error:", error);
        return responseHelper.unknownError(res, error.message);
    }
};

export const exportAnalytics = async (req, res) => {
    try {
        const result = await exportAnalyticsHelper(req.merchantId, req.query);
        if (!result.status) {
            return responseHelper.badRequest(res, result.message, result.data);
        }

        const data = result.data;
        const workbook = new ExcelJS.Workbook();

        // Sheet 1: Rides Analytics
        if (data.rides) {
            const wsRides = workbook.addWorksheet("Rides Summary");
            wsRides.columns = [
                { header: "Ride Type", key: "type", width: 20 },
                { header: "Ride Count", key: "count", width: 16 },
                { header: "Total Revenue ($)", key: "revenue", width: 22 }
            ];
            styleWorksheetHeader(wsRides, "C");
            (data.rides.summary || []).forEach(row => {
                wsRides.addRow(row);
            });
            wsRides.getColumn("revenue").numFmt = "0.00";
            applyWorksheetBorders(wsRides);
        }

        // Sheet 2: Demand Funnel
        if (data.demand) {
            const wsDemand = workbook.addWorksheet("Demand Funnel");
            wsDemand.columns = [
                { header: "Fulfillment Stage", key: "stage", width: 26 },
                { header: "Total Count", key: "count", width: 16 },
                { header: "Percentage (%)", key: "percentage", width: 18 }
            ];
            styleWorksheetHeader(wsDemand, "C");
            (data.demand.chart?.funnel || []).forEach(row => {
                wsDemand.addRow(row);
            });
            wsDemand.getColumn("percentage").numFmt = "0.0";
            applyWorksheetBorders(wsDemand);
        }

        // Sheet 3: Time distribution
        if (data.time) {
            const wsTime = workbook.addWorksheet("Time Distribution");
            wsTime.columns = [
                { header: "Hour Block", key: "label", width: 16 },
                { header: "Rides Count", key: "count", width: 16 }
            ];
            styleWorksheetHeader(wsTime, "B");
            (data.time.chart || []).forEach(row => {
                wsTime.addRow(row);
            });
            applyWorksheetBorders(wsTime);
        }

        // Sheet 4: Day volumes
        if (data.days) {
            const wsDays = workbook.addWorksheet("Daily Distribution");
            wsDays.columns = [
                { header: "Day", key: "label", width: 16 },
                { header: "Rides Count", key: "count", width: 16 }
            ];
            styleWorksheetHeader(wsDays, "B");
            (data.days.chart || []).forEach(row => {
                wsDays.addRow(row);
            });
            applyWorksheetBorders(wsDays);
        }

        // Sheet 5: Users
        if (data.users) {
            const wsUsers = workbook.addWorksheet("Users Summary");
            wsUsers.columns = [
                { header: "Metric Name", key: "name", width: 32 },
                { header: "Metric Value", key: "value", width: 20 }
            ];
            styleWorksheetHeader(wsUsers, "B");
            wsUsers.addRow({ name: "Total Registered Passengers", value: data.users.summary?.totalUsers || 0 });
            wsUsers.addRow({ name: "Growth Rate vs Last Month (%)", value: (data.users.summary?.totalUsersGrowth || 0).toFixed(1) });
            wsUsers.addRow({ name: "Active Passengers Count", value: data.users.summary?.activeUsers || 0 });
            wsUsers.addRow({ name: "Active Growth vs Last Month (%)", value: (data.users.summary?.activeUsersGrowth || 0).toFixed(1) });
            wsUsers.addRow({ name: "Average Trips per Passenger", value: (data.users.summary?.avgTripsPerUser || 0).toFixed(1) });
            wsUsers.addRow({ name: "Average Passenger Rating", value: (data.users.summary?.avgRating || 0).toFixed(1) });
            applyWorksheetBorders(wsUsers);
        }

        // Sheet 6: Drivers
        if (data.drivers) {
            const wsDrivers = workbook.addWorksheet("Drivers Summary");
            wsDrivers.columns = [
                { header: "Metric / Performance Name", key: "name", width: 32 },
                { header: "Value", key: "value", width: 20 }
            ];
            styleWorksheetHeader(wsDrivers, "B");
            wsDrivers.addRow({ name: "Total Registered Drivers", value: data.drivers.summary?.totalDrivers || 0 });
            wsDrivers.addRow({ name: "Growth Rate vs Last Month (%)", value: (data.drivers.summary?.totalDriversGrowth || 0).toFixed(1) });
            wsDrivers.addRow({ name: "Online Now Count", value: data.drivers.summary?.onlineNow || 0 });
            wsDrivers.addRow({ name: "Average Rating", value: (data.drivers.summary?.avgRating || 0).toFixed(1) });
            wsDrivers.addRow({ name: "Average Trips per Driver", value: (data.drivers.summary?.avgTrips || 0).toFixed(1) });
            wsDrivers.addRow({ name: "Acceptance Rate (%)", value: (data.drivers.performanceMetrics?.acceptanceRate || 0).toFixed(1) });
            wsDrivers.addRow({ name: "Completion Rate (%)", value: (data.drivers.performanceMetrics?.completionRate || 0).toFixed(1) });
            wsDrivers.addRow({ name: "On-time Arrival Rate (%)", value: (data.drivers.performanceMetrics?.onTimeRate || 0).toFixed(1) });
            applyWorksheetBorders(wsDrivers);
        }

        const fileName = `merchant-analytics-${new Date().toISOString().slice(0, 10)}.xlsx`;
        res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
        res.setHeader("Content-Disposition", `attachment; filename=\"${fileName}\"`);
        await workbook.xlsx.write(res);
        return res.end();
    } catch (error) {
        console.error("exportAnalytics controller error:", error);
        return responseHelper.unknownError(res, error.message);
    }
};
