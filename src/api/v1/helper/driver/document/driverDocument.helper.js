import prisma from "../../../config/db.js";
import { returnFormatter } from "../../../formatters/common.formatter.js";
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
    driverDocumentConfigsFetchedSuccessfullyMessage,
    driverDocumentLogsFetchedSuccessfullyMessage,
    driverDocumentNotFoundMessage,
    driverDocumentResubmittedSuccessfullyMessage,
    driverDocumentResubmitNotAllowedMessage,
    driverDocumentSavedSuccessfullyMessage,
    driverDocumentsFetchedSuccessfullyMessage,
    driverDocumentSummaryFetchedSuccessfullyMessage,
    driverIdRequiredMessage,
    failedToManageDriverDocumentsMessage,
} from "../../../constants/driverMessage.constant.js";
import { resolveDriverId, validateDriverContext } from "../common/driverContext.helper.js";
import { documentConfigResponseFormatter } from "../../../formatters/admin/document/document.formatter.js";
import {
    formatMerchantDocumentLog,
    normalizeMerchantDocumentPayload,
} from "../../../formatters/merchant/document/merchantDocument.formatter.js";
import { getDriverOnboardingStateHelper } from "../driverProfile/driverOnboarding.helper.js";

const getDriverId = (user) => resolveDriverId(user);

const validateAuthenticatedDriver = async (user) => {
    if (!user) {
        return returnFormatter(false, driverAuthenticationRequiredMessage, null);
    }

    const driverId = getDriverId(user);
    if (!driverId) {
        return returnFormatter(false, driverIdRequiredMessage, null);
    }

    if (!user.merchantId) {
        return returnFormatter(false, "Driver is not linked to a merchant.", null);
    }

    const validation = await validateDriverContext(driverId);
    if (!validation.status) return validation;

    return returnFormatter(true, "Driver validated successfully.", {
        driverId,
        merchantId: user.merchantId,
        driver: validation.data,
    });
};

const normalizeDocumentStatus = (value) => String(value || "").toUpperCase();
const normalizeNullableDocumentStatus = (value) => (value ? normalizeDocumentStatus(value) : null);

const getMerchantDriverState = async (merchantId, driverId, approvedAt = null) =>
    getMerchantDocumentState({
        merchantId,
        ownerId: driverId,
        targetType: "DRIVER",
        approvedAt,
    });

const getDriverVehicleContextForDocuments = async (driverId, driverData = null) => {
    let vehicleId = driverData?.vehicleId || null;
    let vehicleCategoryId = null;
    let vehicleNumber = null;

    if (vehicleId) {
        const v = await prisma.vehicle.findUnique({
            where: { vehicleId },
            select: { vehicleId: true, vehiclePlateNo: true, vehicleCategoryId: true },
        }).catch(() => null);
        if (v) {
            vehicleNumber = v.vehiclePlateNo;
            vehicleCategoryId = v.vehicleCategoryId;
        }
    }

    if (!vehicleId) {
        const dv = await prisma.driverVehicle.findFirst({
            where: { driverId, isDefault: true, isActiveForRide: true },
            select: { driverVehicleId: true, vehicleCategoryId: true, vehicleNumber: true },
            orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }],
        }).catch(() => null);
        if (dv) {
            vehicleId = dv.driverVehicleId;
            vehicleCategoryId = dv.vehicleCategoryId;
            vehicleNumber = dv.vehicleNumber;
        }
    }

    return { vehicleId, vehicleCategoryId, vehicleNumber };
};

const getMerchantVehicleState = async (merchantId, vehicleId, vehicleCategoryId = null, approvedAt = null) => {
    if (!vehicleId) return null;
    return getMerchantDocumentState({
        merchantId,
        ownerId: vehicleId,
        targetType: "VEHICLE",
        filters: { vehicleCategoryId },
        approvedAt,
    });
};

