import prisma from '../../../config/db.js';
import { returnFormatter } from '../../../formatters/common.formatter.js';
import {
    approvedDocumentNotEditableMessage,
    backImageRequiredByRuleMessage,
    documentConfigIdRequiredMessage,
    documentNumberRequiredByRuleMessage,
    driverDocumentNotFoundMessage,
    driverVehicleDocumentNotFoundMessage,
    expiryDateRequiredByRuleMessage,
    frontImageRequiredByRuleMessage,
    inactiveDocumentConfigMessage,
} from '../../../constants/driverMessage.constant.js';
import {
    formatMerchantDocumentItem,
    formatMerchantDocumentLog,
    formatMerchantDocumentSummary,
    normalizeMerchantDocumentPayload,
} from '../../../formatters/merchant/document/merchantDocument.formatter.js';

const normalizeDocumentStatus = (value) => String(value || '').toUpperCase();
const merchantDocumentTargetTypes = new Set(['DRIVER', 'VEHICLE']);

/**
 * Resolves the onboarding approval cutoff timestamp used to grandfather
 * unsubmitted document rules added after a driver was already approved.
 */
export const resolveDriverDocumentApprovalCutoff = (driver) => {
    if (
        !driver ||
        String(driver.status || '').toUpperCase() !== 'ACTIVE' ||
        String(driver.onboardingStatus || '').toUpperCase() !== 'COMPLETED'
    ) {
        return null;
    }

    return driver.approvedAt || driver.updatedAt || driver.createdAt || null;
};

const isRuleCreatedAfterApproval = (config, approvedAtMs) => {
    if (!Number.isFinite(approvedAtMs) || !config?.ruleCreatedAt) {
        return false;
    }
    const ruleCreatedAtMs = new Date(config.ruleCreatedAt).getTime();
    return Number.isFinite(ruleCreatedAtMs) && ruleCreatedAtMs > approvedAtMs;
};

const getDocumentModelMap = {
    DRIVER: {
        document: 'merchantDriverDocument',
        reviewLog: 'merchantDriverDocumentReviewLog',
        notFoundMessage: driverDocumentNotFoundMessage,
    },
    VEHICLE: {
        document: 'merchantVehicleDocument',
        reviewLog: 'merchantVehicleDocumentReviewLog',
        notFoundMessage: driverVehicleDocumentNotFoundMessage,
    },
};

const getConfigDocumentMessage = (targetType) =>
    targetType === 'VEHICLE' ? driverVehicleDocumentNotFoundMessage : driverDocumentNotFoundMessage;

const getMerchantDocumentModels = (targetType) => getDocumentModelMap[targetType] || getDocumentModelMap.DRIVER;

const getDocumentInclude = (targetType) => {
    const include = {
        rule: {
            include: {
                items: {
                    orderBy: [
                        { sortOrder: 'asc' },
                        { createdAt: 'asc' },
                    ],
                },
            },
        },
        ruleItem: {
            include: {
                rule: true,
            },
        },
        reviewLogs: {
            orderBy: {
                createdAt: 'desc',
            },
        },
    };

    if (targetType === 'VEHICLE') {
        include.vehicle = {
            include: {
                driverProfile: {
                    select: {
                        driverId: true,
                        firstName: true,
                        lastName: true,
                    },
                },
                merchant: {
                    select: {
                        merchantId: true,
                        code: true,
                        name: true,
                    },
                },
            },
        };
    }

    if (targetType === 'DRIVER') {
        include.driver = {
            select: {
                driverId: true,
                firstName: true,
                lastName: true,
            },
        };
    }

    return include;
};

export const getMerchantDocumentConfigInclude = () => ({
    items: {
        orderBy: [
            { sortOrder: 'asc' },
            { createdAt: 'asc' },
        ],
    },
});

