const slugifyDocumentKey = (value = "") =>
    value
        .toString()
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "_")
        .replace(/^_+|_+$/g, "");

const toBoolean = (value, fallback = undefined) => {
    if (typeof value === "boolean") {
        return value;
    }

    if (typeof value === "string") {
        if (value.toLowerCase() === "true") {
            return true;
        }

        if (value.toLowerCase() === "false") {
            return false;
        }
    }

    return fallback;
};

export function normalizeDocumentConfigPayload(body = {}, { isUpdate = false } = {}) {
    const targetType = body.targetType || body.type || body.appliesTo;
    const name = typeof body.name === "string" ? body.name.trim() : body.name;

    const normalized = {
        name,
        targetType,
        documentNumberRequired: toBoolean(
            body.documentNumberRequired ?? body.numberRequired,
            isUpdate ? undefined : false,
        ),
        frontImageRequired: toBoolean(
            body.frontImageRequired,
            isUpdate ? undefined : true,
        ),
        backImageRequired: toBoolean(
            body.backImageRequired,
            isUpdate ? undefined : false,
        ),
        isEditableByEntity: toBoolean(
            body.isEditableByEntity ?? body.editableByDriver ?? body.documentEditableByDriver,
            isUpdate ? undefined : true,
        ),
        isRequired: toBoolean(body.isRequired ?? body.required, isUpdate ? undefined : true),
        isActive: toBoolean(body.isActive ?? body.status, isUpdate ? undefined : true),
        sortOrder:
            body.sortOrder === undefined || body.sortOrder === null || body.sortOrder === ""
                ? undefined
                : Number(body.sortOrder),
        expiryRequired: toBoolean(body.expiryRequired, isUpdate ? undefined : false),
        expiryAlertBeforeDays:
            body.expiryAlertBeforeDays === undefined ||
            body.expiryAlertBeforeDays === null ||
            body.expiryAlertBeforeDays === ""
                ? undefined
                : Number(body.expiryAlertBeforeDays),
        verificationType: body.verificationType,
        allowedFileTypes: body.allowedFileTypes,
        maxFileSizeMb:
            body.maxFileSizeMb === undefined || body.maxFileSizeMb === null || body.maxFileSizeMb === ""
                ? undefined
                : Number(body.maxFileSizeMb),
    };

    if (!isUpdate) {
        normalized.key = body.key?.trim() || `${slugifyDocumentKey(name)}_${String(targetType || "").toLowerCase()}`;
    }

    return normalized;
}

export function createDocumentConfigData(body = {}) {
    return normalizeDocumentConfigPayload(body);
}

export function updateDocumentConfigData(body = {}) {
    const normalized = normalizeDocumentConfigPayload(body, { isUpdate: true });

    return Object.fromEntries(
        Object.entries(normalized).filter(([, value]) => value !== undefined),
    );
}

export function documentConfigResponseFormatter(documentConfig) {
    if (!documentConfig) {
        return documentConfig;
    }

    return {
        id: documentConfig.documentConfigId,
        name: documentConfig.name,
        key: documentConfig.key,
        targetType: documentConfig.targetType,
        type: documentConfig.targetType,
        documentNumberRequired: documentConfig.documentNumberRequired,
        numberRequired: documentConfig.documentNumberRequired,
        frontImageRequired: documentConfig.frontImageRequired,
        backImageRequired: documentConfig.backImageRequired,
        isEditableByEntity: documentConfig.isEditableByEntity,
        editableByDriver: documentConfig.isEditableByEntity,
        isRequired: documentConfig.isRequired,
        isActive: documentConfig.isActive,
        sortOrder: documentConfig.sortOrder,
        expiryRequired: documentConfig.expiryRequired,
        expiryAlertBeforeDays: documentConfig.expiryAlertBeforeDays,
        verificationType: documentConfig.verificationType,
        allowedFileTypes: documentConfig.allowedFileTypes,
        maxFileSizeMb: documentConfig.maxFileSizeMb,
        createdAt: documentConfig.createdAt,
        updatedAt: documentConfig.updatedAt,
    };
}

