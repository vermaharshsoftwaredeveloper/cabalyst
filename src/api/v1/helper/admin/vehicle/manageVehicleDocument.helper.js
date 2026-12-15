import prisma from "../../../config/db.js";
import { z } from "zod";
import { returnFormatter } from "../../../formatters/common.formatter.js";
import {
    createDriverVehicleDocumentReviewLog,
    getDriverVehicleComplianceDocumentById,
    getDriverVehicleContext,
    getDriverVehicleDocumentState,
} from "../../common/document/driverVehicleDocumentRules.helper.js";
import { writeAdminAuditLog } from "../audit/adminAudit.helper.js";
import {
    invalidManageVehicleIdMessage,
    manageVehicleApproveSuccessMessage,
    manageVehicleNotFoundMessage,
    manageVehicleRejectSuccessMessage,
    rejectionReasonRequiredMessage,
    vehicleApprovalDocumentsPendingMessage,
    vehicleDocumentAlreadyApprovedMessage,
    vehicleDocumentAlreadyRejectedMessage,
    vehicleDocumentApproveSuccessMessage,
    vehicleDocumentFetchMessage,
    vehicleDocumentIncompleteMessage,
    vehicleDocumentNotFoundMessage,
    vehicleDocumentRejectSuccessMessage,
    vehicleDocumentReuploadRequestedSuccessMessage,
    vehicleDocumentSummaryFetchMessage,
} from "../../../constants/adminMessage.constant.js";
import { formatDriverVehicleDocumentLog } from "../../../formatters/driver/vehicle/driverVehicleDocument.formatter.js";

const vehicleIdSchema = z.string().min(1, invalidManageVehicleIdMessage);
const normalizeAdminDocumentStatus = (value) => {
    const normalized = String(value || "").toUpperCase().replace(/[\s-]/g, "_");
    if (normalized === "REUPLOADREQUESTED") return "REUPLOAD_REQUESTED";
    return normalized;
};

const isDocumentComplete = (document, config) => {
    if (config.documentNumberRequired && !document.documentNumber) return false;
    if (config.frontImageRequired && !document.frontImageUrl) return false;
    if (config.backImageRequired && !document.backImageUrl) return false;
    if (config.expiryRequired && !document.expiryDate) return false;
    return true;
};

const createAdminAuditLog = async (tx, adminUser, action, entityId, oldValue, newValue) => {
    await writeAdminAuditLog(tx, {
        adminUser,
        module: "MANAGE_VEHICLES",
        action,
        entityId,
        oldValue,
        newValue,
    });
};

const createVehicleApprovalLog = async (tx, {
    driverVehicleId,
    actionBy,
    actionType,
    oldStatus = null,
    newStatus = null,
    remarks = null,
}) => tx.driverVehicleApprovalLog.create({
    data: {
        driverVehicleId,
        actionBy,
        actionType,
        oldStatus,
        newStatus,
        remarks,
    },
});

export const getManageVehicleDocumentsHelper = async (driverVehicleId) => {
    try {
        const parsedId = vehicleIdSchema.safeParse(driverVehicleId);
        if (!parsedId.success) {
            return returnFormatter(false, invalidManageVehicleIdMessage, parsedId.error.issues);
        }

        const vehicleResult = await getDriverVehicleContext(driverVehicleId);
        if (!vehicleResult.status) {
            return returnFormatter(false, manageVehicleNotFoundMessage, null);
        }

        const state = await getDriverVehicleDocumentState(driverVehicleId);
        return returnFormatter(true, vehicleDocumentFetchMessage, {
            driverVehicleId,
            documents: state.items,
        });
    } catch (error) {
        console.error("getManageVehicleDocumentsHelper error :", error);
        return returnFormatter(false, "Failed to fetch vehicle documents", error);
    }
};

