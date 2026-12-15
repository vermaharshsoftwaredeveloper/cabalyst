import ExcelJS from "exceljs";

import responseHelper from "../../../helper/response.helper.js";
import {
    assignBookingDriverHelper,
    cancelBookingHelper,
    createAdminManualBookingHelper,
    exportAdminBookingsHelper,
    getAdminBookingDetailsHelper,
    getAdminBookingsHelper,
    getScheduledBookingsHelper,
    updateBookingHelper,
    updateBookingStatusHelper,
    getMerchantAllowedServicesHelper,
    getAvailableDriversDropdownHelper,
} from "../../../helper/merchant/bookings/bookings.helper.js";
import {
    adminBookingIdRequiredMessage,
    adminBookingNotFoundMessage,
} from "../../../constants/adminMessage.constant.js";

const applyWorksheetBorders = (worksheet) => {
    worksheet.eachRow((row, rowNumber) => {
        row.eachCell((cell) => {
            cell.border = {
                top: { style: "thin", color: { argb: "FFE5E7EB" } },
                left: { style: "thin", color: { argb: "FFE5E7EB" } },
                bottom: { style: "thin", color: { argb: "FFE5E7EB" } },
                right: { style: "thin", color: { argb: "FFE5E7EB" } },
            };

            if (rowNumber > 1) {
                cell.alignment = {
                    vertical: "middle",
                };
            }
        });
    });
};

const styleWorksheetHeader = (worksheet, endColumn) => {
    worksheet.views = [{ state: "frozen", ySplit: 1 }];
    worksheet.autoFilter = { from: "A1", to: `${endColumn}1` };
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
    worksheet.getRow(1).height = 22;
};

export const getAllBookings = async (req, res) => {
    try {
        const result = await getAdminBookingsHelper(req.query, req.merchantId || null);
        if (!result.status) return responseHelper.badRequest(res, result.message, result.data);
        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error);
    }
};

export const getScheduledBookings = async (req, res) => {
    try {
        const result = await getScheduledBookingsHelper(req.query, req.merchantId || null);
        if (!result.status) return responseHelper.badRequest(res, result.message, result.data);
        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error);
    }
};

export const getBookingDetails = async (req, res) => {
    try {
        const bookingId = req.query.id || req.query.bookingId || req.params.id || req.params.bookingId;
        if (!bookingId) return responseHelper.badRequest(res, adminBookingIdRequiredMessage);

        const result = await getAdminBookingDetailsHelper(bookingId, req.merchantId || null);
        if (!result.status) {
            if (result.message === adminBookingNotFoundMessage) {
                return responseHelper.notFound(res, result.message);
            }

            return responseHelper.badRequest(res, result.message, result.data);
        }

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error);
    }
};

export const createManualBooking = async (req, res) => {
    try {
        const result = await createAdminManualBookingHelper(req.body, req.userId || null, req.merchantId || null);
        if (!result.status) return responseHelper.badRequest(res, result.message, result.data);
        return responseHelper.created(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error);
    }
};

export const assignBookingDriver = async (req, res) => {
    try {
        const result = await assignBookingDriverHelper(req.body, req.userId || null, req.merchantId || null);
        if (!result.status) {
            if (result.message === adminBookingNotFoundMessage) {
                return responseHelper.notFound(res, result.message);
            }

            return responseHelper.badRequest(res, result.message, result.data);
        }

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error);
    }
};

export const updateBookingStatus = async (req, res) => {
    try {
        const result = await updateBookingStatusHelper(req.body, req.userId || null, req.merchantId || null);
        if (!result.status) {
            if (result.message === adminBookingNotFoundMessage) {
                return responseHelper.notFound(res, result.message);
            }

            return responseHelper.badRequest(res, result.message, result.data);
        }

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error);
    }
};

