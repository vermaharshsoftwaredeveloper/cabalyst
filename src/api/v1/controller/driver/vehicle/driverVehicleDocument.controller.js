import {
    badRequest,
    forbidden,
    notFound,
    success,
    unknownError,
} from "../../../helper/response.helper.js";
import {
    getDriverVehicleDocumentByIdHelper,
    getDriverVehicleDocumentConfigsHelper,
    getDriverVehicleDocumentLogsHelper,
    getDriverVehicleDocumentSummaryHelper,
    getDriverVehicleDocumentsHelper,
    resubmitDriverVehicleDocumentHelper,
    upsertDriverVehicleDocumentHelper,
} from "../../../helper/driver/vehicle/driverVehicleDocument.helper.js";
import {
    approvedDocumentNotEditableMessage,
    backImageRequiredByRuleMessage,
    documentConfigIdRequiredMessage,
    documentNumberRequiredByRuleMessage,
    driverAuthenticationRequiredMessage,
    driverIdRequiredMessage,
    driverVehicleDocumentIdRequiredMessage,
    driverVehicleDocumentNotFoundMessage,
    driverVehicleDocumentResubmitNotAllowedMessage,
    driverVehicleIdRequiredMessage,
    driverVehicleNotFoundMessage,
    driverNotFoundMessage,
    expiryDateRequiredByRuleMessage,
    frontImageRequiredByRuleMessage,
    inactiveDocumentConfigMessage,
} from "../../../constants/driverMessage.constant.js";

const badRequestMessages = new Set([
    driverAuthenticationRequiredMessage,
    driverIdRequiredMessage,
    driverVehicleIdRequiredMessage,
    documentConfigIdRequiredMessage,
    inactiveDocumentConfigMessage,
    documentNumberRequiredByRuleMessage,
    frontImageRequiredByRuleMessage,
    backImageRequiredByRuleMessage,
    expiryDateRequiredByRuleMessage,
    approvedDocumentNotEditableMessage,
    driverVehicleDocumentResubmitNotAllowedMessage,
    driverVehicleDocumentIdRequiredMessage,
    "Document configuration not found",
]);

const handleResult = (res, result) => {
    if (!result.status) {
        if (
            result.message === driverVehicleDocumentNotFoundMessage ||
            result.message === driverVehicleNotFoundMessage ||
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

    return success(res, result.message, result.data);
};

export const getDriverVehicleDocumentConfigs = async (req, res) => {
    try {
        return handleResult(res, await getDriverVehicleDocumentConfigsHelper(req.user, req.query));
    } catch (error) {
        return unknownError(res, error);
    }
};

export const getDriverVehicleDocuments = async (req, res) => {
    try {
        return handleResult(res, await getDriverVehicleDocumentsHelper(req.user, req.query.driverVehicleId));
    } catch (error) {
        return unknownError(res, error);
    }
};

export const getDriverVehicleDocumentById = async (req, res) => {
    try {
        return handleResult(res, await getDriverVehicleDocumentByIdHelper(req.user, req.params.documentId));
    } catch (error) {
        return unknownError(res, error);
    }
};

export const getDriverVehicleDocumentSummary = async (req, res) => {
    try {
        return handleResult(res, await getDriverVehicleDocumentSummaryHelper(req.user, req.query.driverVehicleId));
    } catch (error) {
        return unknownError(res, error);
    }
};

export const upsertDriverVehicleDocument = async (req, res) => {
    try {
        return handleResult(res, await upsertDriverVehicleDocumentHelper(req.user, req.body));
    } catch (error) {
        return unknownError(res, error);
    }
};

export const resubmitDriverVehicleDocument = async (req, res) => {
    try {
        return handleResult(res, await resubmitDriverVehicleDocumentHelper(req.user, req.params.documentId, req.body));
    } catch (error) {
        return unknownError(res, error);
    }
};

export const getDriverVehicleDocumentLogs = async (req, res) => {
    try {
        return handleResult(res, await getDriverVehicleDocumentLogsHelper(req.user, req.params.documentId));
    } catch (error) {
        return unknownError(res, error);
    }
};