export const getDriverDocumentConfigsHelper = async (user, query = {}) => {
    try {
        const validation = await validateAuthenticatedDriver(user);
        if (!validation.status) return validation;

        const merchantId = validation.data.merchantId;
        const driverId = validation.data.driverId;
        const approvedAt = resolveDriverDocumentApprovalCutoff(validation.data.driver);
        const targetTypeFilter = String(query?.targetType || query?.type || '').toUpperCase();

        const configItems = [];

        if (!targetTypeFilter || targetTypeFilter === 'ALL' || targetTypeFilter === 'DRIVER') {
            const state = await getMerchantDriverState(merchantId, driverId, approvedAt);
            if (state?.items) {
                configItems.push(...state.items.map(documentConfigResponseFormatter));
            }
        }

        if (!targetTypeFilter || targetTypeFilter === 'ALL' || targetTypeFilter === 'VEHICLE') {
            const vContext = await getDriverVehicleContextForDocuments(driverId, validation.data.driver);
            if (vContext.vehicleId) {
                const vState = await getMerchantVehicleState(merchantId, vContext.vehicleId, vContext.vehicleCategoryId, approvedAt);
                if (vState?.items) {
                    configItems.push(...vState.items.map(documentConfigResponseFormatter));
                }
            }
        }

        return returnFormatter(
            true,
            driverDocumentConfigsFetchedSuccessfullyMessage,
            configItems,
        );
    } catch (error) {
        console.error("getDriverDocumentConfigsHelper error :", error);
        return returnFormatter(false, failedToManageDriverDocumentsMessage, error);
    }
};

export const getDriverDocumentsHelper = async (user, query = {}) => {
    try {
        const validation = await validateAuthenticatedDriver(user);
        if (!validation.status) return validation;

        const merchantId = validation.data.merchantId;
        const driverId = validation.data.driverId;
        const approvedAt = resolveDriverDocumentApprovalCutoff(validation.data.driver);
        const targetTypeFilter = String(query?.targetType || query?.type || '').toUpperCase();

        const personalDocItems = [];
        if (!targetTypeFilter || targetTypeFilter === 'ALL' || targetTypeFilter === 'DRIVER') {
            const personalState = await getMerchantDriverState(merchantId, driverId, approvedAt);
            if (personalState?.items) {
                personalDocItems.push(
                    ...personalState.items.map((item) => ({
                        ...item,
                        targetType: "DRIVER",
                    }))
                );
            }
        }

        const vehicleDocItems = [];
        if (!targetTypeFilter || targetTypeFilter === 'ALL' || targetTypeFilter === 'VEHICLE') {
            const vContext = await getDriverVehicleContextForDocuments(driverId, validation.data.driver);
            if (vContext.vehicleId) {
                const vehicleState = await getMerchantVehicleState(merchantId, vContext.vehicleId, vContext.vehicleCategoryId, approvedAt);
                if (vehicleState?.items) {
                    vehicleDocItems.push(
                        ...vehicleState.items.map((item) => ({
                            ...item,
                            targetType: "VEHICLE",
                            vehicleId: vContext.vehicleId,
                            vehicleNumber: vContext.vehicleNumber,
                        }))
                    );
                }
            }
        }

        let items = [...personalDocItems, ...vehicleDocItems];

        // If client specifically requests only uploaded documents
        const uploadedOnly = String(query?.uploadedOnly || query?.isUploaded || '').toLowerCase() === 'true';
        if (uploadedOnly) {
            items = items.filter((item) => item.isUploaded && item.documentId);
        }

        // If client requests status filter (e.g. APPROVED, PENDING, REJECTED)
        if (query?.status && query.status.toUpperCase() !== 'ALL') {
            const filterStatus = query.status.toUpperCase();
            items = items.filter((item) => String(item.status || '').toUpperCase() === filterStatus);
        }

        return returnFormatter(true, driverDocumentsFetchedSuccessfullyMessage, items);
    } catch (error) {
        console.error("getDriverDocumentsHelper error :", error);
        return returnFormatter(false, failedToManageDriverDocumentsMessage, error);
    }
};