export const updateBooking = async (req, res) => {
    try {
        const result = await updateBookingHelper(req.body, req.userId || null, req.merchantId || null);
        if (!result.status) {
            if (result.message === adminBookingNotFoundMessage) {
                return responseHelper.notFound(res, result.message);
            }

            return responseHelper.badRequest(res, result.message, result.data);
        }

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error);
    }
};

export const cancelBooking = async (req, res) => {
    try {
        const result = await cancelBookingHelper(req.body, req.userId || null, req.merchantId || null);
        if (!result.status) {
            if (result.message === adminBookingNotFoundMessage) {
                return responseHelper.notFound(res, result.message);
            }

            return responseHelper.badRequest(res, result.message, result.data);
        }

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error);
    }
};

export const exportBookings = async (req, res) => {
    try {
        const result = await exportAdminBookingsHelper(req.query, req.merchantId || null);
        if (!result.status) return responseHelper.badRequest(res, result.message, result.data);

        const rows = result.data || [];
        const workbook = new ExcelJS.Workbook();
        const worksheetName = req.query?.view === "scheduled" ? "Scheduled Bookings" : "Manage Trips";
        const worksheet = workbook.addWorksheet(worksheetName);

        worksheet.columns = [
            { header: "Trip ID", key: "bookingId", width: 18 },
            { header: "Rider", key: "rider", width: 24 },
            { header: "Driver", key: "driver", width: 24 },
            { header: "Route", key: "route", width: 40 },
            { header: "Type", key: "type", width: 16 },
            { header: "Fare", key: "fare", width: 14 },
            { header: "Status", key: "status", width: 18 },
            { header: "Scheduled For", key: "scheduledAt", width: 24 },
            { header: "Created At", key: "createdAt", width: 24 },
            { header: "Payment Method", key: "paymentMethod", width: 18 },
            { header: "Assigned", key: "assigned", width: 12 },
        ];

        styleWorksheetHeader(worksheet, "K");

        rows.forEach((row) => {
            worksheet.addRow({
                bookingId: row.bookingId || "",
                rider: row.rider || "",
                driver: row.driver || "",
                route: row.route || "",
                type: row.type || "",
                fare: row.fare ?? 0,
                status: row.status || "",
                scheduledAt: row.scheduledAt ? new Date(row.scheduledAt) : "",
                createdAt: row.createdAt ? new Date(row.createdAt) : "",
                paymentMethod: row.paymentMethod || "",
                assigned: row.assigned ? "YES" : "NO",
            });
        });

        worksheet.getColumn("fare").numFmt = "0.00";
        worksheet.getColumn("scheduledAt").numFmt = "dd mmm yyyy, hh:mm AM/PM";
        worksheet.getColumn("createdAt").numFmt = "dd mmm yyyy, hh:mm AM/PM";
        applyWorksheetBorders(worksheet);

        const fileName = `admin-bookings-${new Date().toISOString().slice(0, 10)}.xlsx`;
        res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
        res.setHeader("Content-Disposition", `attachment; filename=\"${fileName}\"`);
        await workbook.xlsx.write(res);
        return res.end();
    } catch (error) {
        return responseHelper.unknownError(res, error);
    }
};

export const getMerchantAllowedServices = async (req, res) => {
    try {
        const result = await getMerchantAllowedServicesHelper(req.merchantFeatures || {});
        if (!result.status) return responseHelper.badRequest(res, result.message, result.data);
        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error);
    }
};

export const getAvailableDriversDropdown = async (req, res) => {
    try {
        const merchantId = req.merchantId || null;
        const vehicleCategoryId = req.query.vehicleCategoryId || null;
        const search = req.query.search || "";

        if (!vehicleCategoryId) {
            return responseHelper.badRequest(res, "Vehicle category ID is required.");
        }

        const result = await getAvailableDriversDropdownHelper(merchantId, vehicleCategoryId, search);
        if (!result.status) {
            return responseHelper.badRequest(res, result.message, result.data);
        }

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error);
    }
};

