import {
    registerDriverHelper,
    getDriverByIdHelper,
    getDriverMeHelper,
    getDriverSummaryHelper,
    getAllDriversHelper,
    updateDriverHelper,
    softDeleteDriverHelper,
    recoverDriverHelper,
} from '../../../helper/driver/driverProfile/driverProfile.helper.js';
import { getDriverDashboardSummaryHelper } from '../../../helper/driver/driverProfile/driverDashboard.helper.js';

import {
    success,
    created,
    badRequest,
    notFound,
    unknownError,
} from '../../../helper/response.helper.js';
import {
    allDriverRegistrationFieldsRequiredMessage,
    driverAuthenticationRequiredMessage,
    driverIdRequiredMessage,
    driverNotFoundMessage,
    driverValidationFailedMessage,
    noDriverUpdateDataMessage,
    driverAlreadyExistsMessage,
    driverAccountNotMarkedForDeletionMessage,
} from '../../../constants/driverMessage.constant.js';
import { resolveDriverId } from '../../../helper/driver/common/driverContext.helper.js';
import {
    invalidReferralCodeMessage,
    referralSelfUseMessage,
    referralUsageLimitReachedMessage,
} from '../../../helper/common/referral/referral.helper.js';
import {
    merchantAuthMerchantInactiveMessage,
    merchantAuthMerchantNotFoundMessage,
} from '../../../helper/merchant/auth/merchantAuthMode.helper.js';
import {
    requestAccountDeletionHelper,
    recoverAccountHelper,
} from '../../../helper/user/userProfile/profile.helper.js';

export const registerDriver = async (req, res) => {
    try {
        const result = await registerDriverHelper(req.body, req);

        if (!result.status) {
            if (
                result.message === allDriverRegistrationFieldsRequiredMessage ||
                result.message === 'firstName, lastName, profilePic, dateOfBirth, gender, phoneNo and countryCode are required.' ||
                result.message === 'firstName, lastName, profilePic, dateOfBirth, gender, phoneNo, countryCode and password are required.' ||
                result.message === 'Driver already exists with the provided phone number or email.' ||
                result.message === merchantAuthMerchantNotFoundMessage ||
                result.message === invalidReferralCodeMessage ||
                result.message === referralUsageLimitReachedMessage ||
                result.message === referralSelfUseMessage
            ) {
                return badRequest(res, result.message, result.data);
            }

            if (result.message === merchantAuthMerchantInactiveMessage) {
                return badRequest(res, result.message, result.data);
            }

            return unknownError(res, result.message);
        }

        return created(res, result.message, result.data);
    } catch (error) {
        console.error('registerDriver controller error :', error);
        return unknownError(res, error.message);
    }
};

