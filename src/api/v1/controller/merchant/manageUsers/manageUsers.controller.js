import ExcelJS from "exceljs";

import responseHelper from "../../../helper/response.helper.js";

import {
    blockManageUserHelper,
    createManageUserHelper,
    exportManageUserRideHistoryHelper,
    exportManageUserWalletTransactionsHelper,
    exportManageUsersHelper,
    getManageUserDetailHelper,
    getManageUserRideHistoryHelper,
    getManageUsersHelper,
    getManageUserWalletTransactionsHelper,
    unblockManageUserHelper,
    updateManageUserHelper
} from "../../../helper/merchant/manageUsers/manageUsers.helper.js";

import {
    invalidManageUserIdMessage,
    manageUserAlreadyActiveMessage,
    manageUserAlreadyBlockedMessage,
    manageUserBlockReasonRequiredMessage,
    manageUserCityNotFoundMessage,
    manageUserEmailAlreadyExistsMessage,
    manageUserEmailInvalidMessage,
    manageUserFullNameRequiredMessage,
    manageUserNotFoundMessage,
    manageUserPhoneAlreadyExistsMessage,
    manageUserPhoneRequiredMessage,
    manageUserStatusInvalidMessage
} from "../../../constants/adminMessage.constant.js";

const badRequestMessages = new Set([
    invalidManageUserIdMessage,
    manageUserFullNameRequiredMessage,
    manageUserPhoneRequiredMessage,
    manageUserEmailInvalidMessage,
    manageUserStatusInvalidMessage,
    manageUserBlockReasonRequiredMessage,
    manageUserPhoneAlreadyExistsMessage,
    manageUserEmailAlreadyExistsMessage,
    manageUserAlreadyBlockedMessage,
    manageUserAlreadyActiveMessage,
    manageUserCityNotFoundMessage,
    "Invalid date of birth"
]);

const getRequiredBodyId = (body, fieldName = "id") => {
    const value = body?.[fieldName];
    return typeof value === "string" ? value.trim() : value;
};

const applyWorksheetBorders = (worksheet, excludeColumnNumber = null) => {
    worksheet.eachRow((row, rowNumber) => {
        row.eachCell((cell) => {
            cell.border = {
                top: { style: "thin", color: { argb: "FFE5E7EB" } },
                left: { style: "thin", color: { argb: "FFE5E7EB" } },
                bottom: { style: "thin", color: { argb: "FFE5E7EB" } },
                right: { style: "thin", color: { argb: "FFE5E7EB" } }
            };

            if (rowNumber > 1 && cell.col !== excludeColumnNumber) {
                cell.alignment = {
                    vertical: "middle"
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
        color: { argb: "FFFFFFFF" }
    };
    worksheet.getRow(1).fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FF1F2937" }
    };
    worksheet.getRow(1).alignment = {
        vertical: "middle",
        horizontal: "center"
    };
    worksheet.getRow(1).height = 22;
};

export const getAllManageUsers = async (req, res) => {
    try {
        const result = await getManageUsersHelper(req.query, req.merchantId || null);
        if (!result.status) return responseHelper.badRequest(res, result.message, result.data);
        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error);
    }
};

export const createManageUser = async (req, res) => {
    try {
        const result = await createManageUserHelper(req.body, req.user, req.merchantId || null);
        if (!result.status) return responseHelper.badRequest(res, result.message, result.data);
        return responseHelper.created(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error);
    }
};

export const getManageUserDetails = async (req, res) => {
    try {
        const id = getRequiredBodyId(req.query);
        if (!id) {
            return responseHelper.badRequest(res, "User id is required", null);
        }

        const result = await getManageUserDetailHelper(id, req.merchantId || null);
        if (!result.status) {
            if (badRequestMessages.has(result.message)) {
                return responseHelper.badRequest(res, result.message, result.data);
            }

            if (result.message === manageUserNotFoundMessage) {
                return responseHelper.notFound(res, result.message);
            }

            return responseHelper.unknownError(res, result.message);
        }

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error);
    }
};

export const updateManageUser = async (req, res) => {
    try {
        const id = getRequiredBodyId(req.body);
        if (!id) {
            return responseHelper.badRequest(res, "User id is required", null);
        }

        const result = await updateManageUserHelper(id, req.body, req.user, req.merchantId || null);
        if (!result.status) {
            if (result.message === manageUserNotFoundMessage) {
                return responseHelper.notFound(res, result.message);
            }


            if (badRequestMessages.has(result.message)) {
                return responseHelper.badRequest(res, result.message, result.data);
            }

            return responseHelper.unknownError(res, result.message);
        }

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error);
    }
};

export const blockManageUser = async (req, res) => {
    try {
        const id = getRequiredBodyId(req.body);
        if (!id) {
            return responseHelper.badRequest(res, "User id is required", null);
        }

        const result = await blockManageUserHelper(id, req.body, req.user, req.merchantId || null);
        if (!result.status) {
            if (result.message === manageUserNotFoundMessage) {
                return responseHelper.notFound(res, result.message);
            }

            if (badRequestMessages.has(result.message)) {
                return responseHelper.badRequest(res, result.message, result.data);
            }

            return responseHelper.unknownError(res, result.message);
        }

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error);
    }
};