export const getActiveMerchantDocumentRules = async (merchantId, targetType, tx = prisma, filters = {}) => {
    if (!merchantId || !merchantDocumentTargetTypes.has(targetType)) {
        return [];
    }

    const vehicleCategoryFilter = filters.vehicleCategoryId
        ? {
            OR: [
                { vehicleCategoryId: null },
                { vehicleCategoryId: filters.vehicleCategoryId },
            ],
        }
        : {};

    return tx.merchantDocumentRule.findMany({
        where: {
            merchantId,
            targetType,
            isActive: true,
            ...vehicleCategoryFilter,
        },
        include: getMerchantDocumentConfigInclude(),
        orderBy: [
            { createdAt: 'asc' },
        ],
    });
};

export const getMerchantDocumentRuleItemById = async (merchantId, ruleItemId, targetType, tx = prisma) => {
    if (!merchantId || !ruleItemId || !merchantDocumentTargetTypes.has(targetType)) {
        return returnFormatter(false, documentConfigIdRequiredMessage, null);
    }

    const ruleItem = await tx.merchantDocumentRuleItem.findFirst({
        where: {
            OR: [
                { ruleItemId },
                { ruleId: ruleItemId }
            ],
            rule: {
                merchantId,
                targetType,
                isActive: true,
            },
        },
        include: {
            rule: true,
        },
    });

    if (!ruleItem) {
        return returnFormatter(false, getConfigDocumentMessage(targetType), null);
    }

    if (!ruleItem.rule.isActive) {
        return returnFormatter(false, inactiveDocumentConfigMessage, null);
    }

    return returnFormatter(true, 'Merchant document rule item fetched successfully', ruleItem);
};

