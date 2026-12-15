import ExcelJS from "exceljs";
import responseHelper from "../../../helper/response.helper.js";
import {
    approveManageDriverHelper,
    blockManageDriverHelper,
    createManageDriverHelper,
    exportManageDriverRideHistoryHelper,
    exportManageDriversHelper,
    getManageDriverDetailHelper,
    getManageDriverRideHistoryHelper,
    getManageDriversHelper,
    rejectManageDriverHelper,
    unblockManageDriverHelper,
    updateManageDriverHelper,
    getManageDriverWalletTransactionsHelper,
    exportManageDriverWalletTransactionsHelper,
    getMerchantOwnedDriversHelper,
} from "../../../helper/merchant/manageDrivers/manageDrivers.helper.js";
import {
    approveManageDriverDocumentHelper,
    getManageDriverDocumentByIdHelper,
    getManageDriverDocumentLogsHelper,
    getManageDriverDocumentSummaryHelper,
    getManageDriverDocumentsHelper,
    rejectManageDriverDocumentHelper,
    requestReuploadManageDriverDocumentHelper,
} from "../../../helper/merchant/manageDrivers/manageDriverDocument.helper.js";
import {
    invalidManageDriverIdMessage,
    manageDriverCityNotFoundMessage,
    manageDriverCountryCodeRequiredMessage,
    manageDriverDateOfBirthRequiredMessage,
    manageDriverEmailAlreadyExistsMessage,
    manageDriverEmailInvalidMessage,
    manageDriverFirstNameRequiredMessage,
    manageDriverGenderInvalidMessage,
    manageDriverLastNameRequiredMessage,
    manageDriverNoUpdateDataMessage,
    manageDriverNotFoundMessage,
    manageDriverPhoneAlreadyExistsMessage,
    manageDriverPhoneRequiredMessage,
    manageDriverProfilePicRequiredMessage,
    manageDriverDateRangeInvalidMessage,
    manageDriverStatusInvalidMessage,
    driverDocumentAlreadyApprovedMessage,
    driverDocumentAlreadyRejectedMessage,
    driverDocumentIncompleteMessage,
    driverDocumentNotFoundMessage,
    driverDocumentApproveSuccessMessage,
    driverDocumentRejectSuccessMessage,
    driverDocumentSummaryFetchMessage,
    driverDocumentFetchMessage,
    driverApprovalDocumentsPendingMessage,
    rejectionReasonRequiredMessage,
    driverDocumentSelectionRequiredMessage,
} from "../../../constants/adminMessage.constant.js";

const badRequestMessages = new Set([
    invalidManageDriverIdMessage,
    manageDriverFirstNameRequiredMessage,
    manageDriverLastNameRequiredMessage,
    manageDriverProfilePicRequiredMessage,
    manageDriverDateOfBirthRequiredMessage,
    manageDriverGenderInvalidMessage,
    manageDriverPhoneRequiredMessage,
    manageDriverCountryCodeRequiredMessage,
    manageDriverEmailInvalidMessage,
    manageDriverPhoneAlreadyExistsMessage,
    manageDriverEmailAlreadyExistsMessage,
    manageDriverCityNotFoundMessage,
    manageDriverNoUpdateDataMessage,
    manageDriverDateRangeInvalidMessage,
    manageDriverStatusInvalidMessage,
    "Validation failed",
    "Validation failed.",
    driverDocumentAlreadyApprovedMessage,
    driverDocumentAlreadyRejectedMessage,
    driverDocumentIncompleteMessage,
    driverApprovalDocumentsPendingMessage,
    rejectionReasonRequiredMessage,
    driverDocumentSelectionRequiredMessage,
]);

const getRequiredBodyId = (body, fieldName = "id") => {
    const value = body?.[fieldName] ?? (fieldName === "id" ? body?.driverId : undefined);
    return typeof value === "string" ? value.trim() : value;
};

