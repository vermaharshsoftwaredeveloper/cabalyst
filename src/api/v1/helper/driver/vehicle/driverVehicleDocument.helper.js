import prisma from "../../../config/db.js";
import { returnFormatter } from "../../../formatters/common.formatter.js";
import {
    createDriverVehicleDocumentReviewLog,
    getActiveVehicleDocumentConfigs,
    getDriverVehicleComplianceDocumentById,
    getDriverVehicleContext,
    getDriverVehicleDocumentState,
    getVehicleDocumentConfigById,
    validateDriverVehicleDocumentPayloadAgainstConfig,
} from "../../common/document/driverVehicleDocumentRules.helper.js";
import {
    createMerchantDocumentReviewLog,
    getMerchantDocumentById,
    getMerchantDocumentRuleItemById,
    getMerchantDocumentState,
    resolveDriverDocumentApprovalCutoff,
    validateMerchantDocumentPayloadAgainstRule,
} from "../../common/document/merchantDocumentRules.helper.js";
import {
    driverAuthenticationRequiredMessage,
    driverIdRequiredMessage,
    driverVehicleDocumentConfigsFetchedSuccessfullyMessage,
    driverVehicleDocumentLogsFetchedSuccessfullyMessage,
    driverVehicleDocumentNotFoundMessage,
    driverVehicleDocumentResubmittedSuccessfullyMessage,
    driverVehicleDocumentResubmitNotAllowedMessage,
    driverVehicleDocumentSavedSuccessfullyMessage,
    driverVehicleDocumentSummaryFetchedSuccessfullyMessage,
    driverVehicleDocumentsFetchedSuccessfullyMessage,
    failedToManageDriverVehicleDocumentsMessage,
    driverVehicleNotFoundMessage,
} from "../../../constants/driverMessage.constant.js";
import { resolveDriverId, validateDriverContext } from "../common/driverContext.helper.js";
import { getDriverOnboardingStateHelper } from "../driverProfile/driverOnboarding.helper.js";
import { documentConfigResponseFormatter } from "../../../formatters/admin/document/document.formatter.js";
import {
    formatDriverVehicleDocumentLog,
    normalizeDriverVehicleDocumentPayload,
} from "../../../formatters/driver/vehicle/driverVehicleDocument.formatter.js";
import {
    formatMerchantDocumentLog,
    normalizeMerchantDocumentPayload,
} from "../../../formatters/merchant/document/merchantDocument.formatter.js";
import { syncDriverRejectionResolution } from "../document/driverDocument.helper.js";

const getDriverId = (user) => resolveDriverId(user);
const normalizeDocumentStatus = (value) => String(value || "").toUpperCase();
const normalizeNullableDocumentStatus = (value) => (value ? normalizeDocumentStatus(value) : null);

const validateAuthenticatedDriver = async (user) => {
    if (!user) {
        return returnFormatter(false, driverAuthenticationRequiredMessage, null);
    }

    const driverId = getDriverId(user);
    if (!driverId) {
        return returnFormatter(false, driverIdRequiredMessage, null);
    }

    const validation = await validateDriverContext(driverId);
    if (!validation.status) return validation;

    const merchantId = user.merchantId || validation.data?.user?.merchantId || validation.data?.merchantId;
    if (!merchantId) {
        return returnFormatter(false, "Driver is not linked to a merchant.", null);
    }

    return returnFormatter(true, "Driver validated successfully.", {
        driverId,
        merchantId,
        driver: validation.data,
    });
};

const validateDriverVehicleOwnership = async (driverId, driverVehicleId) => {
    if (!driverVehicleId) {
        return returnFormatter(false, "Driver vehicle ID is required.", null);
    }

    const vehicleResult = await getDriverVehicleContext(driverVehicleId);
    if (vehicleResult.status && vehicleResult.data.driverId === driverId) {
        return vehicleResult;
    }

    // Check if vehicle exists in Vehicle table (e.g. merchant-managed or assigned vehicle)
    const assignedVehicle = await prisma.vehicle.findFirst({
        where: {
            vehicleId: driverVehicleId,
            driverProfile: { driverId },
        },
    }).catch(() => null);

    if (assignedVehicle) {
        return returnFormatter(true, "Vehicle validated successfully.", {
            driverVehicleId: assignedVehicle.vehicleId,
            driverId,
            vehicle: assignedVehicle,
        });
    }

    if (!vehicleResult.status) {
        return vehicleResult.message === "Driver vehicle not found."
            ? returnFormatter(false, driverVehicleNotFoundMessage, null)
            : vehicleResult;
    }

    if (vehicleResult.data.driverId !== driverId) {
        return returnFormatter(false, driverVehicleNotFoundMessage, null);
    }

    return vehicleResult;
};

