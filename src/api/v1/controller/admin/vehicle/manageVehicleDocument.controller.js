import responseHelper from "../../../helper/response.helper.js";
import {
    approveManageVehicleDocumentHelper,
    approveManageVehicleHelper,
    getManageVehicleDocumentByIdHelper,
    getManageVehicleDocumentLogsHelper,
    getManageVehicleDocumentSummaryHelper,
    getManageVehicleDocumentsHelper,
    rejectManageVehicleDocumentHelper,
    rejectManageVehicleHelper,
    requestReuploadManageVehicleDocumentHelper,
} from "../../../helper/admin/vehicle/manageVehicleDocument.helper.js";
import {
    invalidManageVehicleIdMessage,
    manageVehicleNotFoundMessage,
    rejectionReasonRequiredMessage,
    vehicleApprovalDocumentsPendingMessage,
    vehicleDocumentAlreadyApprovedMessage,
    vehicleDocumentAlreadyRejectedMessage,
    vehicleDocumentIncompleteMessage,
    vehicleDocumentNotFoundMessage,
} from "../../../constants/adminMessage.constant.js";

const badRequestMessages = new Set([
    invalidManageVehicleIdMessage,
    rejectionReasonRequiredMessage,
    vehicleDocumentAlreadyApprovedMessage,
    vehicleDocumentAlreadyRejectedMessage,
    vehicleDocumentIncompleteMessage,
    vehicleApprovalDocumentsPendingMessage,
]);

const handleResult = (res, result) => {
    if (!result.status) {
        if ([vehicleDocumentNotFoundMessage, manageVehicleNotFoundMessage].includes(result.message)) {
            return responseHelper.notFound(res, result.message);
        }

        if (badRequestMessages.has(result.message)) {
            return responseHelper.badRequest(res, result.message, result.data);
        }

        return responseHelper.unknownError(res, result.message);
    }

    return responseHelper.success(res, result.message, result.data);
};

export const getManageVehicleDocuments = async (req, res) => {
    try {
        return handleResult(res, await getManageVehicleDocumentsHelper(req.query.driverVehicleId));
    } catch (error) {
        return responseHelper.unknownError(res, error);
    }
};

export const getManageVehicleDocumentById = async (req, res) => {
    try {
        return handleResult(res, await getManageVehicleDocumentByIdHelper(req.params.documentId));
    } catch (error) {
        return responseHelper.unknownError(res, error);
    }
};

export const getManageVehicleDocumentSummary = async (req, res) => {
    try {
        return handleResult(res, await getManageVehicleDocumentSummaryHelper(req.query.driverVehicleId));
    } catch (error) {
        return responseHelper.unknownError(res, error);
    }
};

export const approveManageVehicleDocument = async (req, res) => {
    try {
        return handleResult(res, await approveManageVehicleDocumentHelper(req.params.documentId, req.body, req.user));
    } catch (error) {
        return responseHelper.unknownError(res, error);
    }
};

export const rejectManageVehicleDocument = async (req, res) => {
    try {
        return handleResult(res, await rejectManageVehicleDocumentHelper(req.params.documentId, req.body, req.user));
    } catch (error) {
        return responseHelper.unknownError(res, error);
    }
};

export const requestManageVehicleDocumentReupload = async (req, res) => {
    try {
        return handleResult(res, await requestReuploadManageVehicleDocumentHelper(req.params.documentId, req.body, req.user));
    } catch (error) {
        return responseHelper.unknownError(res, error);
    }
};

export const getManageVehicleDocumentLogs = async (req, res) => {
    try {
        return handleResult(res, await getManageVehicleDocumentLogsHelper(req.params.documentId));
    } catch (error) {
        return responseHelper.unknownError(res, error);
    }
};

export const approveManageVehicle = async (req, res) => {
    try {
        return handleResult(res, await approveManageVehicleHelper(req.body, req.user));
    } catch (error) {
        return responseHelper.unknownError(res, error);
    }
};

export const rejectManageVehicle = async (req, res) => {
    try {
        return handleResult(res, await rejectManageVehicleHelper(req.body, req.user));
    } catch (error) {
        return responseHelper.unknownError(res, error);
    }
};