const applyWorksheetBorders = (worksheet) => {
    worksheet.eachRow((row) => {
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

export const getAllManageDrivers = async (req, res) => {
    try {
        const result = await getManageDriversHelper(req.query, req.merchantId || null);
        if (!result.status) return responseHelper.badRequest(res, result.message, result.data);
        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error);
    }
};

export const getMerchantOwnedDrivers = async (req, res) => {
    try {
        const result = await getMerchantOwnedDriversHelper(req.query, req.merchantId || null);
        if (!result.status) return responseHelper.badRequest(res, result.message, result.data);
        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error);
    }
};

export const createManageDriver = async (req, res) => {
    try {
        const result = await createManageDriverHelper(req.body, req.user, req.merchantId || null);
        if (!result.status) return responseHelper.badRequest(res, result.message, result.data);
        return responseHelper.created(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error);
    }
};

export const getManageDriverDetails = async (req, res) => {
    try {
        const id = getRequiredBodyId(req.query);
        if (!id) {
            return responseHelper.badRequest(res, "Driver id is required", null);
        }

        const result = await getManageDriverDetailHelper(id, req.merchantId || null);

        if (!result.status) {
            if (result.message === manageDriverNotFoundMessage) {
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

export const updateManageDriver = async (req, res) => {
    try {
        const id = getRequiredBodyId(req.body);
        if (!id) {
            return responseHelper.badRequest(res, "Driver id is required", null);
        }

        const result = await updateManageDriverHelper(id, req.body, req.user, req.merchantId || null);

        if (!result.status) {
            if (result.message === manageDriverNotFoundMessage) {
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

export const approveManageDriver = async (req, res) => {
    try {
        const id = getRequiredBodyId(req.body);
        if (!id) {
            return responseHelper.badRequest(res, "Driver id is required", null);
        }

        const result = await approveManageDriverHelper(req.body, req.user, req.merchantId || null);
        if (!result.status) {
            if (result.message === manageDriverNotFoundMessage) {
                return responseHelper.notFound(res, result.message);
            }

            if (badRequestMessages.has(result.message) || result.message === "Driver is already approved") {
                return responseHelper.badRequest(res, result.message, result.data);
            }

            return responseHelper.unknownError(res, result.message);
        }

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error);
    }
};

export const rejectManageDriver = async (req, res) => {
    try {
        const id = getRequiredBodyId(req.body);
        if (!id) {
            return responseHelper.badRequest(res, "Driver id is required", null);
        }

        const result = await rejectManageDriverHelper(req.body, req.user, req.merchantId || null);
        if (!result.status) {
            if (result.message === manageDriverNotFoundMessage) {
                return responseHelper.notFound(res, result.message);
            }

            if (
                badRequestMessages.has(result.message) ||
                result.message === "Driver is already rejected" ||
                result.message?.includes("not found for this driver") ||
                result.message?.includes("select at least one document") ||
                result.message?.includes("blocked")
            ) {
                return responseHelper.badRequest(res, result.message, result.data);
            }

            return responseHelper.unknownError(res, result.message);
        }

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error);
    }
};

export const blockManageDriver = async (req, res) => {
    try {
        const id = getRequiredBodyId(req.body);
        if (!id) {
            return responseHelper.badRequest(res, "Driver id is required", null);
        }

        const result = await blockManageDriverHelper(req.body, req.user, req.merchantId || null);
        if (!result.status) {
            if (result.message === manageDriverNotFoundMessage) {
                return responseHelper.notFound(res, result.message);
            }

            if (badRequestMessages.has(result.message) || result.message === "Driver is already blocked") {
                return responseHelper.badRequest(res, result.message, result.data);
            }

            return responseHelper.unknownError(res, result.message);
        }

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error);
    }
};

export const unblockManageDriver = async (req, res) => {
    try {
        const id = getRequiredBodyId(req.body);
        if (!id) {
            return responseHelper.badRequest(res, "Driver id is required", null);
        }

        const result = await unblockManageDriverHelper(req.body, req.user, req.merchantId || null);
        if (!result.status) {
            if (result.message === manageDriverNotFoundMessage) {
                return responseHelper.notFound(res, result.message);
            }

            if (badRequestMessages.has(result.message) || result.message === "Driver is already active") {
                return responseHelper.badRequest(res, result.message, result.data);
            }

            return responseHelper.unknownError(res, result.message);
        }

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error);
    }
};

export const exportManageDrivers = async (req, res) => {
    try {
        const result = await exportManageDriversHelper(req.query, req.merchantId || null);
        if (!result.status) return responseHelper.badRequest(res, result.message, result.data);

        const rows = result.data || [];
        const workbook = new ExcelJS.Workbook();
        const worksheet = workbook.addWorksheet("Manage Drivers");

        worksheet.columns = [
            { header: "Driver ID", key: "driverId", width: 16 },
            { header: "Name", key: "name", width: 24 },
            { header: "Vehicle", key: "vehicle", width: 28 },
            { header: "Trips", key: "trips", width: 12 },
            { header: "Rating", key: "rating", width: 12 },
            { header: "Earnings", key: "earnings", width: 16 },
            { header: "Status", key: "status", width: 14 },
            { header: "Online", key: "isOnline", width: 12 },
            { header: "City", key: "city", width: 18 },
            { header: "Joined At", key: "joinedAt", width: 24 },
        ];

        styleWorksheetHeader(worksheet, "J");

        rows.forEach((row) => {
            worksheet.addRow({
                driverId: row.displayId || row.driverId || "",
                name: row.name || "",
                vehicle: row.vehicle || "",
                trips: row.trips ?? 0,
                rating: row.rating ?? 0,
                earnings: row.earnings ?? 0,
                status: row.status || "",
                isOnline: row.isOnline || "",
                city: row.city || "",
                joinedAt: row.joinedAt ? new Date(row.joinedAt) : "",
            });
        });

        worksheet.getColumn("trips").numFmt = "0";
        worksheet.getColumn("rating").numFmt = "0.0";
        worksheet.getColumn("earnings").numFmt = "0.00";
        worksheet.getColumn("joinedAt").numFmt = "dd mmm yyyy, hh:mm AM/PM";
        applyWorksheetBorders(worksheet);

        const fileName = `manage-drivers-${new Date().toISOString().slice(0, 10)}.xlsx`;
        res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
        res.setHeader("Content-Disposition", `attachment; filename=\"${fileName}\"`);
        await workbook.xlsx.write(res);
        return res.end();
    } catch (error) {
        return responseHelper.unknownError(res, error);
    }
};

export const getManageDriverRideHistory = async (req, res) => {
    try {
        const result = await getManageDriverRideHistoryHelper(req.query, true, req.merchantId || null);
        if (!result.status) {
            if (result.message === manageDriverNotFoundMessage) {
                return responseHelper.notFound(res, result.message);
            }

            return responseHelper.badRequest(res, result.message, result.data);
        }

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error);
    }
};

export const exportManageDriverRideHistory = async (req, res) => {
    try {
        const result = await exportManageDriverRideHistoryHelper(req.query, req.merchantId || null);
        if (!result.status) {
            if (result.message === manageDriverNotFoundMessage) {
                return responseHelper.notFound(res, result.message);
            }

            return responseHelper.badRequest(res, result.message, result.data);
        }

        const rows = result.data || [];
        const workbook = new ExcelJS.Workbook();
        const worksheet = workbook.addWorksheet("Ride History");

        worksheet.columns = [
            { header: "Ride ID", key: "displayId", width: 16 },
            { header: "Rider", key: "riderName", width: 24 },
            { header: "Route", key: "route", width: 42 },
            { header: "Type", key: "type", width: 16 },
            { header: "Fare", key: "fare", width: 14 },
            { header: "Status", key: "status", width: 18 },
            { header: "Date", key: "date", width: 24 },
        ];

        styleWorksheetHeader(worksheet, "G");

        rows.forEach((row) => {
            worksheet.addRow({
                displayId: row.displayId || row.bookingId,
                riderName: row.riderName || "",
                route: row.route || "",
                type: row.type || "",
                fare: row.fare ?? 0,
                status: row.status || "",
                date: row.date ? new Date(row.date) : "",
            });
        });

        worksheet.getColumn("fare").numFmt = "0.00";
        worksheet.getColumn("date").numFmt = "dd mmm yyyy, hh:mm AM/PM";
        applyWorksheetBorders(worksheet);

        const fileName = `manage-driver-rides-${new Date().toISOString().slice(0, 10)}.xlsx`;
        res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
        res.setHeader("Content-Disposition", `attachment; filename=\"${fileName}\"`);
        await workbook.xlsx.write(res);
        return res.end();
    } catch (error) {
        return responseHelper.unknownError(res, error);
    }
};

export const getManageDriverWalletTransactions = async (req, res) => {
    try {
        const result = await getManageDriverWalletTransactionsHelper(req.query, true, req.merchantId || null);
        if (!result.status) {
            if (result.message === manageDriverNotFoundMessage) {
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

export const exportManageDriverWalletTransactions = async (req, res) => {
    try {
        const result = await exportManageDriverWalletTransactionsHelper(req.query, req.merchantId || null);
        if (!result.status) {
            if (result.message === manageDriverNotFoundMessage) {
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
        applyWorksheetBorders(worksheet);

        const fileName = `manage-driver-wallet-transactions-${new Date().toISOString().slice(0, 10)}.xlsx`;
        res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
        res.setHeader("Content-Disposition", `attachment; filename=\"${fileName}\"`);
        await workbook.xlsx.write(res);
        return res.end();
    } catch (error) {
        return responseHelper.unknownError(res, error);
    }
};

export const getManageDriverDocuments = async (req, res) => {
    try {
        const driverId = typeof req.query?.driverId === "string" ? req.query.driverId.trim() : req.query?.driverId;
        if (!driverId) {
            return responseHelper.badRequest(res, "Driver id is required", null);
        }

        const result = await getManageDriverDocumentsHelper(driverId, req.merchantId || null);
        if (!result.status) {
            if (result.message === driverDocumentNotFoundMessage || result.message === manageDriverNotFoundMessage) {
                return responseHelper.notFound(res, result.message);
            }

            if (badRequestMessages.has(result.message) || result.message === invalidManageDriverIdMessage) {
                return responseHelper.badRequest(res, result.message, result.data);
            }

            return responseHelper.unknownError(res, result.message);
        }

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error);
    }
};

export const getManageDriverDocumentById = async (req, res) => {
    try {
        const result = await getManageDriverDocumentByIdHelper(req.params.documentId, req.merchantId || null);
        if (!result.status) {
            if (result.message === driverDocumentNotFoundMessage) {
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

export const getManageDriverDocumentSummary = async (req, res) => {
    try {
        const driverId = typeof req.query?.driverId === "string" ? req.query.driverId.trim() : req.query?.driverId;
        if (!driverId) {
            return responseHelper.badRequest(res, "Driver id is required", null);
        }

        const result = await getManageDriverDocumentSummaryHelper(driverId, req.merchantId || null);
        if (!result.status) {
            if (result.message === manageDriverNotFoundMessage) {
                return responseHelper.notFound(res, result.message);
            }

            if (badRequestMessages.has(result.message) || result.message === invalidManageDriverIdMessage) {
                return responseHelper.badRequest(res, result.message, result.data);
            }

            return responseHelper.unknownError(res, result.message);
        }

        return responseHelper.success(res, result.message || driverDocumentSummaryFetchMessage, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error);
    }
};

export const approveManageDriverDocument = async (req, res) => {
    try {
        const result = await approveManageDriverDocumentHelper(req.params.documentId, req.body, req.user, req.merchantId || null);
        if (!result.status) {
            if (result.message === driverDocumentNotFoundMessage) {
                return responseHelper.notFound(res, result.message);
            }

            if (badRequestMessages.has(result.message)) {
                return responseHelper.badRequest(res, result.message, result.data);
            }

            return responseHelper.unknownError(res, result.message);
        }

        return responseHelper.success(res, result.message || driverDocumentApproveSuccessMessage, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error);
    }
};

export const rejectManageDriverDocument = async (req, res) => {
    try {
        const result = await rejectManageDriverDocumentHelper(req.params.documentId, req.body, req.user, req.merchantId || null);
        if (!result.status) {
            if (result.message === driverDocumentNotFoundMessage) {
                return responseHelper.notFound(res, result.message);
            }

            if (badRequestMessages.has(result.message)) {
                return responseHelper.badRequest(res, result.message, result.data);
            }

            return responseHelper.unknownError(res, result.message);
        }

        return responseHelper.success(res, result.message || driverDocumentRejectSuccessMessage, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error);
    }
};

export const requestManageDriverDocumentReupload = async (req, res) => {
    try {
        const result = await requestReuploadManageDriverDocumentHelper(req.params.documentId, req.body, req.user, req.merchantId || null);
        if (!result.status) {
            if (result.message === driverDocumentNotFoundMessage) {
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

export const getManageDriverDocumentLogs = async (req, res) => {
    try {
        const result = await getManageDriverDocumentLogsHelper(req.params.documentId, req.merchantId || null);
        if (!result.status) {
            if (result.message === driverDocumentNotFoundMessage) {
                return responseHelper.notFound(res, result.message);
            }

            return responseHelper.unknownError(res, result.message);
        }

        return responseHelper.success(res, result.message || driverDocumentFetchMessage, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error);
    }
};