export const getDriverVehicleDocumentConfigsHelper = async (user, query = {}) => {
    try {
        const validation = await validateAuthenticatedDriver(user);
        if (!validation.status) return validation;

        const merchantId = validation.data.merchantId;
        const driverId = validation.data.driverId;
        const approvedAt = resolveDriverDocumentApprovalCutoff(validation.data.driver);

        // Resolve vehicleId / vehicleCategoryId if available
        let vehicleId = query?.driverVehicleId || query?.vehicleId || validation.data.driver?.vehicleId || null;
        let vehicleCategoryId = query?.vehicleCategoryId || null;

        if (!vehicleId && driverId) {
            const dv = await prisma.driverVehicle.findFirst({
                where: { driverId },
                select: { driverVehicleId: true, vehicleCategoryId: true },
                orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }],
            }).catch(() => null);

            if (dv) {
                vehicleId = dv.driverVehicleId;
                vehicleCategoryId = vehicleCategoryId || dv.vehicleCategoryId;
            }
        }

        // 1. Fetch directly from merchant_document_rules table (primary source of truth)
        const state = await getMerchantDocumentState({
            merchantId,
            ownerId: vehicleId,
            targetType: "VEHICLE",
            filters: { vehicleCategoryId },
            approvedAt,
        });

        if (state.items && state.items.length > 0) {
            return returnFormatter(
                true,
                driverVehicleDocumentConfigsFetchedSuccessfullyMessage,
                state.items.map(documentConfigResponseFormatter),
            );
        }

        // 2. Fallback to active admin document configs if merchant has not configured custom vehicle document rules
        const fallbackConfigs = await getActiveVehicleDocumentConfigs();
        return returnFormatter(
            true,
            driverVehicleDocumentConfigsFetchedSuccessfullyMessage,
            fallbackConfigs.map(documentConfigResponseFormatter),
        );
    } catch (error) {
        console.error("getDriverVehicleDocumentConfigsHelper error :", error);
        return returnFormatter(false, failedToManageDriverVehicleDocumentsMessage, error);
    }
};

export const getDriverVehicleDocumentsHelper = async (user, driverVehicleId) => {
    try {
        const validation = await validateAuthenticatedDriver(user);
        if (!validation.status) return validation;

        const merchantId = validation.data.merchantId;
        const driverId = validation.data.driverId;
        const approvedAt = resolveDriverDocumentApprovalCutoff(validation.data.driver);

        let targetVehicleId = driverVehicleId || validation.data.driver?.vehicleId;
        if (!targetVehicleId && driverId) {
            const dv = await prisma.driverVehicle.findFirst({
                where: { driverId },
                select: { driverVehicleId: true },
                orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }],
            }).catch(() => null);
            targetVehicleId = dv?.driverVehicleId;
        }

        // Try merchant document state first
        if (targetVehicleId) {
            const state = await getMerchantDocumentState({
                merchantId,
                ownerId: targetVehicleId,
                targetType: "VEHICLE",
                approvedAt,
            });

            if (state.items && state.items.length > 0) {
                return returnFormatter(true, driverVehicleDocumentsFetchedSuccessfullyMessage, {
                    driverVehicleId: targetVehicleId,
                    documents: state.items,
                });
            }
        }

        // Fallback to legacy compliance documents
        if (driverVehicleId) {
            const vehicleValidation = await validateDriverVehicleOwnership(driverId, driverVehicleId);
            if (!vehicleValidation.status) return vehicleValidation;

            const state = await getDriverVehicleDocumentState(driverVehicleId);
            return returnFormatter(true, driverVehicleDocumentsFetchedSuccessfullyMessage, {
                driverVehicleId,
                documents: state.items,
            });
        }

        return returnFormatter(true, driverVehicleDocumentsFetchedSuccessfullyMessage, {
            driverVehicleId: targetVehicleId || null,
            documents: [],
        });
    } catch (error) {
        console.error("getDriverVehicleDocumentsHelper error :", error);
        return returnFormatter(false, failedToManageDriverVehicleDocumentsMessage, error);
    }
};

