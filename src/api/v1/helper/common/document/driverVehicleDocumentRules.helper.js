import prisma from "../../../config/db.js";
import { returnFormatter } from "../../../formatters/common.formatter.js";
import {
    approvedDocumentNotEditableMessage,
    backImageRequiredByRuleMessage,
    documentConfigIdRequiredMessage,
    documentNumberRequiredByRuleMessage,
    driverVehicleDocumentNotFoundMessage,
    driverVehicleIdRequiredMessage,
    expiryDateRequiredByRuleMessage,
    frontImageRequiredByRuleMessage,
    inactiveDocumentConfigMessage,
} from "../../../constants/driverMessage.constant.js";
import {
    formatDriverVehicleDocumentItem,
    formatDriverVehicleDocumentSummary,
} from "../../../formatters/driver/vehicle/driverVehicleDocument.formatter.js";

const vehicleTargetType = "VEHICLE";
const normalizeDocumentStatus = (value) => String(value || "").toUpperCase();

export const getActiveVehicleDocumentConfigs = async (tx = prisma) => {
    let configs = await tx.adminDocumentConfig.findMany({
        where: {
            targetType: vehicleTargetType,
            isActive: true,
        },
        orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    });

    if (configs && configs.length > 0) {
        return configs;
    }

    // Check if any active configs in the database are vehicle-related (e.g. RC, Insurance) but mistakenly tagged as DRIVER
    const potentialVehicleConfigs = await tx.adminDocumentConfig.findMany({
        where: {
            isActive: true,
            OR: [
                { key: { contains: "VEHICLE", mode: "insensitive" } },
                { key: { contains: "RC", mode: "insensitive" } },
                { key: { contains: "INSURANCE", mode: "insensitive" } },
                { name: { contains: "RC", mode: "insensitive" } },
                { name: { contains: "Registration", mode: "insensitive" } },
                { name: { contains: "Insurance", mode: "insensitive" } },
            ],
        },
    });

    if (potentialVehicleConfigs && potentialVehicleConfigs.length > 0) {
        for (const doc of potentialVehicleConfigs) {
            if (doc.targetType !== "VEHICLE") {
                await tx.adminDocumentConfig.update({
                    where: { documentConfigId: doc.documentConfigId },
                    data: { targetType: "VEHICLE" },
                }).catch(() => null);
            }
        }

        configs = await tx.adminDocumentConfig.findMany({
            where: {
                targetType: vehicleTargetType,
                isActive: true,
            },
            orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
        });

        if (configs && configs.length > 0) {
            return configs;
        }
    }

    // Auto-seed default vehicle compliance configs (RC & Insurance)
    const defaultVehicleConfigs = [
        {
            name: "Registration Certificate (RC)",
            key: "VEHICLE_RC",
            targetType: "VEHICLE",
            isRequired: true,
            documentNumberRequired: true,
            frontImageRequired: true,
            backImageRequired: true,
            expiryRequired: false,
            isEditableByEntity: true,
            isActive: true,
            sortOrder: 1,
        },
        {
            name: "Vehicle Insurance",
            key: "VEHICLE_INSURANCE",
            targetType: "VEHICLE",
            isRequired: true,
            documentNumberRequired: true,
            frontImageRequired: true,
            backImageRequired: false,
            expiryRequired: true,
            expiryAlertBeforeDays: 30,
            isEditableByEntity: true,
            isActive: true,
            sortOrder: 2,
        },
    ];

    for (const def of defaultVehicleConfigs) {
        await tx.adminDocumentConfig.upsert({
            where: { key: def.key },
            update: {
                targetType: "VEHICLE",
                isActive: true,
            },
            create: def,
        }).catch(() => null);
    }

    return tx.adminDocumentConfig.findMany({
        where: {
            targetType: vehicleTargetType,
            isActive: true,
        },
        orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    });
};

export const getVehicleDocumentConfigById = async (documentConfigId, tx = prisma) => {
    if (!documentConfigId) {
        return returnFormatter(false, documentConfigIdRequiredMessage, null);
    }

    const config = await tx.adminDocumentConfig.findUnique({
        where: { documentConfigId },
    });

    if (!config || config.targetType !== vehicleTargetType) {
        return returnFormatter(false, "Document configuration not found", null);
    }

    if (!config.isActive) {
        return returnFormatter(false, inactiveDocumentConfigMessage, null);
    }

    return returnFormatter(true, "Vehicle document config fetched successfully", config);
};

export const getDriverVehicleContext = async (driverVehicleId, tx = prisma) => {
    if (!driverVehicleId) {
        return returnFormatter(false, driverVehicleIdRequiredMessage, null);
    }

    const vehicle = await tx.driverVehicle.findUnique({
        where: { driverVehicleId },
        select: {
            driverVehicleId: true,
            driverId: true,
            approvalStatus: true,
            operationalStatus: true,
            isOnlineEligible: true,
            rejectionReason: true,
            approvedBy: true,
            approvedAt: true,
            createdAt: true,
            updatedAt: true,
        },
    });

    if (!vehicle) {
        return returnFormatter(false, "Driver vehicle not found.", null);
    }

    return returnFormatter(true, "Driver vehicle validated successfully", vehicle);
};

export const getDriverVehicleComplianceDocuments = async (driverVehicleId, tx = prisma) =>
    tx.driverVehicleComplianceDocument.findMany({
        where: { driverVehicleId },
        include: {
            documentConfig: true,
            reviewLogs: {
                orderBy: {
                    createdAt: "desc",
                },
            },
        },
        orderBy: {
            createdAt: "asc",
        },
    });