export const getDriverById = async (req, res) => {
    try {
        const result = await getDriverByIdHelper(req.params.uid);

        if (!result.status) {
            if (result.message === 'Driver ID (uid) is required.') {
                return badRequest(res, result.message, result.data);
            }

            if (result.message === 'Driver not found.') {
                return notFound(res, result.message);
            }

            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error('getDriverById controller error :', error);
        return unknownError(res, error.message);
    }
};

export const getDriverMe = async (req, res) => {
    try {
        const result = await getDriverMeHelper(req.user);

        if (!result.status) {
            if (
                result.message === driverAuthenticationRequiredMessage ||
                result.message === driverIdRequiredMessage
            ) {
                return badRequest(res, result.message, result.data);
            }

            if (result.message === driverNotFoundMessage) {
                return notFound(res, result.message);
            }

            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error('getDriverMe controller error :', error);
        return unknownError(res, error.message);
    }
};

export const getDriverSummary = async (req, res) => {
    try {
        const result = await getDriverSummaryHelper(req.user);

        if (!result.status) {
            if (
                result.message === driverAuthenticationRequiredMessage ||
                result.message === driverIdRequiredMessage
            ) {
                return badRequest(res, result.message, result.data);
            }

            if (result.message === driverNotFoundMessage) {
                return notFound(res, result.message);
            }

            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error('getDriverSummary controller error :', error);
        return unknownError(res, error.message);
    }
};

export const getDriverDashboardSummary = async (req, res) => {
    try {
        const result = await getDriverDashboardSummaryHelper(req.user);

        if (!result.status) {
            if (
                result.message === driverAuthenticationRequiredMessage ||
                result.message === driverIdRequiredMessage
            ) {
                return badRequest(res, result.message, result.data);
            }

            if (result.message === driverNotFoundMessage) {
                return notFound(res, result.message);
            }

            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error('getDriverDashboardSummary controller error :', error);
        return unknownError(res, error.message);
    }
};

export const getAllDrivers = async (req, res) => {
    try {
        const result = await getAllDriversHelper(req.query);

        if (!result.status) {
            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error('getAllDrivers controller error :', error);
        return unknownError(res, error.message);
    }
};

export const updateDriver = async (req, res) => {
    try {
        const result = await updateDriverHelper(req.params.uid, req.body);

        if (!result.status) {
            if (
                result.message === 'Driver ID (uid) is required.' ||
                result.message === 'No driver update data was provided.' ||
                result.message === 'Driver already exists with the provided phone number or email.' ||
                result.message === 'Validation failed.'
            ) {
                return badRequest(res, result.message, result.data);
            }

            if (result.message === 'Driver not found.') {
                return notFound(res, result.message);
            }

            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error('updateDriver controller error :', error);
        return unknownError(res, error.message);
    }
};

export const updateDriverMe = async (req, res) => {
    try {
        const driverId = resolveDriverId(req.user);

        if (!driverId) {
            return badRequest(res, driverAuthenticationRequiredMessage);
        }

        const { status, onboardingStatus, isBlockedByAdmin, blockReason, ...allowedUpdates } = req.body || {};

        const result = await updateDriverHelper(driverId, allowedUpdates);

        if (!result.status) {
            if (
                result.message === 'Driver ID (uid) is required.' ||
                result.message === driverIdRequiredMessage ||
                result.message === 'No driver update data was provided.' ||
                result.message === noDriverUpdateDataMessage ||
                result.message === 'Driver already exists with the provided phone number or email.' ||
                result.message === driverAlreadyExistsMessage ||
                result.message === 'Validation failed.' ||
                result.message === driverValidationFailedMessage
            ) {
                return badRequest(res, result.message, result.data);
            }

            if (result.message === 'Driver not found.' || result.message === driverNotFoundMessage) {
                return notFound(res, result.message);
            }

            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error('updateDriverMe controller error :', error);
        return unknownError(res, error.message);
    }
};

export const softDeleteDriver = async (req, res) => {
    try {
        const driverId = resolveDriverId(req.user) || req.params?.uid;

        if (!driverId) {
            return badRequest(res, driverAuthenticationRequiredMessage);
        }

        const result = await softDeleteDriverHelper(driverId);

        if (!result.status) {
            if (result.message === 'Driver ID (uid) is required.' || result.message === driverIdRequiredMessage) {
                return badRequest(res, result.message, result.data);
            }

            if (result.message === 'Driver not found.' || result.message === driverNotFoundMessage) {
                return notFound(res, result.message);
            }

            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error('softDeleteDriver controller error :', error);
        return unknownError(res, error.message);
    }
};

export const recoverDriver = async (req, res) => {
    try {
        const driverId = resolveDriverId(req.user) || req.params?.uid;

        if (!driverId) {
            return badRequest(res, driverAuthenticationRequiredMessage);
        }

        const result = await recoverDriverHelper(driverId);

        if (!result.status) {
            if (
                result.message === 'Driver ID (uid) is required.' ||
                result.message === driverIdRequiredMessage ||
                result.message === 'Driver account is not marked for deletion.' ||
                result.message === driverAccountNotMarkedForDeletionMessage
            ) {
                return badRequest(res, result.message, result.data);
            }

            if (result.message === 'Driver not found.' || result.message === driverNotFoundMessage) {
                return notFound(res, result.message);
            }

            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error('recoverDriver controller error :', error);
        return unknownError(res, error.message);
    }
};

export const requestDriverAccountDeletion = async (req, res) => {
    try {
        const result = await requestAccountDeletionHelper(req.user);

        if (!result.status) {
            return badRequest(res, result.message, result.data);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error('requestDriverAccountDeletion controller error :', error);
        return unknownError(res, error.message);
    }
};

export const recoverDriverAccount = async (req, res) => {
    try {
        const result = await recoverAccountHelper(req.user);

        if (!result.status) {
            return badRequest(res, result.message, result.data);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error('recoverDriverAccount controller error :', error);
        return unknownError(res, error.message);
    }
};