export const getDriverVehicleDocumentSummaryHelper = async (user, driverVehicleId) => {
    try {
        const validation = await validateAuthenticatedDriver(user);
        if (!validation.status) return validation;

        const merchantId = validation.data.merchantId;
        const driverId = validation.data.driverId;
        const approvedAt = resolveDriverDocumentApprovalCutoff(validation.data.driver);

        let targetVehicleId = driverVehicleId || validation.data.driver?.vehicleId;
        if (!targetVehicleId && driverId) {
            const dv = await prisma.driverVehicle.findFirst({
                where: { driverId },
                select: { driverVehicleId: true },
                orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }],
            }).catch(() => null);
            targetVehicleId = dv?.driverVehicleId;
        }

        if (targetVehicleId) {
            const state = await getMerchantDocumentState({
                merchantId,
                ownerId: targetVehicleId,
                targetType: "VEHICLE",
                approvedAt,
            });

            if (state.items && state.items.length > 0) {
                return returnFormatter(true, driverVehicleDocumentSummaryFetchedSuccessfullyMessage, {
                    driverVehicleId: targetVehicleId,
                    ...state.summary,
                });
            }
        }

        if (driverVehicleId) {
            const vehicleValidation = await validateDriverVehicleOwnership(driverId, driverVehicleId);
            if (!vehicleValidation.status) return vehicleValidation;

            const state = await getDriverVehicleDocumentState(driverVehicleId);
            return returnFormatter(true, driverVehicleDocumentSummaryFetchedSuccessfullyMessage, {
                driverVehicleId,
                ...state.summary,
            });
        }

        return returnFormatter(true, driverVehicleDocumentSummaryFetchedSuccessfullyMessage, {
            driverVehicleId: targetVehicleId || null,
            overallStatus: "PENDING",
            totalRequired: 0,
            uploadedRequired: 0,
            approvedRequired: 0,
            pendingRequired: 0,
            rejectedRequired: 0,
            missingRequired: 0,
            allRequiredUploaded: false,
            allRequiredApproved: false,
            blockingDocuments: [],
        });
    } catch (error) {
        console.error("getDriverVehicleDocumentSummaryHelper error :", error);
        return returnFormatter(false, failedToManageDriverVehicleDocumentsMessage, error);
    }
};

export const getDriverVehicleDocumentByIdHelper = async (user, documentId) => {
    try {
        const validation = await validateAuthenticatedDriver(user);
        if (!validation.status) return validation;

        // Try merchant vehicle document first
        const merchantDocResult = await getMerchantDocumentById("VEHICLE", documentId);
        if (merchantDocResult.status) {
            const document = merchantDocResult.data;
            return returnFormatter(true, driverVehicleDocumentsFetchedSuccessfullyMessage, {
                ...document,
                logs: (document.reviewLogs || []).map(formatMerchantDocumentLog),
            });
        }

        // Fallback to legacy compliance document
        const documentResult = await getDriverVehicleComplianceDocumentById(documentId);
        if (!documentResult.status) return documentResult;

        const document = documentResult.data;
        if (document.driverVehicle.driverId !== validation.data.driverId) {
            return returnFormatter(false, driverVehicleDocumentNotFoundMessage, null);
        }

        return returnFormatter(true, driverVehicleDocumentsFetchedSuccessfullyMessage, {
            ...document,
            logs: document.reviewLogs.map(formatDriverVehicleDocumentLog),
        });
    } catch (error) {
        console.error("getDriverVehicleDocumentByIdHelper error :", error);
        return returnFormatter(false, failedToManageDriverVehicleDocumentsMessage, error);
    }
};