export const unblockManageUser = async (req, res) => {
    try {
        const id = getRequiredBodyId(req.body);
        if (!id) {
            return responseHelper.badRequest(res, "User id is required", null);
        }

        const result = await unblockManageUserHelper(id, req.user, req.merchantId || null);
        if (!result.status) {
            if (result.message === manageUserNotFoundMessage) {
                return responseHelper.notFound(res, result.message);
            }

            if (badRequestMessages.has(result.message)) {
                return responseHelper.badRequest(res, result.message, result.data);
            }

            return responseHelper.unknownError(res, result.message);
        }

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error);
    }
};

export const exportManageUsers = async (req, res) => {
    try {
        const result = await exportManageUsersHelper(req.query, req.merchantId || null);
        if (!result.status) return responseHelper.badRequest(res, result.message, result.data);

        const rows = result.data || [];
        const headers = [
            "Rider ID",
            "Full Name",
            "Email",
            "Phone",
            "City",
            "Trips",
            "Rating",
            "Spent Amount",
            "Wallet",
            "Status",
            "Joined At"
        ];

        const workbook = new ExcelJS.Workbook();
        const worksheet = workbook.addWorksheet("Manage Users");

        worksheet.columns = headers.map((header) => ({
            header,
            key: header,
            width: 20
        }));

        styleWorksheetHeader(worksheet, "K");

        rows.forEach((row) => {
            const addedRow = worksheet.addRow({
                "Rider ID": row.displayId || "",
                "Full Name": row.name || "",
                "Email": row.email || "",
                "Phone": row.phone || "",
                "City": row.city || "",
                "Trips": row.tripCount ?? 0,
                "Rating": row.rating ?? 0,
                "Spent Amount": row.spentAmount ?? 0,
                "Wallet": row.walletBalance ?? 0,
                "Status": row.status || "",
                "Joined At": row.joinedAt ? new Date(row.joinedAt) : ""
            });

            addedRow.getCell("Status").alignment = {
                horizontal: "center"
            };

            const normalizedStatus = String(row.status || "").toUpperCase();
            const statusColors = {
                ACTIVE: { fill: "FFDCFCE7", font: "FF15803D" },
                INACTIVE: { fill: "FFF3F4F6", font: "FF4B5563" },
                SUSPENDED: { fill: "FFFFF7ED", font: "FFB45309" },
                BLOCKED: { fill: "FFFEE2E2", font: "FFB91C1C" },
            };
            const statusStyle = statusColors[normalizedStatus] || statusColors.INACTIVE;
            addedRow.getCell("Status").fill = {
                type: "pattern",
                pattern: "solid",
                fgColor: { argb: statusStyle.fill }
            };
            addedRow.getCell("Status").font = {
                bold: true,
                color: { argb: statusStyle.font }
            };
        });

        worksheet.getColumn("Rider ID").width = 16;
        worksheet.getColumn("Full Name").width = 24;
        worksheet.getColumn("Email").width = 30;
        worksheet.getColumn("Phone").width = 18;
        worksheet.getColumn("City").width = 18;
        worksheet.getColumn("Trips").width = 12;
        worksheet.getColumn("Rating").width = 12;
        worksheet.getColumn("Spent Amount").width = 16;
        worksheet.getColumn("Wallet").width = 14;
        worksheet.getColumn("Status").width = 14;
        worksheet.getColumn("Joined At").width = 24;

        worksheet.getColumn("Trips").numFmt = "0";
        worksheet.getColumn("Rating").numFmt = "0.0";
        worksheet.getColumn("Spent Amount").numFmt = "0.00";
        worksheet.getColumn("Wallet").numFmt = "0.00";
        worksheet.getColumn("Joined At").numFmt = "dd mmm yyyy, hh:mm AM/PM";

        applyWorksheetBorders(worksheet, 10);

        const fileName = `manage-users-${new Date().toISOString().slice(0, 10)}.xlsx`;

        res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
        res.setHeader("Content-Disposition", `attachment; filename=\"${fileName}\"`);
        await workbook.xlsx.write(res);
        return res.end();
    } catch (error) {
        return responseHelper.unknownError(res, error);
    }
};