export const validateMerchantDocumentPayloadAgainstRule = (config, payload, { existingDocument } = {}) => {
    if (normalizeDocumentStatus(existingDocument?.status) === 'APPROVED' && config?.isEditableByEntity === false) {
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

    return returnFormatter(true, 'Merchant document payload validated successfully', payload);
};

export const createMerchantDocumentReviewLog = async (
    tx,
    targetType,
    {
        documentId,
        oldStatus = null,
        newStatus,
        actionBy = null,
        remarks = null,
    },
) => {
    const models = getMerchantDocumentModels(targetType);
    return tx[models.reviewLog].create({
        data: {
            documentId,
            oldStatus,
            newStatus,
            actionBy,
            remarks,
        },
    });
};

const getMerchantDocumentSubmissionModels = (targetType) => getMerchantDocumentModels(targetType);

export const getMerchantDocumentById = async (targetType, documentId, tx = prisma) => {
    const models = getMerchantDocumentSubmissionModels(targetType);
    const document = await tx[models.document].findUnique({
        where: { documentId },
        include: getDocumentInclude(targetType),
    });

    if (!document) {
        return returnFormatter(false, models.notFoundMessage, null);
    }

    return returnFormatter(true, 'Merchant document fetched successfully', document);
};

export const getMerchantDocumentState = async ({
    merchantId,
    ownerId,
    targetType,
    tx = prisma,
    filters = {},
    approvedAt = null,
}) => {
    if (!merchantId || !merchantDocumentTargetTypes.has(targetType)) {
        return {
            rules: [],
            documents: [],
            items: [],
            summary: formatMerchantDocumentSummary({
                overallStatus: 'APPROVED',
                totalRequired: 0,
                uploadedRequired: 0,
                approvedRequired: 0,
                pendingRequired: 0,
                rejectedRequired: 0,
                missingRequired: 0,
                allRequiredUploaded: true,
                allRequiredApproved: true,
                blockingDocuments: [],
            }),
        };
    }

    const [rules, documents] = await Promise.all([
        getActiveMerchantDocumentRules(merchantId, targetType, tx, filters),
        ownerId
            ? tx[getMerchantDocumentModels(targetType).document].findMany({
                where: {
                    merchantId,
                    ...(targetType === 'DRIVER'
                        ? { driverId: ownerId }
                        : { vehicleId: ownerId }),
                },
                include: getDocumentInclude(targetType),
                orderBy: {
                    createdAt: 'asc',
                },
            }).catch(() => [])
            : Promise.resolve([]),
    ]);

    const configItems = rules.flatMap((rule) =>
        rule.items.map((item) =>
            ({
                documentConfigId: item.ruleItemId,
                ruleItemId: item.ruleItemId,
                name: item.title,
                key: item.documentKey,
                targetType: rule.targetType,
                isRequired: item.isRequired,
                documentNumberRequired: item.documentNumberRequired,
                frontImageRequired: item.frontImageRequired,
                backImageRequired: item.backImageRequired,
                expiryRequired: item.expiryRequired,
                expiryAlertBeforeDays: null,
                isEditableByEntity: item.isEditable,
                verificationType: 'MANUAL',
                sortOrder: item.sortOrder ?? null,
                ruleId: rule.ruleId,
                ruleCreatedAt: item.createdAt || rule.createdAt || null,
            }),
        ),
    );

    const documentMap = new Map(documents.map((document) => [document.ruleItemId, document]));
    const approvedAtMs = approvedAt ? new Date(approvedAt).getTime() : null;

    // Grandfather unsubmitted rules created after an already-approved driver's onboarding approval
    const visibleConfigs = configItems.filter((config) => {
        const document = documentMap.get(config.ruleItemId);
        if (!document && isRuleCreatedAfterApproval(config, approvedAtMs)) {
            return false;
        }
        return true;
    });

    const items = visibleConfigs.map((config) => {
        const document = documentMap.get(config.ruleItemId) || null;
        const documentStatus = normalizeDocumentStatus(document?.status);
        const canResubmit = ['REJECTED', 'REUPLOAD_REQUESTED'].includes(documentStatus);
        const canEdit = !document || !(documentStatus === 'APPROVED' && config.isEditableByEntity === false);

        return formatMerchantDocumentItem({
            config,
            document,
            canEdit,
            canResubmit,
        });
    });

    const requiredConfigs = visibleConfigs.filter((config) => Boolean(config.isRequired));
    const blockingDocuments = [];
    let uploadedRequired = 0;
    let approvedRequired = 0;
    let pendingRequired = 0;
    let rejectedRequired = 0;
    let missingRequired = 0;

    requiredConfigs.forEach((config) => {
        const document = documentMap.get(config.ruleItemId);

        if (!document) {
            missingRequired += 1;
            blockingDocuments.push({
                documentConfigId: config.documentConfigId,
                name: config.name,
                reason: 'Missing required document',
            });
            return;
        }

        uploadedRequired += 1;

        const documentStatus = normalizeDocumentStatus(document.status);

        if (documentStatus === 'APPROVED') {
            approvedRequired += 1;
            return;
        }

        if (documentStatus === 'REJECTED') {
            rejectedRequired += 1;
            blockingDocuments.push({
                documentConfigId: config.documentConfigId,
                name: config.name,
                reason: document.rejectionReason || 'Document rejected',
            });
            return;
        }

        pendingRequired += 1;
        blockingDocuments.push({
            documentConfigId: config.documentConfigId,
            name: config.name,
            reason:
                documentStatus === 'REUPLOAD_REQUESTED'
                    ? document.rejectionReason || 'Reupload requested'
                    : documentStatus === 'EXPIRED'
                      ? 'Document expired'
                      : 'Document pending review',
        });
    });

    let overallStatus = requiredConfigs.length === 0 ? 'APPROVED' : 'PENDING';
    if (rejectedRequired > 0) {
        overallStatus = 'REJECTED';
    } else if (requiredConfigs.length > 0 && approvedRequired === requiredConfigs.length) {
        overallStatus = 'APPROVED';
    }

    return {
        rules,
        documents,
        items,
        summary: formatMerchantDocumentSummary({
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
        }),
    };
};

export const normalizeMerchantDocumentPayloadForSubmission = normalizeMerchantDocumentPayload;
