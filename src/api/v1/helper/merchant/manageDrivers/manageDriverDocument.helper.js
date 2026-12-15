import prisma from "../../../config/db.js";
import { Role } from "@prisma/client";
import { returnFormatter } from "../../../formatters/common.formatter.js";
import { sendPushNotification } from "../../../services/pushNotification.service.js";
import {
    createMerchantDocumentReviewLog,
    getMerchantDocumentById,
    getMerchantDocumentState,
    resolveDriverDocumentApprovalCutoff,
} from "../../common/document/merchantDocumentRules.helper.js";
import { writeMerchantAuditLog } from "../audit/merchantAudit.helper.js";
import {
    driverDocumentAlreadyApprovedMessage,
    driverDocumentAlreadyRejectedMessage,
    driverDocumentApproveSuccessMessage,
    driverDocumentFetchMessage,
    driverDocumentIncompleteMessage,
    driverDocumentNotFoundMessage,
    driverDocumentRejectSuccessMessage,
    driverDocumentReuploadRequestedSuccessMessage,
    driverDocumentSummaryFetchMessage,
    rejectionReasonRequiredMessage,
} from "../../../constants/adminMessage.constant.js";
import { validateDriverContext } from "../../driver/common/driverContext.helper.js";
import { formatMerchantDocumentLog } from "../../../formatters/merchant/document/merchantDocument.formatter.js";

const isDocumentComplete = (document, config) => {
    if (config.documentNumberRequired && !document.documentNumber) return false;
    if (config.frontImageRequired && !document.frontImageUrl) return false;
    if (config.backImageRequired && !document.backImageUrl) return false;
    if (config.expiryRequired && !document.expiryDate) return false;
    return true;
};

const createAdminAuditLog = async (tx, adminUser, action, entityId, oldValue, newValue) => {
    const performedBy = typeof adminUser === 'string' ? adminUser : adminUser?.uid || null;
    const merchantId = adminUser?.merchantId || null;

    await writeMerchantAuditLog(tx, {
        merchantId,
        action,
        entityId,
        oldValue,
        newValue,
        performedBy,
    });
};

const resolveAdminUserId = (adminUser) => adminUser?.uid || null;

const normalizeDocumentStatus = (value) => String(value || "").toUpperCase();
const normalizeDocumentResult = (result) => {
    if (!result.status && String(result.message || "").startsWith("Driver document not found")) {
        return returnFormatter(false, driverDocumentNotFoundMessage, null);
    }

    return result;
};

const validateMerchantDriverContext = async (driverId, merchantId) => {
    if (!merchantId) {
        return returnFormatter(false, "Invalid merchant token.", null);
    }

    const validation = await validateDriverContext(driverId);
    if (!validation.status) return validation;

    const driver = await prisma.driverProfile.findUnique({
        where: { driverId },
        include: {
            user: {
                select: {
                    merchantId: true,
                },
            },
        },
    });

    if (!driver || driver.user?.merchantId !== merchantId) {
        return returnFormatter(false, driverDocumentNotFoundMessage, null);
    }

    return returnFormatter(true, "Driver validated successfully.", driver);
};

export { resolveDriverDocumentApprovalCutoff };

export const deriveManageDriverStatus = (driver, documentSummary) => {
    if (driver?.isBlockedByAdmin) {
        return "blocked";
    }

    if (driver?.status === "SUSPENDED" || driver?.onboardingStatus === "REJECTED") {
        return "rejected";
    }

    if (documentSummary?.overallStatus === "REJECTED") {
        return "rejected";
    }

    if (
        driver?.status === "ACTIVE" &&
        driver?.onboardingStatus === "COMPLETED"
    ) {
        return "approved";
    }

    return "pending";
};