export const getManageUserRideHistory = async (req, res) => {
    try {
        const result = await getManageUserRideHistoryHelper(req.query, true, req.merchantId || null);
        if (!result.status) {
            if (result.message === manageUserNotFoundMessage) {
                return responseHelper.notFound(res, result.message);
            }

            return responseHelper.badRequest(res, result.message, result.data);
        }

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error);
    }
};

export const exportManageUserRideHistory = async (req, res) => {
    try {
        const result = await exportManageUserRideHistoryHelper(req.query, req.merchantId || null);
        if (!result.status) {
            if (result.message === manageUserNotFoundMessage) {
                return responseHelper.notFound(res, result.message);
            }

            return responseHelper.badRequest(res, result.message, result.data);
        }

        const rows = result.data || [];
        const workbook = new ExcelJS.Workbook();
        const worksheet = workbook.addWorksheet("Ride History");

        worksheet.columns = [
            { header: "Ride ID", key: "displayId", width: 16 },
            { header: "Route", key: "route", width: 42 },
            { header: "Type", key: "type", width: 16 },
            { header: "Fare", key: "fare", width: 14 },
            { header: "Status", key: "status", width: 18 },
            { header: "Date", key: "date", width: 24 }
        ];

        styleWorksheetHeader(worksheet, "F");

        rows.forEach((row) => {
            const addedRow = worksheet.addRow({
                displayId: row.displayId || row.bookingId,
                route: row.route || "",
                type: row.type || "",
                fare: row.fare ?? 0,
                status: row.status || "",
                date: row.date ? new Date(row.date) : ""
            });

            addedRow.getCell("status").alignment = { horizontal: "center" };
        });

        worksheet.getColumn("fare").numFmt = "0.00";
        worksheet.getColumn("date").numFmt = "dd mmm yyyy, hh:mm AM/PM";
        applyWorksheetBorders(worksheet, 5);

        const fileName = `manage-user-rides-${new Date().toISOString().slice(0, 10)}.xlsx`;
        res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
        res.setHeader("Content-Disposition", `attachment; filename=\"${fileName}\"`);
        await workbook.xlsx.write(res);
        return res.end();
    } catch (error) {
        return responseHelper.unknownError(res, error);
    }
};

export const getManageUserWalletTransactions = async (req, res) => {
    try {
        const result = await getManageUserWalletTransactionsHelper(req.query, true, req.merchantId || null);
        if (!result.status) {
            if (result.message === manageUserNotFoundMessage) {
                return responseHelper.notFound(res, result.message);
            }

            return responseHelper.badRequest(res, result.message, result.data);
        }

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error);
    }
};

export const exportManageUserWalletTransactions = async (req, res) => {
    try {
        const result = await exportManageUserWalletTransactionsHelper(req.query, req.merchantId || null);
        if (!result.status) {
            if (result.message === manageUserNotFoundMessage) {
                return responseHelper.notFound(res, result.message);
            }

            return responseHelper.badRequest(res, result.message, result.data);
        }

        const rows = result.data || [];
        const workbook = new ExcelJS.Workbook();
        const worksheet = workbook.addWorksheet("Wallet Transactions");

        worksheet.columns = [
            { header: "Type", key: "type", width: 24 },
            { header: "Amount", key: "amount", width: 16 },
            { header: "Method", key: "method", width: 18 },
            { header: "Date", key: "date", width: 22 },
            { header: "Description", key: "description", width: 36 }
        ];

        styleWorksheetHeader(worksheet, "E");

        rows.forEach((row) => {
            const addedRow = worksheet.addRow({
                type: row.type || "",
                amount: row.amountDirection === "DEBIT" ? -Math.abs(row.amount ?? 0) : Math.abs(row.amount ?? 0),
                method: row.method || "",
                date: row.date ? new Date(row.date) : "",
                description: row.description || ""
            });

            addedRow.getCell("amount").font = {
                bold: true,
                color: { argb: row.amountDirection === "DEBIT" ? "FFDC2626" : "FF16A34A" }
            };
        });

        worksheet.getColumn("amount").numFmt = "0.00";
        worksheet.getColumn("date").numFmt = "dd mmm yyyy";
        applyWorksheetBorders(worksheet, null);

        const fileName = `manage-user-wallet-transactions-${new Date().toISOString().slice(0, 10)}.xlsx`;
        res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
        res.setHeader("Content-Disposition", `attachment; filename=\"${fileName}\"`);
        await workbook.xlsx.write(res);
        return res.end();
    } catch (error) {
        return responseHelper.unknownError(res, error);
    }
};