export const upsertDriverVehicleDocumentHelper = async (user, body) => {
    try {
        const validation = await validateAuthenticatedDriver(user);
        if (!validation.status) return validation;

        const driverId = validation.data.driverId;
        const merchantId = validation.data.merchantId;
        const payload = normalizeDriverVehicleDocumentPayload(body);

        // 1. Check if config exists in merchant_document_rule_items
        const merchantRuleItemResult = await getMerchantDocumentRuleItemById(merchantId, payload.documentConfigId, "VEHICLE");
        if (merchantRuleItemResult.status) {
            const config = merchantRuleItemResult.data;
            let targetVehicleId = payload.driverVehicleId || validation.data.driver?.vehicleId;

            if (!targetVehicleId && driverId) {
                const dv = await prisma.driverVehicle.findFirst({
                    where: { driverId },
                    select: { driverVehicleId: true },
                    orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }],
                }).catch(() => null);
                targetVehicleId = dv?.driverVehicleId;
            }

            if (!targetVehicleId) {
                return returnFormatter(false, "Driver vehicle ID is required to attach vehicle document.", null);
            }

            // Ensure Vehicle record exists in vehicle table
            let vehicleRecord = await prisma.vehicle.findUnique({
                where: { vehicleId: targetVehicleId },
            }).catch(() => null);

            if (!vehicleRecord) {
                vehicleRecord = await prisma.vehicle.create({
                    data: {
                        vehicleId: targetVehicleId,
                        vehiclePlateNo: `TEMP_${targetVehicleId.slice(0, 8)}_${Date.now()}`,
                        merchantId,
                        isActive: true,
                    },
                }).catch(() => null);
            }

            const existingDoc = await prisma.merchantVehicleDocument.findFirst({
                where: {
                    merchantId,
                    ruleItemId: config.ruleItemId,
                    vehicleId: targetVehicleId,
                },
            }).catch(() => null);

            const payloadValidation = validateMerchantDocumentPayloadAgainstRule(config, payload, {
                existingDocument: existingDoc,
            });
            if (!payloadValidation.status) return payloadValidation;

            const savedDoc = await prisma.$transaction(async (tx) => {
                if (existingDoc) {
                    const updated = await tx.merchantVehicleDocument.update({
                        where: { documentId: existingDoc.documentId },
                        data: {
                            documentNumber: payload.documentNumber,
                            frontImageUrl: payload.frontImageUrl,
                            backImageUrl: payload.backImageUrl,
                            expiryDate: payload.expiryDate,
                            status: "PENDING",
                            reviewedBy: null,
                            reviewedAt: null,
                            rejectionReason: null,
                        },
                    });

                    await createMerchantDocumentReviewLog(tx, "VEHICLE", {
                        documentId: updated.documentId,
                        oldStatus: normalizeNullableDocumentStatus(existingDoc.status),
                        newStatus: "PENDING",
                        actionBy: driverId,
                        remarks: "Vehicle document updated for review",
                    });

                    return updated;
                }

                const created = await tx.merchantVehicleDocument.create({
                    data: {
                        merchantId,
                        vehicleId: targetVehicleId,
                        ruleId: config.rule.ruleId,
                        ruleItemId: config.ruleItemId,
                        documentNumber: payload.documentNumber,
                        frontImageUrl: payload.frontImageUrl,
                        backImageUrl: payload.backImageUrl,
                        expiryDate: payload.expiryDate,
                        status: "PENDING",
                    },
                });

                await createMerchantDocumentReviewLog(tx, "VEHICLE", {
                    documentId: created.documentId,
                    oldStatus: null,
                    newStatus: "PENDING",
                    actionBy: driverId,
                    remarks: "Vehicle document submitted",
                });

                return created;
            });

            await getDriverOnboardingStateHelper(driverId, merchantId).catch(() => null);

            return returnFormatter(true, driverVehicleDocumentSavedSuccessfullyMessage, {
                documentId: savedDoc.documentId,
                status: savedDoc.status,
            });
        }

        // 2. Fallback to legacy admin document config
        const vehicleValidation = await validateDriverVehicleOwnership(driverId, payload.driverVehicleId);
        if (!vehicleValidation.status) return vehicleValidation;

        const configResult = await getVehicleDocumentConfigById(payload.documentConfigId);
        if (!configResult.status) return configResult;

        const config = configResult.data;
        const existingDocument = await prisma.driverVehicleComplianceDocument.findUnique({
            where: {
                driver_vehicle_compliance_document_unique: {
                    driverVehicleId: payload.driverVehicleId,
                    documentConfigId: config.documentConfigId,
                },
            },
        });

        const payloadValidation = validateDriverVehicleDocumentPayloadAgainstConfig(config, payload, {
            existingDocument,
        });
        if (!payloadValidation.status) return payloadValidation;

        const document = await prisma.$transaction(async (tx) => {
            const savedDocument = existingDocument
                ? await tx.driverVehicleComplianceDocument.update({
                    where: { driverVehicleDocumentId: existingDocument.driverVehicleDocumentId },
                    data: {
                        documentNumber: payload.documentNumber,
                        frontImageUrl: payload.frontImageUrl,
                        backImageUrl: payload.backImageUrl,
                        expiryDate: payload.expiryDate,
                        status: "PENDING",
                        reviewedBy: null,
                        reviewedAt: null,
                        rejectionReason: null,
                    },
                })
                : await tx.driverVehicleComplianceDocument.create({
                    data: {
                        driverVehicleId: payload.driverVehicleId,
                        documentConfigId: config.documentConfigId,
                        documentNumber: payload.documentNumber,
                        frontImageUrl: payload.frontImageUrl,
                        backImageUrl: payload.backImageUrl,
                        expiryDate: payload.expiryDate,
                        status: "PENDING",
                    },
                });

            await createDriverVehicleDocumentReviewLog(tx, {
                driverVehicleDocumentId: savedDocument.driverVehicleDocumentId,
                oldStatus: normalizeNullableDocumentStatus(existingDocument?.status),
                newStatus: "PENDING",
                actionBy: driverId,
                remarks: existingDocument ? "Vehicle document updated for review" : "Vehicle document submitted",
            });

            return savedDocument;
        });

        await getDriverOnboardingStateHelper(driverId, merchantId).catch(() => null);

        return returnFormatter(true, driverVehicleDocumentSavedSuccessfullyMessage, {
            documentId: document.driverVehicleDocumentId,
            status: document.status,
        });
    } catch (error) {
        console.error("upsertDriverVehicleDocumentHelper error :", error);
        return returnFormatter(false, failedToManageDriverVehicleDocumentsMessage, error);
    }
};