export const getBatchDriverDocumentSummaries = async (driverIds = [], tx = prisma) => {
    const uniqueDriverIds = [...new Set(driverIds.filter(Boolean))];
    const summaryMap = new Map();
    const [drivers, driverVehicles] = await Promise.all([
        tx.driverProfile.findMany({
            where: {
                driverId: {
                    in: uniqueDriverIds,
                },
            },
            include: {
                user: {
                    select: {
                        merchantId: true,
                    },
                },
            },
        }),
        tx.driverVehicle.findMany({
            where: {
                driverId: {
                    in: uniqueDriverIds,
                },
            },
            select: {
                driverVehicleId: true,
                driverId: true,
                vehicleCategoryId: true,
            },
            orderBy: [
                { isDefault: "desc" },
                { createdAt: "desc" },
            ],
        }),
    ]);

    const vehicleMap = new Map();
    for (const v of driverVehicles) {
        if (!vehicleMap.has(v.driverId)) {
            vehicleMap.set(v.driverId, []);
        }
        vehicleMap.get(v.driverId).push(v);
    }

    await Promise.all(
        drivers.map(async (driver) => {
            const merchantId = driver.user?.merchantId || null;
            const approvedAt = resolveDriverDocumentApprovalCutoff(driver);
            const driverState = await getMerchantDocumentState({
                merchantId,
                ownerId: driver.driverId,
                targetType: "DRIVER",
                tx,
                approvedAt,
            });

            const vehicles = vehicleMap.get(driver.driverId) || [];
            const vehicleStates = await Promise.all(
                vehicles.map((v) =>
                    getMerchantDocumentState({
                        merchantId,
                        ownerId: v.driverVehicleId,
                        targetType: "VEHICLE",
                        tx,
                        filters: {
                            vehicleCategoryId: v.vehicleCategoryId,
                        },
                        approvedAt,
                    })
                )
            );

            const aggregatedSummary = {
                overallStatus: "APPROVED",
                totalRequired: driverState.summary?.totalRequired || 0,
                uploadedRequired: driverState.summary?.uploadedRequired || 0,
                approvedRequired: driverState.summary?.approvedRequired || 0,
                pendingRequired: driverState.summary?.pendingRequired || 0,
                rejectedRequired: driverState.summary?.rejectedRequired || 0,
                missingRequired: driverState.summary?.missingRequired || 0,
                allRequiredUploaded: Boolean(driverState.summary?.allRequiredUploaded),
                allRequiredApproved: Boolean(driverState.summary?.allRequiredApproved),
                blockingDocuments: [...(driverState.summary?.blockingDocuments || [])],
            };

            for (const vState of vehicleStates) {
                if (!vState?.summary) continue;
                aggregatedSummary.totalRequired += vState.summary.totalRequired || 0;
                aggregatedSummary.uploadedRequired += vState.summary.uploadedRequired || 0;
                aggregatedSummary.approvedRequired += vState.summary.approvedRequired || 0;
                aggregatedSummary.pendingRequired += vState.summary.pendingRequired || 0;
                aggregatedSummary.rejectedRequired += vState.summary.rejectedRequired || 0;
                aggregatedSummary.missingRequired += vState.summary.missingRequired || 0;
                aggregatedSummary.allRequiredUploaded =
                    aggregatedSummary.allRequiredUploaded && Boolean(vState.summary.allRequiredUploaded);
                aggregatedSummary.allRequiredApproved =
                    aggregatedSummary.allRequiredApproved && Boolean(vState.summary.allRequiredApproved);
                if (Array.isArray(vState.summary.blockingDocuments)) {
                    aggregatedSummary.blockingDocuments.push(...vState.summary.blockingDocuments);
                }
            }

            if (aggregatedSummary.rejectedRequired > 0) {
                aggregatedSummary.overallStatus = "REJECTED";
            } else if (aggregatedSummary.allRequiredApproved && aggregatedSummary.totalRequired > 0) {
                aggregatedSummary.overallStatus = "APPROVED";
            } else if (aggregatedSummary.allRequiredUploaded && aggregatedSummary.totalRequired > 0) {
                aggregatedSummary.overallStatus = "PENDING";
            } else if (aggregatedSummary.uploadedRequired > 0) {
                aggregatedSummary.overallStatus = "PENDING";
            } else {
                aggregatedSummary.overallStatus = aggregatedSummary.totalRequired === 0 ? "APPROVED" : "PENDING";
            }

            summaryMap.set(driver.driverId, aggregatedSummary);
        })
    );

    return summaryMap;
};

