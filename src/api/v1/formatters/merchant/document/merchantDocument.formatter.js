const toNullableDate = (value) => {
    if (!value) return null;
    const date = value instanceof Date ? value : new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
};

export const normalizeMerchantDocumentPayload = (body = {}) => ({
    documentConfigId: body.documentConfigId || body.ruleItemId || body.id || null,
    documentNumber:
        body.documentNumber === undefined || body.documentNumber === null || body.documentNumber === ''
            ? null
            : String(body.documentNumber).trim(),
    frontImageUrl: body.frontImageUrl || null,
    backImageUrl: body.backImageUrl || null,
    expiryDate: toNullableDate(body.expiryDate),
});

export const formatMerchantDocumentRuleItem = (item) => ({
    documentConfigId: item.ruleItemId,
    ruleItemId: item.ruleItemId,
    documentKey: item.documentKey,
    key: item.documentKey,
    title: item.title,
    name: item.title,
    isRequired: item.isRequired,
    isEditableByEntity: item.isEditable,
    editableByDriver: item.isEditable,
    documentNumberRequired: item.documentNumberRequired,
    numberRequired: item.documentNumberRequired,
    frontImageRequired: item.frontImageRequired,
    backImageRequired: item.backImageRequired,
    expiryRequired: item.expiryRequired,
    sortOrder: item.sortOrder ?? null,
    targetType: item.rule?.targetType || item.targetType || null,
    type: item.rule?.targetType || item.targetType || null,
    verificationType: item.verificationType || 'MANUAL',
    isActive: item.rule?.isActive ?? item.isActive ?? true,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
});

export const formatMerchantDocumentRule = (rule) => {
    const firstItem = Array.isArray(rule.items) && rule.items[0] ? rule.items[0] : null;
    return {
        ruleId: rule.ruleId,
        id: rule.ruleId,
        merchantId: rule.merchantId,
        title: firstItem?.title || rule.name,
        targetType: rule.targetType,
        isActive: rule.isActive,
        isRequired: firstItem?.isRequired ?? true,
        isEditable: firstItem?.isEditable ?? true,
        documentNumberRequired: firstItem?.documentNumberRequired ?? false,
        frontImageRequired: firstItem?.frontImageRequired ?? true,
        backImageRequired: firstItem?.backImageRequired ?? false,
        expiryRequired: firstItem?.expiryRequired ?? false,
        sortOrder: firstItem?.sortOrder ?? null,
        createdAt: rule.createdAt,
        updatedAt: rule.updatedAt,
    };
};

export const formatMerchantDocumentLog = (log) => ({
    id: log.reviewLogId || log.id,
    oldStatus: log.oldStatus || null,
    newStatus: log.newStatus,
    actionBy: log.actionBy || null,
    remarks: log.remarks || null,
    createdAt: log.createdAt,
});

export const formatMerchantDocumentItem = ({
    config,
    document,
    canEdit = true,
    canResubmit = false,
}) => ({
    documentId: document?.documentId || document?.id || null,
    documentConfigId: config.documentConfigId,
    ruleItemId: config.ruleItemId || config.documentConfigId,
    name: config.name,
    key: config.key,
    targetType: config.targetType,
    isRequired: config.isRequired,
    documentNumberRequired: config.documentNumberRequired,
    frontImageRequired: config.frontImageRequired,
    backImageRequired: config.backImageRequired,
    expiryRequired: config.expiryRequired,
    expiryAlertBeforeDays: config.expiryAlertBeforeDays ?? null,
    isEditableByEntity: config.isEditableByEntity,
    verificationType: config.verificationType,
    sortOrder: config.sortOrder ?? null,
    documentNumber: document?.documentNumber || null,
    frontImageUrl: document?.frontImageUrl || null,
    backImageUrl: document?.backImageUrl || null,
    expiryDate: document?.expiryDate || null,
    status: document?.status || 'NOT_UPLOADED',
    rejectionReason: document?.rejectionReason || null,
    reviewedBy: document?.reviewedBy || null,
    reviewedAt: document?.reviewedAt || null,
    isUploaded: Boolean(document),
    isMissing: !document,
    canEdit,
    canResubmit,
});

export const formatMerchantDocumentSummary = ({
    overallStatus,
    totalRequired,
    uploadedRequired,
    approvedRequired,
    pendingRequired,
    rejectedRequired,
    missingRequired,
    allRequiredUploaded,
    allRequiredApproved,
    blockingDocuments,
}) => ({
    overallStatus,
    totalRequired,
    uploadedRequired,
    approvedRequired,
    pendingRequired,
    rejectedRequired,
    missingRequired,
    allRequiredUploaded,
    allRequiredApproved,
    blockingDocuments,
});