export const resubmitDriverVehicleDocumentHelper = async (user, documentId, body) => {
    try {
        const validation = await validateAuthenticatedDriver(user);
        if (!validation.status) return validation;

        const driverId = validation.data.driverId;
        const merchantId = validation.data.merchantId;

        // Try merchant vehicle document first
        const merchantDocResult = await getMerchantDocumentById("VEHICLE", documentId);
        if (merchantDocResult.status) {
            const existingDoc = merchantDocResult.data;
            if (existingDoc.merchantId !== merchantId) {
                return returnFormatter(false, driverVehicleDocumentNotFoundMessage, null);
            }

            if (!["REJECTED", "REUPLOAD_REQUESTED"].includes(normalizeDocumentStatus(existingDoc.status))) {
                return returnFormatter(false, driverVehicleDocumentResubmitNotAllowedMessage, null);
            }

            const payload = normalizeMerchantDocumentPayload({
                documentConfigId: existingDoc.ruleItemId,
                ...body,
            });

            const payloadValidation = validateMerchantDocumentPayloadAgainstRule(existingDoc.ruleItem, payload, {
                existingDocument: existingDoc,
            });
            if (!payloadValidation.status) return payloadValidation;

            const updatedDoc = await prisma.$transaction(async (tx) => {
                const doc = await tx.merchantVehicleDocument.update({
                    where: { documentId: existingDoc.documentId },
                    data: {
                        documentNumber: payload.documentNumber,
                        frontImageUrl: payload.frontImageUrl,
                        backImageUrl: payload.backImageUrl,
                        expiryDate: payload.expiryDate,
                        status: "PENDING",
                        reviewedBy: null,
                        reviewedAt: null,
                        rejectionReason: null,
                    },
                });

                await createMerchantDocumentReviewLog(tx, "VEHICLE", {
                    documentId: doc.documentId,
                    oldStatus: normalizeNullableDocumentStatus(existingDoc.status),
                    newStatus: "PENDING",
                    actionBy: driverId,
                    remarks: "Vehicle document resubmitted",
                });

                return doc;
            }, {
                maxWait: 10000,
                timeout: 30000,
            });

            const syncResult = await syncDriverRejectionResolution(driverId, merchantId, [existingDoc.vehicleId]);

            return returnFormatter(true, driverVehicleDocumentResubmittedSuccessfullyMessage, {
                documentId: updatedDoc.documentId,
                status: updatedDoc.status,
                targetType: "VEHICLE",
                remainingRejectedDocuments: syncResult.totalRemaining,
                driverOnboardingStatus: syncResult.driverOnboardingStatus,
                isAwaitingApproval: syncResult.isAwaitingApproval,
            });
        }

        // Fallback to legacy compliance document
        const documentResult = await getDriverVehicleComplianceDocumentById(documentId);
        if (!documentResult.status) return documentResult;

        const existingDocument = documentResult.data;
        if (existingDocument.driverVehicle.driverId !== driverId) {
            return returnFormatter(false, driverVehicleDocumentNotFoundMessage, null);
        }

        if (!["REJECTED", "REUPLOAD_REQUESTED"].includes(normalizeDocumentStatus(existingDocument.status))) {
            return returnFormatter(false, driverVehicleDocumentResubmitNotAllowedMessage, null);
        }

        const payload = normalizeDriverVehicleDocumentPayload({
            driverVehicleId: existingDocument.driverVehicleId,
            documentConfigId: existingDocument.documentConfigId,
            ...body,
        });

        const payloadValidation = validateDriverVehicleDocumentPayloadAgainstConfig(existingDocument.documentConfig, payload, {
            existingDocument,
        });
        if (!payloadValidation.status) return payloadValidation;

        const updatedDocument = await prisma.$transaction(async (tx) => {
            const document = await tx.driverVehicleComplianceDocument.update({
                where: { driverVehicleDocumentId: existingDocument.driverVehicleDocumentId },
                data: {
                    documentNumber: payload.documentNumber,
                    frontImageUrl: payload.frontImageUrl,
                    backImageUrl: payload.backImageUrl,
                    expiryDate: payload.expiryDate,
                    status: "PENDING",
                    reviewedBy: null,
                    reviewedAt: null,
                    rejectionReason: null,
                },
            });

            await createDriverVehicleDocumentReviewLog(tx, {
                driverVehicleDocumentId: document.driverVehicleDocumentId,
                oldStatus: normalizeNullableDocumentStatus(existingDocument.status),
                newStatus: "PENDING",
                actionBy: driverId,
                remarks: "Vehicle document resubmitted",
            });

            return document;
        }, {
            maxWait: 10000,
            timeout: 30000,
        });

        const syncResult = await syncDriverRejectionResolution(driverId, merchantId, [existingDocument.driverVehicleId]);

        return returnFormatter(true, driverVehicleDocumentResubmittedSuccessfullyMessage, {
            documentId: updatedDocument.driverVehicleDocumentId,
            status: updatedDocument.status,
            targetType: "VEHICLE",
            remainingRejectedDocuments: syncResult.totalRemaining,
            driverOnboardingStatus: syncResult.driverOnboardingStatus,
            isAwaitingApproval: syncResult.isAwaitingApproval,
        });
    } catch (error) {
        console.error("resubmitDriverVehicleDocumentHelper error :", error);
        return returnFormatter(false, failedToManageDriverVehicleDocumentsMessage, error);
    }
};