export const getManageVehicleDocumentSummaryHelper = async (driverVehicleId) => {
    try {
        const parsedId = vehicleIdSchema.safeParse(driverVehicleId);
        if (!parsedId.success) {
            return returnFormatter(false, invalidManageVehicleIdMessage, parsedId.error.issues);
        }

        const vehicleResult = await getDriverVehicleContext(driverVehicleId);
        if (!vehicleResult.status) {
            return returnFormatter(false, manageVehicleNotFoundMessage, null);
        }

        const state = await getDriverVehicleDocumentState(driverVehicleId);
        return returnFormatter(true, vehicleDocumentSummaryFetchMessage, {
            driverVehicleId,
            ...state.summary,
        });
    } catch (error) {
        console.error("getManageVehicleDocumentSummaryHelper error :", error);
        return returnFormatter(false, "Failed to fetch vehicle document summary", error);
    }
};

export const getManageVehicleDocumentByIdHelper = async (documentId) => {
    try {
        const documentResult = await getDriverVehicleComplianceDocumentById(documentId);
        if (!documentResult.status) return documentResult;

        return returnFormatter(true, vehicleDocumentFetchMessage, {
            ...documentResult.data,
            logs: documentResult.data.reviewLogs.map(formatDriverVehicleDocumentLog),
        });
    } catch (error) {
        console.error("getManageVehicleDocumentByIdHelper error :", error);
        return returnFormatter(false, "Failed to fetch vehicle document", error);
    }
};

const updateVehicleDocumentStatus = async ({
    documentId,
    adminUser,
    newStatus,
    remarks = null,
    action,
}) => {
    const documentResult = await getDriverVehicleComplianceDocumentById(documentId);
    if (!documentResult.status) return documentResult;

    const document = documentResult.data;
    const currentStatus = normalizeAdminDocumentStatus(document.status);

    if (!isDocumentComplete(document, document.documentConfig)) {
        return returnFormatter(false, vehicleDocumentIncompleteMessage, null);
    }

    if (newStatus === "APPROVED" && currentStatus === "APPROVED") {
        return returnFormatter(false, vehicleDocumentAlreadyApprovedMessage, null);
    }

    if (newStatus === "REJECTED" && currentStatus === "REJECTED") {
        return returnFormatter(false, vehicleDocumentAlreadyRejectedMessage, null);
    }

    const updatedDocument = await prisma.$transaction(async (tx) => {
        const saved = await tx.driverVehicleComplianceDocument.update({
            where: { driverVehicleDocumentId: documentId },
            data: {
                status: newStatus,
                reviewedBy: adminUser?.uid || null,
                reviewedAt: new Date(),
                rejectionReason: newStatus === "APPROVED" ? null : remarks,
            },
        });

        await createDriverVehicleDocumentReviewLog(tx, {
            driverVehicleDocumentId: saved.driverVehicleDocumentId,
            oldStatus: currentStatus,
            newStatus,
            actionBy: adminUser?.uid || null,
            remarks,
        });

        await createAdminAuditLog(tx, adminUser, action, documentId, document, {
            status: newStatus,
            remarks,
        });

        // If compliance document is approved, verify vehicle activation state and activate if not already active
        if (newStatus === "APPROVED" && document.driverVehicleId) {
            const dv = await tx.driverVehicle.findUnique({
                where: { driverVehicleId: document.driverVehicleId },
            });

            if (dv) {
                const isAlreadyFullyActive =
                    dv.approvalStatus === "APPROVED" &&
                    dv.operationalStatus === "ACTIVE" &&
                    dv.isActiveForRide === true &&
                    dv.isDefault === true &&
                    dv.isOnlineEligible === true;

                if (!isAlreadyFullyActive) {
                    await tx.driverVehicle.update({
                        where: { driverVehicleId: dv.driverVehicleId },
                        data: {
                            approvalStatus: "APPROVED",
                            operationalStatus: "ACTIVE",
                            isActiveForRide: true,
                            isDefault: true,
                            isOnlineEligible: true,
                            approvedBy: adminUser?.uid || "ADMIN",
                            approvedAt: new Date(),
                            rejectionReason: null,
                        },
                    });

                    await createVehicleApprovalLog(tx, {
                        driverVehicleId: dv.driverVehicleId,
                        actionBy: adminUser?.uid || "ADMIN",
                        actionType: "APPROVED",
                        oldStatus: dv.approvalStatus,
                        newStatus: "APPROVED",
                        remarks: "Auto-activated on vehicle compliance document approval",
                    });
                }

                if (dv.driverId) {
                    const driver = await tx.driverProfile.findUnique({
                        where: { driverId: dv.driverId },
                        select: { vehicleId: true },
                    });
                    if (driver && driver.vehicleId !== dv.driverVehicleId) {
                        await tx.driverProfile.update({
                            where: { driverId: dv.driverId },
                            data: { vehicleId: dv.driverVehicleId },
                        });
                    }
                }
            }
        }

        return saved;
    });

    return returnFormatter(true, "Vehicle document status updated successfully", updatedDocument);
};

