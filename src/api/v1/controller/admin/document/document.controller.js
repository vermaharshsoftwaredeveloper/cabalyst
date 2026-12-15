import {
    badRequest,
    created,
    success,
    notFound,
    unknownError,
} from "../../../helper/response.helper.js";

import {
    addDocumentConfig,
    updateDocumentConfig,
    getDocumentConfig,
    getAllDocumentConfigs,
    deleteDocumentConfig,
    updateDocumentConfigStatus,
    getDocumentTypeOptions,
} from "../../../helper/admin/document/document.helper.js";

import {
    documentConfigNotFoundMessage,
    documentConfigAlreadyExistMessage,
    documentTargetTypeRequiredMessage,
    invalidDocumentTargetTypeMessage,
    invalidDocumentConfigMessage,
    documentNameRequiredMessage,
} from "../../../constants/adminMessage.constant.js";

const isNotFoundMessage = (message) => message === documentConfigNotFoundMessage;

const isBadRequestMessage = (message) =>
    [
        documentConfigAlreadyExistMessage,
        documentTargetTypeRequiredMessage,
        invalidDocumentTargetTypeMessage,
        invalidDocumentConfigMessage,
        documentNameRequiredMessage,
    ].includes(message);

export async function saveDocumentConfig(req, res) {
    try {
        const result = await addDocumentConfig(req.body, req.userId || null);

        if (!result.status) {
            if (isBadRequestMessage(result.message)) {
                return badRequest(res, result.message, result.data);
            }

            return unknownError(res, result.message);
        }

        return created(res, result.message, result.data);
    } catch (error) {
        return unknownError(res, error);
    }
}

export async function updateDocument(req, res) {
    try {
        const documentId = req.params.id || req.body.id;
        const result = await updateDocumentConfig(documentId, req.body, req.userId || null);

        if (!result.status) {
            if (isNotFoundMessage(result.message)) {
                return notFound(res, result.message);
            }

            if (isBadRequestMessage(result.message)) {
                return badRequest(res, result.message, result.data);
            }

            return unknownError(res, result.message);
        }

        const documents = Array.isArray(result.data) ? result.data : result.data?.items || result.data;
        const summary = Array.isArray(documents)
            ? { totalRows: documents.length }
            : result.data?.summary || null;

        return success(res, result.message, { documents, summary });
    } catch (error) {
        return unknownError(res, error);
    }
}

export async function getDocument(req, res) {
    try {
        const result = await getDocumentConfig(req.params.id);

        if (!result.status) {
            if (isNotFoundMessage(result.message)) {
                return notFound(res, result.message);
            }

            return badRequest(res, result.message, result.data);
        }

        const documents = Array.isArray(result.data) ? result.data : result.data?.items || result.data;
        const summary = Array.isArray(documents)
            ? { totalRows: documents.length }
            : result.data?.summary || null;

        return success(res, result.message, { documents, summary });
    } catch (error) {
        return unknownError(res, error);
    }
}

export async function getAllDocuments(req, res) {
    try {
        const isActive =
            req.query.isActive === undefined
                ? undefined
                : String(req.query.isActive).toLowerCase() === "true";

        const result = await getAllDocumentConfigs({
            targetType: req.query.targetType || req.query.type,
            isActive,
        });

        if (!result.status) {
            if (isBadRequestMessage(result.message)) {
                return badRequest(res, result.message, result.data);
            }

            return unknownError(res, result.message);
        }

        return success(res, result.message, {
            documentTypes: result.data,
            summary: {
                totalRows: Array.isArray(result.data) ? result.data.length : 0,
            },
        });
    } catch (error) {
        return unknownError(res, error);
    }
}

export async function deleteDocument(req, res) {
    try {
        const result = await deleteDocumentConfig(req.params.id, req.userId || null);

        if (!result.status) {
            if (isNotFoundMessage(result.message)) {
                return notFound(res, result.message);
            }

            return badRequest(res, result.message, result.data);
        }

        return success(res, result.message);
    } catch (error) {
        return unknownError(res, error);
    }
}

export async function updateDocumentStatus(req, res) {
    try {
        const documentId = req.params.id || req.body.id;
        let isActive;

        if (typeof req.body.isActive === "boolean") {
            isActive = req.body.isActive;
        } else if (typeof req.body.isActive === "string") {
            if (req.body.isActive.toLowerCase() === "true") {
                isActive = true;
            } else if (req.body.isActive.toLowerCase() === "false") {
                isActive = false;
            }
        }

        const result = await updateDocumentConfigStatus(documentId, isActive, req.userId || null);

        if (!result.status) {
            if (isNotFoundMessage(result.message)) {
                return notFound(res, result.message);
            }

            if (isBadRequestMessage(result.message)) {
                return badRequest(res, result.message, result.data);
            }

            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        return unknownError(res, error);
    }
}

export async function getDocumentTypes(req, res) {
    try {
        const result = await getDocumentTypeOptions();

        if (!result.status) {
            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        return unknownError(res, error);
    }
}