export const getDriverDocumentSummaryHelper = async (user) => {
    try {
        const validation = await validateAuthenticatedDriver(user);
        if (!validation.status) return validation;

        const merchantId = validation.data.merchantId;
        const driverId = validation.data.driverId;
        const approvedAt = resolveDriverDocumentApprovalCutoff(validation.data.driver);

        const personalState = await getMerchantDriverState(merchantId, driverId, approvedAt);
        const vContext = await getDriverVehicleContextForDocuments(driverId, validation.data.driver);
        const vehicleState = vContext.vehicleId
            ? await getMerchantVehicleState(merchantId, vContext.vehicleId, vContext.vehicleCategoryId, approvedAt)
            : null;

        const aggregatedSummary = {
            overallStatus: personalState.summary?.overallStatus || "APPROVED",
            totalRequired: personalState.summary?.totalRequired || 0,
            uploadedRequired: personalState.summary?.uploadedRequired || 0,
            approvedRequired: personalState.summary?.approvedRequired || 0,
            pendingRequired: personalState.summary?.pendingRequired || 0,
            rejectedRequired: personalState.summary?.rejectedRequired || 0,
            missingRequired: personalState.summary?.missingRequired || 0,
            allRequiredUploaded: Boolean(personalState.summary?.allRequiredUploaded),
            allRequiredApproved: Boolean(personalState.summary?.allRequiredApproved),
            blockingDocuments: [...(personalState.summary?.blockingDocuments || [])],
        };

        if (vehicleState?.summary) {
            aggregatedSummary.totalRequired += vehicleState.summary.totalRequired || 0;
            aggregatedSummary.uploadedRequired += vehicleState.summary.uploadedRequired || 0;
            aggregatedSummary.approvedRequired += vehicleState.summary.approvedRequired || 0;
            aggregatedSummary.pendingRequired += vehicleState.summary.pendingRequired || 0;
            aggregatedSummary.rejectedRequired += vehicleState.summary.rejectedRequired || 0;
            aggregatedSummary.missingRequired += vehicleState.summary.missingRequired || 0;
            aggregatedSummary.allRequiredUploaded =
                aggregatedSummary.allRequiredUploaded && Boolean(vehicleState.summary.allRequiredUploaded);
            aggregatedSummary.allRequiredApproved =
                aggregatedSummary.allRequiredApproved && Boolean(vehicleState.summary.allRequiredApproved);
            if (Array.isArray(vehicleState.summary.blockingDocuments)) {
                aggregatedSummary.blockingDocuments.push(...vehicleState.summary.blockingDocuments);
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

        return returnFormatter(true, driverDocumentSummaryFetchedSuccessfullyMessage, aggregatedSummary);
    } catch (error) {
        console.error("getDriverDocumentSummaryHelper error :", error);
        return returnFormatter(false, failedToManageDriverDocumentsMessage, error);
    }
};

export const getDriverRejectedDocumentsHelper = async (user) => {
    try {
        const validation = await validateAuthenticatedDriver(user);
        if (!validation.status) return validation;

        const driverId = validation.data.driverId;
        const merchantId = validation.data.merchantId;
        const driver = validation.data.driver;
        const approvedAt = resolveDriverDocumentApprovalCutoff(driver);

        // 1. Fetch personal driver documents state
        const personalDocState = await getMerchantDriverState(merchantId, driverId, approvedAt);
        const rejectedPersonalDocs = (personalDocState?.items || [])
            .filter((item) => ['REJECTED', 'REUPLOAD_REQUESTED'].includes(normalizeDocumentStatus(item.status)))
            .map((item) => ({
                ...item,
                targetType: "DRIVER",
            }));

        // 2. Fetch driver vehicles and their vehicle documents state
        const driverVehicles = await prisma.driverVehicle.findMany({
            where: { driverId },
            include: {
                vehicleCategory: {
                    select: {
                        id: true,
                        name: true,
                        vehicleType: true,
                        vehicleIcon: true,
                        vehicleImage: true,
                    },
                },
            },
            orderBy: [
                { isDefault: 'desc' },
                { createdAt: 'desc' },
            ],
        });

        const rejectedVehicleDocs = [];
        for (const vehicle of driverVehicles) {
            const vehicleDocState = await getMerchantDocumentState({
                merchantId,
                ownerId: vehicle.driverVehicleId,
                targetType: 'VEHICLE',
                filters: {
                    vehicleCategoryId: vehicle.vehicleCategoryId,
                },
                approvedAt,
            });

            const vehicleRejected = (vehicleDocState?.items || [])
                .filter((item) => ['REJECTED', 'REUPLOAD_REQUESTED'].includes(normalizeDocumentStatus(item.status)))
                .map((item) => ({
                    ...item,
                    targetType: "VEHICLE",
                    vehicleId: vehicle.driverVehicleId,
                    vehicleNumber: vehicle.vehicleNumber,
                    vehicleBrandName: vehicle.brandName,
                    vehicleModelName: vehicle.modelName,
                    vehicleCategoryName: vehicle.vehicleCategory?.name || null,
                }));

            rejectedVehicleDocs.push(...vehicleRejected);
        }

        // 3. Fallback: check legacy driverDocument
        const legacyDriverDocs = await prisma.driverDocument.findMany({
            where: {
                driverId,
                status: { in: ['REJECTED', 'REUPLOAD_REQUESTED'] },
            },
            include: {
                documentConfig: true,
            },
        }).catch(() => []);

        const existingPersonalDocIds = new Set(rejectedPersonalDocs.map((d) => d.documentId).filter(Boolean));
        for (const legDoc of legacyDriverDocs) {
            if (!existingPersonalDocIds.has(legDoc.id)) {
                rejectedPersonalDocs.push({
                    documentId: legDoc.id,
                    documentConfigId: legDoc.documentConfigId,
                    ruleItemId: legDoc.documentConfigId,
                    name: legDoc.documentConfig?.name || "Driver Document",
                    key: legDoc.documentConfig?.key || "DRIVER_DOC",
                    targetType: "DRIVER",
                    isRequired: legDoc.documentConfig?.isRequired ?? true,
                    documentNumberRequired: legDoc.documentConfig?.documentNumberRequired ?? false,
                    frontImageRequired: legDoc.documentConfig?.frontImageRequired ?? true,
                    backImageRequired: legDoc.documentConfig?.backImageRequired ?? false,
                    expiryRequired: legDoc.documentConfig?.expiryRequired ?? false,
                    expiryAlertBeforeDays: legDoc.documentConfig?.expiryAlertBeforeDays ?? null,
                    isEditableByEntity: legDoc.documentConfig?.isEditableByEntity ?? true,
                    verificationType: legDoc.documentConfig?.verificationType || "MANUAL",
                    sortOrder: legDoc.documentConfig?.sortOrder ?? null,
                    documentNumber: legDoc.documentNumber,
                    frontImageUrl: legDoc.frontImageUrl,
                    backImageUrl: legDoc.backImageUrl,
                    expiryDate: legDoc.expiryDate,
                    status: legDoc.status,
                    rejectionReason: legDoc.rejectionReason,
                    reviewedBy: legDoc.reviewedBy,
                    reviewedAt: legDoc.reviewedAt,
                    isUploaded: true,
                    isMissing: false,
                    canEdit: true,
                    canResubmit: true,
                });
            }
        }

        // 4. Fallback: check legacy driverVehicleComplianceDocument
        const vehicleIds = driverVehicles.map((v) => v.driverVehicleId);
        if (vehicleIds.length > 0) {
            const legacyVehicleDocs = await prisma.driverVehicleComplianceDocument.findMany({
                where: {
                    driverVehicleId: { in: vehicleIds },
                    status: { in: ['REJECTED', 'REUPLOAD_REQUESTED'] },
                },
                include: {
                    documentConfig: true,
                    driverVehicle: true,
                },
            }).catch(() => []);

            const existingVehicleDocIds = new Set(rejectedVehicleDocs.map((d) => d.documentId).filter(Boolean));
            for (const legVehDoc of legacyVehicleDocs) {
                if (!existingVehicleDocIds.has(legVehDoc.driverVehicleDocumentId)) {
                    rejectedVehicleDocs.push({
                        documentId: legVehDoc.driverVehicleDocumentId,
                        documentConfigId: legVehDoc.documentConfigId,
                        ruleItemId: legVehDoc.documentConfigId,
                        name: legVehDoc.documentConfig?.name || "Vehicle Document",
                        key: legVehDoc.documentConfig?.key || "VEHICLE_DOC",
                        targetType: "VEHICLE",
                        vehicleId: legVehDoc.driverVehicleId,
                        vehicleNumber: legVehDoc.driverVehicle?.vehicleNumber || null,
                        isRequired: legVehDoc.documentConfig?.isRequired ?? true,
                        documentNumberRequired: legVehDoc.documentConfig?.documentNumberRequired ?? false,
                        frontImageRequired: legVehDoc.documentConfig?.frontImageRequired ?? true,
                        backImageRequired: legVehDoc.documentConfig?.backImageRequired ?? false,
                        expiryRequired: legVehDoc.documentConfig?.expiryRequired ?? false,
                        expiryAlertBeforeDays: legVehDoc.documentConfig?.expiryAlertBeforeDays ?? null,
                        isEditableByEntity: legVehDoc.documentConfig?.isEditableByEntity ?? true,
                        verificationType: legVehDoc.documentConfig?.verificationType || "MANUAL",
                        sortOrder: legVehDoc.documentConfig?.sortOrder ?? null,
                        documentNumber: legVehDoc.documentNumber,
                        frontImageUrl: legVehDoc.frontImageUrl,
                        backImageUrl: legVehDoc.backImageUrl,
                        expiryDate: legVehDoc.expiryDate,
                        status: legVehDoc.status,
                        rejectionReason: legVehDoc.rejectionReason,
                        reviewedBy: legVehDoc.reviewedBy,
                        reviewedAt: legVehDoc.reviewedAt,
                        isUploaded: true,
                        isMissing: false,
                        canEdit: true,
                        canResubmit: true,
                    });
                }
            }
        }

        const allRejected = [...rejectedPersonalDocs, ...rejectedVehicleDocs];

        return returnFormatter(true, "Rejected documents fetched successfully", {
            totalRejected: allRejected.length,
            driverId,
            onboardingStatus: driver?.onboardingStatus || "REJECTED",
            driverStatus: driver?.status || "INACTIVE",
            rejectionReason: driver?.rejectionReason || null,
            items: allRejected,
            personalDocuments: rejectedPersonalDocs,
            vehicleDocuments: rejectedVehicleDocs,
        });
    } catch (error) {
        console.error("getDriverRejectedDocumentsHelper error :", error);
        return returnFormatter(false, failedToManageDriverDocumentsMessage, error);
    }
};

export const getDriverDocumentByIdHelper = async (user, documentId) => {
    try {
        const validation = await validateAuthenticatedDriver(user);
        if (!validation.status) return validation;

        let documentResult = await getMerchantDocumentById("DRIVER", documentId);
        if (!documentResult.status || documentResult.data?.driverId !== validation.data.driverId) {
            const vDocResult = await getMerchantDocumentById("VEHICLE", documentId);
            if (vDocResult.status) {
                documentResult = vDocResult;
            }
        }

        if (!documentResult.status) return documentResult;

        const document = documentResult.data;
        if (
            (document.driverId && document.driverId !== validation.data.driverId) ||
            document.merchantId !== validation.data.merchantId
        ) {
            return returnFormatter(false, driverDocumentNotFoundMessage, null);
        }

        return returnFormatter(true, driverDocumentsFetchedSuccessfullyMessage, {
            ...document,
            logs: (document.reviewLogs || []).map(formatMerchantDocumentLog),
        });
    } catch (error) {
        console.error("getDriverDocumentByIdHelper error :", error);
        return returnFormatter(false, failedToManageDriverDocumentsMessage, error);
    }
};

export const upsertDriverDocumentHelper = async (user, body) => {
    try {
        const validation = await validateAuthenticatedDriver(user);
        if (!validation.status) return validation;

        const driverId = validation.data.driverId;
        const merchantId = validation.data.merchantId;
        const payload = normalizeMerchantDocumentPayload(body);

        let configResult = await getMerchantDocumentRuleItemById(merchantId, payload.documentConfigId, "DRIVER");
        if (!configResult.status) {
            const vehicleConfigResult = await getMerchantDocumentRuleItemById(merchantId, payload.documentConfigId, "VEHICLE");
            if (vehicleConfigResult.status) {
                const { upsertDriverVehicleDocumentHelper } = await import("../vehicle/driverVehicleDocument.helper.js");
                return upsertDriverVehicleDocumentHelper(user, body);
            }
            return configResult;
        }

        const config = configResult.data;
        const existingDocument = await prisma.merchantDriverDocument.findUnique({
            where: {
                merchant_driver_document_unique: {
                    driverId,
                    ruleItemId: config.ruleItemId,
                },
            },
        });

        const payloadValidation = validateMerchantDocumentPayloadAgainstRule(config, payload, {
            existingDocument,
        });
        if (!payloadValidation.status) return payloadValidation;

        const document = await prisma.$transaction(async (tx) => {
            const savedDocument = existingDocument
                ? await tx.merchantDriverDocument.update({
                    where: { documentId: existingDocument.documentId },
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
                : await tx.merchantDriverDocument.create({
                    data: {
                        merchantId,
                        driverId,
                        ruleId: config.rule.ruleId,
                        ruleItemId: config.ruleItemId,
                        documentNumber: payload.documentNumber,
                        frontImageUrl: payload.frontImageUrl,
                        backImageUrl: payload.backImageUrl,
                        expiryDate: payload.expiryDate,
                        status: "PENDING",
                    },
                });

            await createMerchantDocumentReviewLog(tx, "DRIVER", {
                documentId: savedDocument.documentId,
                oldStatus: normalizeNullableDocumentStatus(existingDocument?.status),
                newStatus: "PENDING",
                actionBy: driverId,
                remarks: existingDocument ? "Driver document updated for review" : "Driver document submitted",
            });

            return savedDocument;
        });

        return returnFormatter(true, driverDocumentSavedSuccessfullyMessage, {
            documentId: document.documentId,
            status: document.status,
        });
    } catch (error) {
        console.error("upsertDriverDocumentHelper error :", error);
        return returnFormatter(false, failedToManageDriverDocumentsMessage, error);
    }
};

export const syncDriverRejectionResolution = async (driverId, merchantId, vehicleIds = []) => {
    try {
        const [
            remainingMerchantDriver,
            remainingMerchantVehicle,
            remainingLegacyDriver,
            remainingLegacyVehicle,
        ] = await Promise.all([
            prisma.merchantDriverDocument.count({
                where: {
                    driverId,
                    merchantId,
                    status: { in: ['REJECTED', 'REUPLOAD_REQUESTED'] },
                },
            }),
            vehicleIds.length > 0
                ? prisma.merchantVehicleDocument.count({
                    where: {
                        vehicleId: { in: vehicleIds },
                        merchantId,
                        status: { in: ['REJECTED', 'REUPLOAD_REQUESTED'] },
                    },
                })
                : 0,
            prisma.driverDocument.count({
                where: {
                    driverId,
                    status: { in: ['REJECTED', 'REUPLOAD_REQUESTED'] },
                },
            }).catch(() => 0),
            vehicleIds.length > 0
                ? prisma.driverVehicleComplianceDocument.count({
                    where: {
                        driverVehicleId: { in: vehicleIds },
                        status: { in: ['REJECTED', 'REUPLOAD_REQUESTED'] },
                    },
                }).catch(() => 0)
                : 0,
        ]);

        const totalRemaining =
            remainingMerchantDriver +
            remainingMerchantVehicle +
            remainingLegacyDriver +
            remainingLegacyVehicle;

        let driverOnboardingStatus = "REJECTED";

        if (totalRemaining === 0) {
            // All rejected documents have been resubmitted! Transition driver status back to PENDING
            await prisma.driverProfile.update({
                where: { driverId },
                data: {
                    onboardingStatus: "PENDING",
                    status: "INACTIVE",
                    rejectionReason: null,
                },
            });

            // If any vehicle had been rejected, reset its status to PENDING as well
            if (vehicleIds.length > 0) {
                await prisma.driverVehicle.updateMany({
                    where: {
                        driverVehicleId: { in: vehicleIds },
                        approvalStatus: "REJECTED",
                    },
                    data: {
                        approvalStatus: "PENDING",
                        rejectionReason: null,
                    },
                });
            }

            driverOnboardingStatus = "PENDING";
            await getDriverOnboardingStateHelper(driverId, merchantId).catch(() => null);
        }

        return {
            totalRemaining,
            driverOnboardingStatus,
            isAwaitingApproval: totalRemaining === 0,
        };
    } catch (err) {
        console.error("syncDriverRejectionResolution error:", err);
        return {
            totalRemaining: 0,
            driverOnboardingStatus: "PENDING",
            isAwaitingApproval: true,
        };
    }
};

export const resubmitDriverDocumentHelper = async (user, documentId, body) => {
    try {
        const validation = await validateAuthenticatedDriver(user);
        if (!validation.status) return validation;

        const driverId = validation.data.driverId;
        const merchantId = validation.data.merchantId;

        // Fetch driver vehicles
        const driverVehicles = await prisma.driverVehicle.findMany({
            where: { driverId },
            select: { driverVehicleId: true },
        });
        const vehicleIds = [
            ...driverVehicles.map((v) => v.driverVehicleId),
            validation.data.driver?.vehicleId,
        ].filter(Boolean);

        let targetType = null;
        let existingDocument = null;
        let isLegacy = false;
        let legacyType = null;

        // 1. Try merchantDriverDocument
        const merchantDriverDoc = await prisma.merchantDriverDocument.findFirst({
            where: {
                driverId,
                merchantId,
                OR: [
                    { documentId },
                    { ruleItemId: documentId },
                ],
            },
            include: {
                ruleItem: true,
            },
        });

        if (merchantDriverDoc) {
            targetType = "DRIVER";
            existingDocument = merchantDriverDoc;
        }

        // 2. Try merchantVehicleDocument
        if (!existingDocument && vehicleIds.length > 0) {
            const merchantVehDoc = await prisma.merchantVehicleDocument.findFirst({
                where: {
                    vehicleId: { in: vehicleIds },
                    merchantId,
                    OR: [
                        { documentId },
                        { ruleItemId: documentId },
                    ],
                },
                include: {
                    ruleItem: true,
                },
            });

            if (merchantVehDoc) {
                targetType = "VEHICLE";
                existingDocument = merchantVehDoc;
            }
        }

        // 3. Fallback: legacy driverDocument
        if (!existingDocument) {
            const legacyDriverDoc = await prisma.driverDocument.findFirst({
                where: {
                    driverId,
                    OR: [
                        { id: documentId },
                        { documentConfigId: documentId },
                    ],
                },
                include: {
                    documentConfig: true,
                },
            }).catch(() => null);

            if (legacyDriverDoc) {
                isLegacy = true;
                legacyType = "DRIVER";
                existingDocument = legacyDriverDoc;
            }
        }

        // 4. Fallback: legacy driverVehicleComplianceDocument
        if (!existingDocument && vehicleIds.length > 0) {
            const legacyVehDoc = await prisma.driverVehicleComplianceDocument.findFirst({
                where: {
                    driverVehicleId: { in: vehicleIds },
                    OR: [
                        { driverVehicleDocumentId: documentId },
                        { documentConfigId: documentId },
                    ],
                },
                include: {
                    documentConfig: true,
                },
            }).catch(() => null);

            if (legacyVehDoc) {
                isLegacy = true;
                legacyType = "VEHICLE";
                existingDocument = legacyVehDoc;
            }
        }

        if (!existingDocument) {
            return returnFormatter(false, driverDocumentNotFoundMessage, null);
        }

        if (!["REJECTED", "REUPLOAD_REQUESTED"].includes(normalizeDocumentStatus(existingDocument.status))) {
            return returnFormatter(false, driverDocumentResubmitNotAllowedMessage, null);
        }

        let updatedDocId = null;

        if (!isLegacy) {
            const payload = normalizeMerchantDocumentPayload({
                documentConfigId: existingDocument.ruleItemId,
                ...body,
            });

            const payloadValidation = validateMerchantDocumentPayloadAgainstRule(existingDocument.ruleItem, payload, {
                existingDocument,
            });
            if (!payloadValidation.status) return payloadValidation;

            const updatedDocument = await prisma.$transaction(async (tx) => {
                const modelName = targetType === "DRIVER" ? "merchantDriverDocument" : "merchantVehicleDocument";
                const doc = await tx[modelName].update({
                    where: { documentId: existingDocument.documentId },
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

                await createMerchantDocumentReviewLog(tx, targetType, {
                    documentId: doc.documentId,
                    oldStatus: normalizeNullableDocumentStatus(existingDocument.status),
                    newStatus: "PENDING",
                    actionBy: driverId,
                    remarks: `${targetType === 'DRIVER' ? 'Driver' : 'Vehicle'} document resubmitted`,
                });

                return doc;
            }, {
                maxWait: 10000,
                timeout: 30000,
            });

            updatedDocId = updatedDocument.documentId;
        } else {
            // Legacy document update
            if (legacyType === "DRIVER") {
                const doc = await prisma.driverDocument.update({
                    where: { id: existingDocument.id },
                    data: {
                        documentNumber: body.documentNumber ?? existingDocument.documentNumber,
                        frontImageUrl: body.frontImageUrl ?? existingDocument.frontImageUrl,
                        backImageUrl: body.backImageUrl ?? existingDocument.backImageUrl,
                        expiryDate: body.expiryDate ? new Date(body.expiryDate) : existingDocument.expiryDate,
                        status: "PENDING",
                        reviewedBy: null,
                        reviewedAt: null,
                        rejectionReason: null,
                    },
                });
                updatedDocId = doc.id;
            } else {
                const doc = await prisma.driverVehicleComplianceDocument.update({
                    where: { driverVehicleDocumentId: existingDocument.driverVehicleDocumentId },
                    data: {
                        documentNumber: body.documentNumber ?? existingDocument.documentNumber,
                        frontImageUrl: body.frontImageUrl ?? existingDocument.frontImageUrl,
                        backImageUrl: body.backImageUrl ?? existingDocument.backImageUrl,
                        expiryDate: body.expiryDate ? new Date(body.expiryDate) : existingDocument.expiryDate,
                        status: "PENDING",
                        reviewedBy: null,
                        reviewedAt: null,
                        rejectionReason: null,
                    },
                });
                updatedDocId = doc.driverVehicleDocumentId;
            }
        }

        // Post-resubmission check: are all rejected documents now resolved?
        const syncResult = await syncDriverRejectionResolution(driverId, merchantId, vehicleIds);

        return returnFormatter(true, driverDocumentResubmittedSuccessfullyMessage, {
            documentId: updatedDocId,
            targetType: targetType || legacyType,
            status: "PENDING",
            remainingRejectedDocuments: syncResult.totalRemaining,
            driverOnboardingStatus: syncResult.driverOnboardingStatus,
            isAwaitingApproval: syncResult.isAwaitingApproval,
        });
    } catch (error) {
        console.error("resubmitDriverDocumentHelper error :", error);
        return returnFormatter(false, failedToManageDriverDocumentsMessage, error);
    }
};

export const getDriverDocumentLogsHelper = async (user, documentId) => {
    try {
        const validation = await validateAuthenticatedDriver(user);
        if (!validation.status) return validation;

        const documentResult = await getMerchantDocumentById("DRIVER", documentId);
        if (!documentResult.status) return documentResult;

        const document = documentResult.data;
        if (document.driverId !== validation.data.driverId || document.merchantId !== validation.data.merchantId) {
            return returnFormatter(false, driverDocumentNotFoundMessage, null);
        }

        return returnFormatter(
            true,
            driverDocumentLogsFetchedSuccessfullyMessage,
            document.reviewLogs.map(formatMerchantDocumentLog),
        );
    } catch (error) {
        console.error("getDriverDocumentLogsHelper error :", error);
        return returnFormatter(false, failedToManageDriverDocumentsMessage, error);
    }
};