export const approveManageVehicleDocumentHelper = async (documentId, body, adminUser) => {
    try {
        const result = await updateVehicleDocumentStatus({
            documentId,
            adminUser,
            newStatus: "APPROVED",
            remarks: body?.remarks || null,
            action: "APPROVE_VEHICLE_DOCUMENT",
        });

        if (!result.status) return result;

        return returnFormatter(true, vehicleDocumentApproveSuccessMessage, {
            documentId: result.data.driverVehicleDocumentId,
            status: result.data.status,
            reviewedAt: result.data.reviewedAt,
        });
    } catch (error) {
        console.error("approveManageVehicleDocumentHelper error :", error);
        return returnFormatter(false, "Failed to approve vehicle document", error);
    }
};

export const rejectManageVehicleDocumentHelper = async (documentId, body, adminUser) => {
    try {
        const reason = body?.reason?.trim();
        if (!reason) {
            return returnFormatter(false, rejectionReasonRequiredMessage, null);
        }

        const result = await updateVehicleDocumentStatus({
            documentId,
            adminUser,
            newStatus: "REJECTED",
            remarks: reason,
            action: "REJECT_VEHICLE_DOCUMENT",
        });

        if (!result.status) return result;

        return returnFormatter(true, vehicleDocumentRejectSuccessMessage, {
            documentId: result.data.driverVehicleDocumentId,
            status: result.data.status,
            rejectionReason: result.data.rejectionReason,
            reviewedAt: result.data.reviewedAt,
        });
    } catch (error) {
        console.error("rejectManageVehicleDocumentHelper error :", error);
        return returnFormatter(false, "Failed to reject vehicle document", error);
    }
};

export const requestReuploadManageVehicleDocumentHelper = async (documentId, body, adminUser) => {
    try {
        const reason = body?.reason?.trim();
        if (!reason) {
            return returnFormatter(false, rejectionReasonRequiredMessage, null);
        }

        const result = await updateVehicleDocumentStatus({
            documentId,
            adminUser,
            newStatus: "REUPLOAD_REQUESTED",
            remarks: reason,
            action: "REQUEST_REUPLOAD_VEHICLE_DOCUMENT",
        });

        if (!result.status) return result;

        return returnFormatter(true, vehicleDocumentReuploadRequestedSuccessMessage, {
            documentId: result.data.driverVehicleDocumentId,
            status: result.data.status,
            rejectionReason: result.data.rejectionReason,
            reviewedAt: result.data.reviewedAt,
        });
    } catch (error) {
        console.error("requestReuploadManageVehicleDocumentHelper error :", error);
        return returnFormatter(false, "Failed to request vehicle document reupload", error);
    }
};

