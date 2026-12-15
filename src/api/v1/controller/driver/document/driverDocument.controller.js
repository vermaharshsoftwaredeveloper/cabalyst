import {
    badRequest,
    forbidden,
    notFound,
    sendResponse,
    success,
    unknownError,
} from "../../../helper/response.helper.js";
import {
    getDriverDocumentByIdHelper,
    getDriverDocumentConfigsHelper,
    getDriverDocumentLogsHelper,
    getDriverDocumentsHelper,
    getDriverDocumentSummaryHelper,
    getDriverRejectedDocumentsHelper,
    resubmitDriverDocumentHelper,
    upsertDriverDocumentHelper,
} from "../../../helper/driver/document/driverDocument.helper.js";
import {
    approvedDocumentNotEditableMessage,
    documentConfigIdRequiredMessage,
    documentNumberRequiredByRuleMessage,
    driverAuthenticationRequiredMessage,
    driverDocumentIdRequiredMessage,
    driverDocumentNotFoundMessage,
    driverDocumentResubmitNotAllowedMessage,
    driverIdRequiredMessage,
    driverNotFoundMessage,
    expiryDateRequiredByRuleMessage,
    frontImageRequiredByRuleMessage,
    backImageRequiredByRuleMessage,
    inactiveDocumentConfigMessage,
} from "../../../constants/driverMessage.constant.js";

const sendArrayResponse = (res, result) => sendResponse(res, 200, true, result.message, "", result.data);

const badRequestMessages = new Set([
    driverAuthenticationRequiredMessage,
    driverIdRequiredMessage,
    documentConfigIdRequiredMessage,
    inactiveDocumentConfigMessage,
    documentNumberRequiredByRuleMessage,
    frontImageRequiredByRuleMessage,
    backImageRequiredByRuleMessage,
    expiryDateRequiredByRuleMessage,
    approvedDocumentNotEditableMessage,
    driverDocumentResubmitNotAllowedMessage,
    driverDocumentIdRequiredMessage,
    "Document configuration not found",
]);

const handleResult = (res, result) => {
    if (!result.status) {
        if (
            result.message === driverDocumentNotFoundMessage ||
            result.message === driverNotFoundMessage
        ) {
            return notFound(res, result.message);
        }

        if (String(result.message || "").includes("not linked to a merchant")) {
            return forbidden(res, result.message);
        }

        if (badRequestMessages.has(result.message)) {
            return badRequest(res, result.message, result.data);
        }

        return unknownError(res, result.message);
    }

    if (Array.isArray(result.data)) {
        return sendArrayResponse(res, result);
    }

    return success(res, result.message, result.data);
};

export const getDriverDocumentConfigs = async (req, res) => {
    try {
        return handleResult(res, await getDriverDocumentConfigsHelper(req.user));
    } catch (error) {
        return unknownError(res, error);
    }
};

export const getDriverDocuments = async (req, res) => {
    try {
        return handleResult(res, await getDriverDocumentsHelper(req.user, req.query));
    } catch (error) {
        return unknownError(res, error);
    }
};

export const getDriverDocumentById = async (req, res) => {
    try {
        return handleResult(res, await getDriverDocumentByIdHelper(req.user, req.params.documentId));
    } catch (error) {
        return unknownError(res, error);
    }
};

export const getDriverDocumentSummary = async (req, res) => {
    try {
        return handleResult(res, await getDriverDocumentSummaryHelper(req.user));
    } catch (error) {
        return unknownError(res, error);
    }
};

export const getDriverRejectedDocuments = async (req, res) => {
    try {
        return handleResult(res, await getDriverRejectedDocumentsHelper(req.user));
    } catch (error) {
        return unknownError(res, error);
    }
};

export const upsertDriverDocument = async (req, res) => {
    try {
        return handleResult(res, await upsertDriverDocumentHelper(req.user, req.body));
    } catch (error) {
        return unknownError(res, error);
    }
};

export const resubmitDriverDocument = async (req, res) => {
    try {
        return handleResult(res, await resubmitDriverDocumentHelper(req.user, req.params.documentId, req.body));
    } catch (error) {
        return unknownError(res, error);
    }
};

export const getDriverDocumentLogs = async (req, res) => {
    try {
        return handleResult(res, await getDriverDocumentLogsHelper(req.user, req.params.documentId));
    } catch (error) {
        return unknownError(res, error);
    }
};
