const toNullableDate = (value) => {
    if (!value) return null;
    const date = value instanceof Date ? value : new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
};

export const normalizeDriverVehicleDocumentPayload = (body = {}) => ({
    driverVehicleId: body.driverVehicleId || body.vehicleId || null,
    documentConfigId: body.documentConfigId || body.configId || null,
    documentNumber:
        body.documentNumber === undefined || body.documentNumber === null || body.documentNumber === ""
            ? null
            : String(body.documentNumber).trim(),
    frontImageUrl: body.frontImageUrl || null,
    backImageUrl: body.backImageUrl || null,
    expiryDate: toNullableDate(body.expiryDate),
});

export const formatDriverVehicleDocumentLog = (log) => ({
    id: log.driverVehicleDocumentReviewLogId,
    oldStatus: log.oldStatus || null,
    newStatus: log.newStatus,
    actionBy: log.actionBy || null,
    remarks: log.remarks || null,
    createdAt: log.createdAt,
});

export const formatDriverVehicleDocumentItem = ({
    config,
    document,
    canEdit = true,
    canResubmit = false,
}) => ({
    documentId: document?.driverVehicleDocumentId || null,
    documentConfigId: config.documentConfigId,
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
    status: document?.status || "NOT_UPLOADED",
    rejectionReason: document?.rejectionReason || null,
    reviewedBy: document?.reviewedBy || null,
    reviewedAt: document?.reviewedAt || null,
    isUploaded: Boolean(document),
    isMissing: !document,
    canEdit,
    canResubmit,
});

export const formatDriverVehicleDocumentSummary = ({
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
