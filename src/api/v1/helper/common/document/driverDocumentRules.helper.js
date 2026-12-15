import prisma from "../../../config/db.js";
import { returnFormatter } from "../../../formatters/common.formatter.js";
import {
    approvedDocumentNotEditableMessage,
    backImageRequiredByRuleMessage,
    documentConfigIdRequiredMessage,
    documentNumberRequiredByRuleMessage,
    driverDocumentNotFoundMessage,
    expiryDateRequiredByRuleMessage,
    frontImageRequiredByRuleMessage,
    inactiveDocumentConfigMessage,
} from "../../../constants/driverMessage.constant.js";
import {
    formatDriverDocumentItem,
    formatDriverDocumentSummary,
} from "../../../formatters/driver/document/driverDocument.formatter.js";

const driverTargetType = "DRIVER";
const documentTableMissingCodes = new Set(["P2021", "P2022"]);
const normalizeDocumentStatus = (value) => String(value || "").toUpperCase();

const isMissingDriverDocumentTableError = (error) =>
    documentTableMissingCodes.has(error?.code);

export const getActiveDriverDocumentConfigs = async (tx = prisma) => {
    let configs = await tx.adminDocumentConfig.findMany({
        where: {
            targetType: driverTargetType,
            isActive: true,
        },
        orderBy: [
            { sortOrder: "asc" },
            { createdAt: "asc" },
        ],
    });

    if (configs && configs.length > 0) {
        return configs;
    }

    const defaultDriverConfigs = [
        {
            name: "Driving License",
            key: "DRIVER_LICENSE",
            targetType: "DRIVER",
            isRequired: true,
            documentNumberRequired: true,
            frontImageRequired: true,
            backImageRequired: true,
            expiryRequired: true,
            expiryAlertBeforeDays: 30,
            isEditableByEntity: true,
            isActive: true,
            sortOrder: 1,
        },
        {
            name: "Aadhaar Card",
            key: "DRIVER_AADHAAR",
            targetType: "DRIVER",
            isRequired: true,
            documentNumberRequired: true,
            frontImageRequired: true,
            backImageRequired: true,
            expiryRequired: false,
            isEditableByEntity: true,
            isActive: true,
            sortOrder: 2,
        },
    ];

    for (const def of defaultDriverConfigs) {
        await tx.adminDocumentConfig.upsert({
            where: { key: def.key },
            update: {
                targetType: "DRIVER",
                isActive: true,
            },
            create: def,
        }).catch(() => null);
    }

    return tx.adminDocumentConfig.findMany({
        where: {
            targetType: driverTargetType,
            isActive: true,
        },
        orderBy: [
            { sortOrder: "asc" },
            { createdAt: "asc" },
        ],
    });
};

export const getDriverDocumentConfigById = async (documentConfigId, tx = prisma) => {
    if (!documentConfigId) {
        return returnFormatter(false, documentConfigIdRequiredMessage, null);
    }

    const config = await tx.adminDocumentConfig.findUnique({
        where: { documentConfigId },
    });

    if (!config || config.targetType !== driverTargetType) {
        return returnFormatter(false, "Document configuration not found", null);
    }

    if (!config.isActive) {
        return returnFormatter(false, inactiveDocumentConfigMessage, null);
    }

    return returnFormatter(true, "Driver document config fetched successfully", config);
};

export const getDriverDocuments = async (driverId, tx = prisma) =>
    tx.driverDocument.findMany({
        where: { driverId },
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

export const getDriverDocumentById = async (documentId, tx = prisma) => {
    const document = await tx.driverDocument.findUnique({
        where: { id: documentId },
        include: {
            documentConfig: true,
            reviewLogs: {
                orderBy: {
                    createdAt: "desc",
                },
            },
        },
    });

    if (!document) {
        return returnFormatter(false, driverDocumentNotFoundMessage, null);
    }

    return returnFormatter(true, "Driver document fetched successfully", document);
};

export const validateDriverDocumentPayloadAgainstConfig = (config, payload, { existingDocument } = {}) => {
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

    return returnFormatter(true, "Driver document payload validated successfully", payload);
};

export const createDriverDocumentReviewLog = async (
    tx,
    {
        driverDocumentId,
        oldStatus = null,
        newStatus,
        actionBy = null,
        remarks = null,
    },
) =>
    tx.driverDocumentReviewLog.create({
        data: {
            driverDocumentId,
            oldStatus,
            newStatus,
            actionBy,
            remarks,
        },
    });

export const buildDriverDocumentItems = (configs, documents) => {
    const documentMap = new Map(documents.map((document) => [document.documentConfigId, document]));

    return configs.map((config) => {
        const document = documentMap.get(config.documentConfigId) || null;
        const canResubmit = ["REJECTED", "REUPLOAD_REQUESTED"].includes(normalizeDocumentStatus(document?.status));
        const canEdit = !document || !(normalizeDocumentStatus(document.status) === "APPROVED" && config.isEditableByEntity === false);

        return formatDriverDocumentItem({
            config,
            document,
            canEdit,
            canResubmit,
        });
    });
};

export const buildDriverDocumentSummary = (configs, documents) => {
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

        if (document.status === "APPROVED") {
            approvedRequired += 1;
            return;
        }

        if (document.status === "REJECTED") {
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
                document.status === "REUPLOAD_REQUESTED"
                    ? document.rejectionReason || "Reupload requested"
                    : document.status === "EXPIRED"
                      ? "Document expired"
                      : "Document pending review",
        });
    });

    let overallStatus = "PENDING";
    if (rejectedRequired > 0) {
        overallStatus = "REJECTED";
    } else if (requiredConfigs.length > 0 && approvedRequired === requiredConfigs.length) {
        overallStatus = "APPROVED";
    }

    return formatDriverDocumentSummary({
        overallStatus,
        totalRequired: requiredConfigs.length,
        uploadedRequired,
        approvedRequired,
        pendingRequired,
        rejectedRequired,
        missingRequired,
        allRequiredUploaded: requiredConfigs.length > 0 && uploadedRequired === requiredConfigs.length,
        allRequiredApproved: requiredConfigs.length > 0 && approvedRequired === requiredConfigs.length,
        blockingDocuments,
    });
};

export const getDriverDocumentState = async (driverId, tx = prisma) => {
    try {
        const [configs, documents] = await Promise.all([
            getActiveDriverDocumentConfigs(tx),
            getDriverDocuments(driverId, tx),
        ]);

        return {
            configs,
            documents,
            items: buildDriverDocumentItems(configs, documents),
            summary: buildDriverDocumentSummary(configs, documents),
        };
    } catch (error) {
        if (isMissingDriverDocumentTableError(error)) {
            console.warn(
                "Driver document tables are missing in the current database. Falling back to empty document state.",
            );

            const configs = [];
            const documents = [];

            return {
                configs,
                documents,
                items: [],
                summary: buildDriverDocumentSummary(configs, documents),
            };
        }

        throw error;
    }
};