export const getManageVehicleDocumentLogsHelper = async (documentId) => {
    try {
        const documentResult = await getDriverVehicleComplianceDocumentById(documentId);
        if (!documentResult.status) return documentResult;

        return returnFormatter(
            true,
            vehicleDocumentFetchMessage,
            documentResult.data.reviewLogs.map(formatDriverVehicleDocumentLog),
        );
    } catch (error) {
        console.error("getManageVehicleDocumentLogsHelper error :", error);
        return returnFormatter(false, "Failed to fetch vehicle document logs", error);
    }
};

export const approveManageVehicleHelper = async (body, adminUser) => {
    try {
        const parsedId = vehicleIdSchema.safeParse(body?.id);
        if (!parsedId.success) {
            return returnFormatter(false, invalidManageVehicleIdMessage, parsedId.error.issues);
        }

        const vehicleResult = await getDriverVehicleContext(body.id);
        if (!vehicleResult.status) {
            return returnFormatter(false, manageVehicleNotFoundMessage, null);
        }

        const vehicle = vehicleResult.data;
        const state = await getDriverVehicleDocumentState(body.id);
        if (!state.summary.allRequiredApproved) {
            return returnFormatter(false, vehicleApprovalDocumentsPendingMessage, state.summary);
        }

        const updatedVehicle = await prisma.$transaction(async (tx) => {
            const saved = await tx.driverVehicle.update({
                where: { driverVehicleId: body.id },
                data: {
                    approvalStatus: "APPROVED",
                    rejectionReason: null,
                    approvedBy: adminUser?.uid || null,
                    approvedAt: new Date(),
                    isOnlineEligible: true,
                    operationalStatus: "ACTIVE",
                },
            });

            await createVehicleApprovalLog(tx, {
                driverVehicleId: body.id,
                actionBy: adminUser?.uid || "SYSTEM",
                actionType: "APPROVED",
                oldStatus: vehicle.approvalStatus,
                newStatus: "APPROVED",
                remarks: body?.remarks || "Vehicle approved by admin",
            });

            await createAdminAuditLog(tx, adminUser, "APPROVE_VEHICLE", body.id, vehicle, {
                approvalStatus: "APPROVED",
            });

            return saved;
        });

        return returnFormatter(true, manageVehicleApproveSuccessMessage, updatedVehicle);
    } catch (error) {
        console.error("approveManageVehicleHelper error :", error);
        return returnFormatter(false, "Failed to approve vehicle", error);
    }
};

export const rejectManageVehicleHelper = async (body, adminUser) => {
    try {
        const parsedId = vehicleIdSchema.safeParse(body?.id);
        if (!parsedId.success) {
            return returnFormatter(false, invalidManageVehicleIdMessage, parsedId.error.issues);
        }

        const reason = body?.reason?.trim();
        if (!reason) {
            return returnFormatter(false, rejectionReasonRequiredMessage, null);
        }

        const vehicleResult = await getDriverVehicleContext(body.id);
        if (!vehicleResult.status) {
            return returnFormatter(false, manageVehicleNotFoundMessage, null);
        }

        const vehicle = vehicleResult.data;

        const updatedVehicle = await prisma.$transaction(async (tx) => {
            const saved = await tx.driverVehicle.update({
                where: { driverVehicleId: body.id },
                data: {
                    approvalStatus: "REJECTED",
                    rejectionReason: reason,
                    isOnlineEligible: false,
                    isActiveForRide: false,
                },
            });

            await createVehicleApprovalLog(tx, {
                driverVehicleId: body.id,
                actionBy: adminUser?.uid || "SYSTEM",
                actionType: "REJECTED",
                oldStatus: vehicle.approvalStatus,
                newStatus: "REJECTED",
                remarks: reason,
            });

            await createAdminAuditLog(tx, adminUser, "REJECT_VEHICLE", body.id, vehicle, {
                approvalStatus: "REJECTED",
                rejectionReason: reason,
            });

            return saved;
        });

        return returnFormatter(true, manageVehicleRejectSuccessMessage, updatedVehicle);
    } catch (error) {
        console.error("rejectManageVehicleHelper error :", error);
        return returnFormatter(false, "Failed to reject vehicle", error);
    }
};