export const getDriverVehicleComplianceDocumentById = async (documentId, tx = prisma) => {
    const document = await tx.driverVehicleComplianceDocument.findUnique({
        where: { driverVehicleDocumentId: documentId },
        include: {
            documentConfig: true,
            driverVehicle: true,
            reviewLogs: {
                orderBy: {
                    createdAt: "desc",
                },
            },
        },
    });

    if (!document) {
        return returnFormatter(false, driverVehicleDocumentNotFoundMessage, null);
    }

    return returnFormatter(true, "Driver vehicle document fetched successfully", document);
};

export const validateDriverVehicleDocumentPayloadAgainstConfig = (config, payload, { existingDocument } = {}) => {
    if (normalizeDocumentStatus(existingDocument?.status) === "APPROVED" && config?.isEditableByEntity === false) {
        return returnFormatter(false, approvedDocumentNotEditableMessage, null);
    }

    if (config?.documentNumberRequired && !payload.documentNumber) {
        return returnFormatter(false, documentNumberRequiredByRuleMessage, null);
    }

    if (config?.frontImageRequired && !payload.frontImageUrl) {
        return returnFormatter(false, frontImageRequiredByRuleMessage, null);
    }

    if (config?.backImageRequired && !payload.backImageUrl) {
        return returnFormatter(false, backImageRequiredByRuleMessage, null);
    }

    if (config?.expiryRequired && !payload.expiryDate) {
        return returnFormatter(false, expiryDateRequiredByRuleMessage, null);
    }

    return returnFormatter(true, "Driver vehicle document payload validated successfully", payload);
};

export const createDriverVehicleDocumentReviewLog = async (
    tx,
    {
        driverVehicleDocumentId,
        oldStatus = null,
        newStatus,
        actionBy = null,
        remarks = null,
    },
) =>
    tx.driverVehicleComplianceDocumentReviewLog.create({
        data: {
            driverVehicleDocumentId,
            oldStatus,
            newStatus,
            actionBy,
            remarks,
        },
    });

export const buildDriverVehicleDocumentItems = (configs, documents) => {
    const documentMap = new Map(documents.map((document) => [document.documentConfigId, document]));

    return configs.map((config) => {
        const document = documentMap.get(config.documentConfigId) || null;
        const documentStatus = normalizeDocumentStatus(document?.status);
        const canResubmit = ["REJECTED", "REUPLOAD_REQUESTED"].includes(documentStatus);
        const canEdit = !document || !(documentStatus === "APPROVED" && config.isEditableByEntity === false);

        return formatDriverVehicleDocumentItem({
            config,
            document,
            canEdit,
            canResubmit,
        });
    });
};

export const buildDriverVehicleDocumentSummary = (configs, documents) => {
    const requiredConfigs = configs.filter((config) => config.isRequired);
    const documentMap = new Map(documents.map((document) => [document.documentConfigId, document]));

    const blockingDocuments = [];
    let uploadedRequired = 0;
    let approvedRequired = 0;
    let pendingRequired = 0;
    let rejectedRequired = 0;
    let missingRequired = 0;

    requiredConfigs.forEach((config) => {
        const document = documentMap.get(config.documentConfigId);

        if (!document) {
            missingRequired += 1;
            blockingDocuments.push({
                documentConfigId: config.documentConfigId,
                name: config.name,
                reason: "Missing required document",
            });
            return;
        }

        uploadedRequired += 1;

        const documentStatus = normalizeDocumentStatus(document.status);

        if (documentStatus === "APPROVED") {
            approvedRequired += 1;
            return;
        }

        if (documentStatus === "REJECTED") {
            rejectedRequired += 1;
            blockingDocuments.push({
                documentConfigId: config.documentConfigId,
                name: config.name,
                reason: document.rejectionReason || "Document rejected",
            });
            return;
        }

        pendingRequired += 1;
        blockingDocuments.push({
            documentConfigId: config.documentConfigId,
            name: config.name,
            reason:
                documentStatus === "REUPLOAD_REQUESTED"
                    ? document.rejectionReason || "Reupload requested"
                    : documentStatus === "EXPIRED"
                      ? "Document expired"
                      : "Document pending review",
        });
    });

    let overallStatus = requiredConfigs.length === 0 ? "APPROVED" : "PENDING";
    if (rejectedRequired > 0) {
        overallStatus = "REJECTED";
    } else if (requiredConfigs.length > 0 && approvedRequired === requiredConfigs.length) {
        overallStatus = "APPROVED";
    }

    return formatDriverVehicleDocumentSummary({
        overallStatus,
        totalRequired: requiredConfigs.length,
        uploadedRequired,
        approvedRequired,
        pendingRequired,
        rejectedRequired,
        missingRequired,
        allRequiredUploaded: requiredConfigs.length === 0 || uploadedRequired === requiredConfigs.length,
        allRequiredApproved: requiredConfigs.length === 0 || approvedRequired === requiredConfigs.length,
        blockingDocuments,
    });
};

export const getDriverVehicleDocumentState = async (driverVehicleId, tx = prisma) => {
    const [configs, documents] = await Promise.all([
        getActiveVehicleDocumentConfigs(tx),
        getDriverVehicleComplianceDocuments(driverVehicleId, tx),
    ]);

    return {
        configs,
        documents,
        items: buildDriverVehicleDocumentItems(configs, documents),
        summary: buildDriverVehicleDocumentSummary(configs, documents),
    };
};