export const getManageDriverDocumentsHelper = async (driverId, merchantId = null) => {
    try {
        const validation = await validateMerchantDriverContext(driverId, merchantId);
        if (!validation.status) return validation;

        const effectiveMerchantId = merchantId || validation.data.user?.merchantId || null;
        const approvedAt = resolveDriverDocumentApprovalCutoff(validation.data);

        const [driverState, driverVehicles] = await Promise.all([
            getMerchantDocumentState({
                merchantId: effectiveMerchantId,
                ownerId: driverId,
                targetType: "DRIVER",
                approvedAt,
            }),
            prisma.driverVehicle.findMany({
                where: { driverId },
                include: {
                    vehicleCategory: true,
                },
                orderBy: [
                    { isDefault: "desc" },
                    { createdAt: "desc" },
                ],
            }),
        ]);

        const vehicleDocItems = [];
        for (const vehicle of driverVehicles) {
            const vState = await getMerchantDocumentState({
                merchantId: effectiveMerchantId,
                ownerId: vehicle.driverVehicleId,
                targetType: "VEHICLE",
                filters: {
                    vehicleCategoryId: vehicle.vehicleCategoryId,
                },
                approvedAt,
            });
            if (vState && Array.isArray(vState.items)) {
                vehicleDocItems.push(
                    ...vState.items.map((item) => ({
                        ...item,
                        vehicleId: vehicle.driverVehicleId,
                        vehicleNumber: vehicle.vehicleNumber,
                    }))
                );
            }
        }

        const allItems = [...(driverState.items || []), ...vehicleDocItems];

        return returnFormatter(true, driverDocumentFetchMessage, {
            driverId,
            items: allItems,
            personalDocuments: driverState.items || [],
            vehicleDocuments: vehicleDocItems,
        });
    } catch (error) {
        console.error("getManageDriverDocumentsHelper error :", error);
        return returnFormatter(false, "Failed to fetch driver documents", error);
    }
};

