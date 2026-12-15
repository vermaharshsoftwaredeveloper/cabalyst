import {
    getDriverSafetyContactsHelper,
    createDriverSafetyContactHelper,
    updateDriverSafetyContactHelper,
    deleteDriverSafetyContactHelper,
    setDriverSafetyPrimaryContactHelper,
    createDriverSafetyAlertHelper,
    getDriverSafetyAlertsHelper,
    getDriverSafetyAlertByIdHelper,
    getDriverSafetyAlertHistoryHelper,
} from "../../../helper/driver/safety/driverSafety.helper.js";

import {
    success,
    created,
    badRequest,
    notFound,
    unknownError,
} from "../../../helper/response.helper.js";

import {
    driverNotFoundMessage,
    driverSafetyAlertValidationFailedMessage,
    driverSafetyAlertNotFoundMessage,
    driverSafetyContactDuplicatePhoneMessage,
    driverSafetyContactLimitReachedMessage,
    driverSafetyContactNotFoundMessage,
    driverSafetyContactValidationFailedMessage,
} from "../../../constants/driverMessage.constant.js";

const badRequestMessages = new Set([
    driverSafetyContactValidationFailedMessage,
    driverSafetyAlertValidationFailedMessage,
    driverSafetyContactLimitReachedMessage,
    driverSafetyContactDuplicatePhoneMessage,
    "Driver ID (uid) is required.",
]);

const notFoundMessages = new Set([
    driverSafetyContactNotFoundMessage,
    driverSafetyAlertNotFoundMessage,
    driverNotFoundMessage,
    "Driver booking not found.",
]);

const handleSafetyError = (res, result) => {
    if (badRequestMessages.has(result.message)) {
        return badRequest(res, result.message, result.data);
    }

    if (notFoundMessages.has(result.message)) {
        return notFound(res, result.message);
    }

    return unknownError(res, result.message);
};

export const getDriverSafetyContacts = async (req, res) => {
    try {
        const result = await getDriverSafetyContactsHelper(req.user);

        if (!result.status) {
            return handleSafetyError(res, result);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error("getDriverSafetyContacts controller error :", error);
        return unknownError(res, error.message);
    }
};

export const createDriverSafetyContact = async (req, res) => {
    try {
        const result = await createDriverSafetyContactHelper(req.user, req.body);

        if (!result.status) {
            return handleSafetyError(res, result);
        }

        return created(res, result.message, result.data);
    } catch (error) {
        console.error("createDriverSafetyContact controller error :", error);
        return unknownError(res, error.message);
    }
};

export const updateDriverSafetyContact = async (req, res) => {
    try {
        const result = await updateDriverSafetyContactHelper(req.user, req.params.contactId, req.body);

        if (!result.status) {
            return handleSafetyError(res, result);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error("updateDriverSafetyContact controller error :", error);
        return unknownError(res, error.message);
    }
};

export const deleteDriverSafetyContact = async (req, res) => {
    try {
        const result = await deleteDriverSafetyContactHelper(req.user, req.params.contactId);

        if (!result.status) {
            return handleSafetyError(res, result);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error("deleteDriverSafetyContact controller error :", error);
        return unknownError(res, error.message);
    }
};

export const setDriverSafetyPrimaryContact = async (req, res) => {
    try {
        const result = await setDriverSafetyPrimaryContactHelper(req.user, req.params.contactId);

        if (!result.status) {
            return handleSafetyError(res, result);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error("setDriverSafetyPrimaryContact controller error :", error);
        return unknownError(res, error.message);
    }
};

export const createDriverSafetyAlert = async (req, res) => {
    try {
        const result = await createDriverSafetyAlertHelper(req.user, req.body);

        if (!result.status) {
            return handleSafetyError(res, result);
        }

        return created(res, result.message, result.data);
    } catch (error) {
        console.error("createDriverSafetyAlert controller error :", error);
        return unknownError(res, error.message);
    }
};

export const getDriverSafetyAlerts = async (req, res) => {
    try {
        const result = await getDriverSafetyAlertsHelper(req.user, req.query.bookingId);

        if (!result.status) {
            return handleSafetyError(res, result);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error("getDriverSafetyAlerts controller error :", error);
        return unknownError(res, error.message);
    }
};

export const getDriverSafetyAlertById = async (req, res) => {
    try {
        const result = await getDriverSafetyAlertByIdHelper(req.user, req.params.alertId);

        if (!result.status) {
            return handleSafetyError(res, result);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error("getDriverSafetyAlertById controller error :", error);
        return unknownError(res, error.message);
    }
};

export const getDriverSafetyAlertHistory = async (req, res) => {
    try {
        const result = await getDriverSafetyAlertHistoryHelper(req.user, req.query);

        if (!result.status) {
            return handleSafetyError(res, result);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error("getDriverSafetyAlertHistory controller error :", error);
        return unknownError(res, error.message);
    }
};