export const getDriverVehicleDocumentLogsHelper = async (user, documentId) => {
    try {
        const validation = await validateAuthenticatedDriver(user);
        if (!validation.status) return validation;

        // Try merchant vehicle document first
        const merchantDocResult = await getMerchantDocumentById("VEHICLE", documentId);
        if (merchantDocResult.status) {
            const document = merchantDocResult.data;
            return returnFormatter(
                true,
                driverVehicleDocumentLogsFetchedSuccessfullyMessage,
                (document.reviewLogs || []).map(formatMerchantDocumentLog),
            );
        }

        // Fallback to legacy compliance document
        const documentResult = await getDriverVehicleComplianceDocumentById(documentId);
        if (!documentResult.status) return documentResult;

        const document = documentResult.data;
        if (document.driverVehicle.driverId !== validation.data.driverId) {
            return returnFormatter(false, driverVehicleDocumentNotFoundMessage, null);
        }

        return returnFormatter(
            true,
            driverVehicleDocumentLogsFetchedSuccessfullyMessage,
            document.reviewLogs.map(formatDriverVehicleDocumentLog),
        );
    } catch (error) {
        console.error("getDriverVehicleDocumentLogsHelper error :", error);
        return returnFormatter(false, failedToManageDriverVehicleDocumentsMessage, error);
    }
};