export const getManageDriverDocumentSummaryHelper = async (driverId, merchantId = null) => {
    try {
        const validation = await validateMerchantDriverContext(driverId, merchantId);
        if (!validation.status) return validation;

        const effectiveMerchantId = merchantId || validation.data.user?.merchantId || null;
        const approvedAt = resolveDriverDocumentApprovalCutoff(validation.data);

        const [driverState, driverVehicles] = await Promise.all([
            getMerchantDocumentState({
                merchantId: effectiveMerchantId,
                ownerId: driverId,
                targetType: "DRIVER",
                approvedAt,
            }),
            prisma.driverVehicle.findMany({
                where: { driverId },
                include: {
                    vehicleCategory: true,
                },
                orderBy: [
                    { isDefault: "desc" },
                    { createdAt: "desc" },
                ],
            }),
        ]);

        const vehicleDocStates = [];
        for (const vehicle of driverVehicles) {
            const vState = await getMerchantDocumentState({
                merchantId: effectiveMerchantId,
                ownerId: vehicle.driverVehicleId,
                targetType: "VEHICLE",
                filters: {
                    vehicleCategoryId: vehicle.vehicleCategoryId,
                },
                approvedAt,
            });
            if (vState) {
                vehicleDocStates.push(vState);
            }
        }

        const aggregatedSummary = {
            overallStatus: "APPROVED",
            totalRequired: driverState.summary?.totalRequired || 0,
            uploadedRequired: driverState.summary?.uploadedRequired || 0,
            approvedRequired: driverState.summary?.approvedRequired || 0,
            pendingRequired: driverState.summary?.pendingRequired || 0,
            rejectedRequired: driverState.summary?.rejectedRequired || 0,
            missingRequired: driverState.summary?.missingRequired || 0,
            allRequiredUploaded: Boolean(driverState.summary?.allRequiredUploaded),
            allRequiredApproved: Boolean(driverState.summary?.allRequiredApproved),
            blockingDocuments: [...(driverState.summary?.blockingDocuments || [])],
        };

        for (const vState of vehicleDocStates) {
            if (!vState?.summary) continue;
            aggregatedSummary.totalRequired += vState.summary.totalRequired || 0;
            aggregatedSummary.uploadedRequired += vState.summary.uploadedRequired || 0;
            aggregatedSummary.approvedRequired += vState.summary.approvedRequired || 0;
            aggregatedSummary.pendingRequired += vState.summary.pendingRequired || 0;
            aggregatedSummary.rejectedRequired += vState.summary.rejectedRequired || 0;
            aggregatedSummary.missingRequired += vState.summary.missingRequired || 0;
            aggregatedSummary.allRequiredUploaded =
                aggregatedSummary.allRequiredUploaded && Boolean(vState.summary.allRequiredUploaded);
            aggregatedSummary.allRequiredApproved =
                aggregatedSummary.allRequiredApproved && Boolean(vState.summary.allRequiredApproved);
            if (Array.isArray(vState.summary.blockingDocuments)) {
                aggregatedSummary.blockingDocuments.push(...vState.summary.blockingDocuments);
            }
        }

        if (aggregatedSummary.rejectedRequired > 0) {
            aggregatedSummary.overallStatus = "REJECTED";
        } else if (aggregatedSummary.allRequiredApproved && aggregatedSummary.totalRequired > 0) {
            aggregatedSummary.overallStatus = "APPROVED";
        } else if (aggregatedSummary.allRequiredUploaded && aggregatedSummary.totalRequired > 0) {
            aggregatedSummary.overallStatus = "PENDING";
        } else if (aggregatedSummary.uploadedRequired > 0) {
            aggregatedSummary.overallStatus = "PENDING";
        } else {
            aggregatedSummary.overallStatus = aggregatedSummary.totalRequired === 0 ? "APPROVED" : "PENDING";
        }

        return returnFormatter(true, driverDocumentSummaryFetchMessage, {
            driverId,
            ...aggregatedSummary,
        });
    } catch (error) {
        console.error("getManageDriverDocumentSummaryHelper error :", error);
        return returnFormatter(false, "Failed to fetch driver document summary", error);
    }
};

export const getManageDriverDocumentByIdHelper = async (documentId, merchantId = null) => {
    try {
        let documentResult = normalizeDocumentResult(await getMerchantDocumentById("DRIVER", documentId));
        if (!documentResult.status) {
            documentResult = normalizeDocumentResult(await getMerchantDocumentById("VEHICLE", documentId));
        }
        if (!documentResult.status) return documentResult;

        if (documentResult.data.merchantId !== merchantId) {
            return returnFormatter(false, driverDocumentNotFoundMessage, null);
        }

        return returnFormatter(true, driverDocumentFetchMessage, {
            ...documentResult.data,
            logs: documentResult.data.reviewLogs.map(formatMerchantDocumentLog),
        });
    } catch (error) {
        console.error("getManageDriverDocumentByIdHelper error :", error);
        return returnFormatter(false, "Failed to fetch driver document", error);
    }
};

const updateDriverDocumentStatus = async ({
    documentId,
    merchantId,
    adminUser,
    newStatus,
    remarks = null,
    action,
}) => {
    let targetType = "DRIVER";
    let documentResult = normalizeDocumentResult(await getMerchantDocumentById("DRIVER", documentId));
    if (!documentResult.status) {
        documentResult = normalizeDocumentResult(await getMerchantDocumentById("VEHICLE", documentId));
        if (documentResult.status) {
            targetType = "VEHICLE";
        }
    }
    if (!documentResult.status) return documentResult;

    const document = documentResult.data;
    if (document.merchantId !== merchantId) {
        return returnFormatter(false, driverDocumentNotFoundMessage, null);
    }

    if (!isDocumentComplete(document, document.ruleItem)) {
        return returnFormatter(false, driverDocumentIncompleteMessage, null);
    }

    if (newStatus === "APPROVED" && normalizeDocumentStatus(document.status) === "APPROVED") {
        return returnFormatter(false, driverDocumentAlreadyApprovedMessage, null);
    }

    if (newStatus === "REJECTED" && normalizeDocumentStatus(document.status) === "REJECTED") {
        return returnFormatter(false, driverDocumentAlreadyRejectedMessage, null);
    }

    const updatedDocument = await prisma.$transaction(async (tx) => {
        const saved = targetType === "DRIVER"
            ? await tx.merchantDriverDocument.update({
                where: { documentId },
                data: {
                    status: newStatus,
                    reviewedBy: resolveAdminUserId(adminUser),
                    reviewedAt: new Date(),
                    rejectionReason: newStatus === "APPROVED" ? null : remarks,
                },
            })
            : await tx.merchantVehicleDocument.update({
                where: { documentId },
                data: {
                    status: newStatus,
                    reviewedBy: resolveAdminUserId(adminUser),
                    reviewedAt: new Date(),
                    rejectionReason: newStatus === "APPROVED" ? null : remarks,
                },
            });

        // During document approval of vehicle, ensure vehicle is activated across all keys
        if (targetType === "VEHICLE" && newStatus === "APPROVED" && document.vehicleId) {
            const targetVehicleId = document.vehicleId;
            const dv = await tx.driverVehicle.findFirst({
                where: {
                    OR: [
                        { driverVehicleId: targetVehicleId },
                        { vehicleNumber: targetVehicleId },
                    ],
                },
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
                            approvedBy: resolveAdminUserId(adminUser) || "MERCHANT",
                            approvedAt: new Date(),
                            rejectionReason: null,
                        },
                    });

                    await tx.driverVehicleApprovalLog.create({
                        data: {
                            driverVehicleId: dv.driverVehicleId,
                            actionBy: resolveAdminUserId(adminUser) || "MERCHANT",
                            actionType: "APPROVED",
                            oldStatus: dv.approvalStatus,
                            newStatus: "APPROVED",
                            remarks: "Auto-activated on vehicle document approval",
                        },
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

            await tx.vehicle.updateMany({
                where: { vehicleId: targetVehicleId },
                data: {
                    verified: true,
                    isActive: true,
                },
            }).catch(() => null);
        }

        await createMerchantDocumentReviewLog(tx, targetType, {
            documentId: saved.documentId,
            oldStatus: document.status,
            newStatus,
            actionBy: resolveAdminUserId(adminUser),
            remarks,
        });

        await createAdminAuditLog(tx, adminUser, action, documentId, document, {
            status: newStatus,
            remarks,
        });

        return saved;
    });

    const targetDriverId = document.driverId || updatedDocument.driverId;
    if (targetDriverId) {
        const isApproved = newStatus === "APPROVED";
        const docName = document.documentType || document.name || "Driver Document";
        const notifTitle = isApproved ? "Document Approved" : "Document Review Update";
        const notifBody = isApproved
            ? `Your ${docName} has been approved.`
            : `Your ${docName} status: ${newStatus}. ${remarks || ''}`.trim();

        console.log(`[NotificationTrigger: DocumentReview] Sending push to driver ${targetDriverId} | Status: ${newStatus} | Doc: ${docName}`);
        sendPushNotification(
            targetDriverId,
            Role.DRIVER,
            notifTitle,
            notifBody,
            {
                type: "DOCUMENT_STATUS_UPDATE",
                documentId,
                status: newStatus,
            }
        ).then((res) => {
            console.log(`[NotificationTrigger: DocumentReview] Push dispatch for driver ${targetDriverId}:`, res?.sent ? 'SENT' : `NOT_SENT (${res?.reason || res?.error})`);
        }).catch((err) => {
            console.error(`[NotificationTrigger: DocumentReview] Error sending to driver ${targetDriverId}:`, err?.message);
        });
    }

    return returnFormatter(true, "Driver document status updated successfully", updatedDocument);
};

export const approveManageDriverDocumentHelper = async (documentId, body, adminUser, merchantId = null) => {
    try {
        const result = await updateDriverDocumentStatus({
            documentId,
            merchantId,
            adminUser,
            newStatus: "APPROVED",
            remarks: body?.remarks || null,
            action: "APPROVE_DRIVER_DOCUMENT",
        });

        if (!result.status) return result;

        return returnFormatter(true, driverDocumentApproveSuccessMessage, {
            documentId: result.data.documentId,
            status: result.data.status,
            reviewedAt: result.data.reviewedAt,
        });
    } catch (error) {
        console.error("approveManageDriverDocumentHelper error :", error);
        return returnFormatter(false, "Failed to approve driver document", error);
    }
};

export const rejectManageDriverDocumentHelper = async (documentId, body, adminUser, merchantId = null) => {
    try {
        const reason = body?.reason?.trim();
        if (!reason) {
            return returnFormatter(false, rejectionReasonRequiredMessage, null);
        }

        const result = await updateDriverDocumentStatus({
            documentId,
            merchantId,
            adminUser,
            newStatus: "REJECTED",
            remarks: reason,
            action: "REJECT_DRIVER_DOCUMENT",
        });

        if (!result.status) return result;

        return returnFormatter(true, driverDocumentRejectSuccessMessage, {
            documentId: result.data.documentId,
            status: result.data.status,
            rejectionReason: result.data.rejectionReason,
            reviewedAt: result.data.reviewedAt,
        });
    } catch (error) {
        console.error("rejectManageDriverDocumentHelper error :", error);
        return returnFormatter(false, "Failed to reject driver document", error);
    }
};

export const requestReuploadManageDriverDocumentHelper = async (documentId, body, adminUser, merchantId = null) => {
    try {
        const reason = body?.reason?.trim();
        if (!reason) {
            return returnFormatter(false, rejectionReasonRequiredMessage, null);
        }

        const result = await updateDriverDocumentStatus({
            documentId,
            merchantId,
            adminUser,
            newStatus: "REUPLOAD_REQUESTED",
            remarks: reason,
            action: "REQUEST_REUPLOAD_DRIVER_DOCUMENT",
        });

        if (!result.status) return result;

        return returnFormatter(true, driverDocumentReuploadRequestedSuccessMessage, {
            documentId: result.data.documentId,
            status: result.data.status,
            rejectionReason: result.data.rejectionReason,
            reviewedAt: result.data.reviewedAt,
        });
    } catch (error) {
        console.error("requestReuploadManageDriverDocumentHelper error :", error);
        return returnFormatter(false, "Failed to request driver document reupload", error);
    }
};

export const getManageDriverDocumentLogsHelper = async (documentId, merchantId = null) => {
    try {
        const documentResult = normalizeDocumentResult(await getMerchantDocumentById("DRIVER", documentId));
        if (!documentResult.status) return documentResult;

        if (documentResult.data.merchantId !== merchantId) {
            return returnFormatter(false, driverDocumentNotFoundMessage, null);
        }

        const rows = documentResult.data.reviewLogs.map(formatMerchantDocumentLog);
        return returnFormatter(true, driverDocumentFetchMessage, {
            rows,
            items: rows,
        });
    } catch (error) {
        console.error("getManageDriverDocumentLogsHelper error :", error);
        return returnFormatter(false, "Failed to fetch driver document logs", error);
    }
};
