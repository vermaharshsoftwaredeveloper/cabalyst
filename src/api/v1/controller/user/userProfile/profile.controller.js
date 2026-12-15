import {
    meHelper,
    updateFcmTokenHelper,
    requestAccountDeletionHelper,
    recoverAccountHelper,
    createFavoriteLocationHelper,
    getFavoriteLocationsHelper,
    updateFavoriteLocationHelper,
    deleteFavoriteLocationHelper,
    createSavedLocationHelper,
    getSavedLocationsHelper,
    updateSavedLocationHelper,
    deleteSavedLocationHelper,
    getNotificationHistoryHelper,
    getUnreadCountHelper,
    markNotificationsAsReadHelper,
    markNotificationAsReadHelper,
    sendBookingNotificationHelper,
    getWalletHelper,
    getWalletHistoryHelper,
    getRewardHistoryHelper,
    getPaymentMethodsHelper,
    createPaymentMethodSetupIntentHelper,
    syncSavedPaymentMethodHelper,
    createPaymentMethodHelper,
    deletePaymentMethodHelper,
    setDefaultPaymentMethodHelper,
    getEmergencyContactsHelper,
    createEmergencyContactHelper,
    updateEmergencyContactHelper,
    deleteEmergencyContactHelper,
    getUserSettingsHelper,
    updateUserSettingsHelper,
} from '../../../helper/user/userProfile/profile.helper.js';

import {
    success,
    created,
    badRequest,
    notFound,
    forbidden,
    unknownError,
} from '../../../helper/response.helper.js';

import {
    driverInAppChatDisabledMessage,
    emergencyContactAlreadyExistsMessage,
    emergencyContactNotFoundMessage,
    emergencyContactMaxLimitReachedMessage,
    emergencyContactValidationFailedMessage,
} from '../../../constants/userMessage.constant.js';



export const meController = async (req, res) => {
    try {
        const result = await meHelper(req.user, req.authType);

        if (!result.status) {
            if (result.message === 'Unauthorized: User data not found.') {
                return badRequest(res, result.message, result.data);
            }

            if (result.message === 'User profile not found.') {
                return notFound(res, result.message);
            }

            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error('meController error :', error);
        return unknownError(res, error.message);
    }
};

export const updateFcmToken = async (req, res) => {
    try {
        const result = await updateFcmTokenHelper(req.user, req.body);

        if (!result.status) {
            if (
                result.message === 'Validation failed.' ||
                result.message === 'User authentication is invalid.'
            ) {
                return badRequest(res, result.message, result.data);
            }

            if (result.message === 'A conflict occurred while updating the token. Please try again.') {
                return badRequest(res, result.message, result.data);
            }

            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error('updateFcmToken controller error :', error);
        return unknownError(res, error.message);
    }
};

export const requestAccountDeletion = async (req, res) => {
    try {
        const result = await requestAccountDeletionHelper(req.user);

        if (!result.status) {
            if (result.message === 'Your account is already marked for deletion.') {
                return badRequest(res, result.message, result.data);
            }

            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error('requestAccountDeletion controller error :', error);
        return unknownError(res, error.message);
    }
};

export const recoverAccount = async (req, res) => {
    try {
        const result = await recoverAccountHelper(req.user);

        if (!result.status) {
            if (
                result.message === 'Your account is already active and not marked for deletion.' ||
                result.message.includes('expired')
            ) {
                return badRequest(res, result.message, result.data);
            }

            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error('recoverAccount controller error :', error);
        return unknownError(res, error.message);
    }
};

export const createFavoriteLocation = async (req, res) => {
    try {
        const result = await createFavoriteLocationHelper(req.user, req.body);

        if (!result.status) {
            if (result.message && result.message.includes('required')) {
                return badRequest(res, result.message, result.data);
            }

            return unknownError(res, result.message);
        }

        return created(res, result.message, result.data);
    } catch (error) {
        console.error('createFavoriteLocation controller error :', error);
        return unknownError(res, error.message);
    }
};

export const getFavoriteLocations = async (req, res) => {
    try {
        const result = await getFavoriteLocationsHelper(req.user);

        if (!result.status) {
            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error('getFavoriteLocations controller error :', error);
        return unknownError(res, error.message);
    }
};

export const updateFavoriteLocation = async (req, res) => {
    try {
        const result = await updateFavoriteLocationHelper(req.user, req.params.locationId, req.body);

        if (!result.status) {
            if (result.message && (result.message.includes('not found') || result.message.includes('permission'))) {
                return notFound(res, result.message);
            }

            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error('updateFavoriteLocation controller error :', error);
        return unknownError(res, error.message);
    }
};

export const deleteFavoriteLocation = async (req, res) => {
    try {
        const result = await deleteFavoriteLocationHelper(req.user, req.params.locationId);

        if (!result.status) {
            if (result.message && (result.message.includes('not found') || result.message.includes('permission'))) {
                return notFound(res, result.message);
            }

            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error('deleteFavoriteLocation controller error :', error);
        return unknownError(res, error.message);
    }
};

// ======================== SAVED LOCATIONS CONTROLLERS ========================

export const createSavedLocation = async (req, res) => {
    try {
        const result = await createSavedLocationHelper(req.user, req.body);

        if (!result.status) {
            if (result.message && (result.message.includes('required') || result.message.includes('already exists'))) {
                return badRequest(res, result.message, result.data);
            }

            return unknownError(res, result.message);
        }

        return created(res, result.message, result.data);
    } catch (error) {
        console.error('createSavedLocation controller error :', error);
        return unknownError(res, error.message);
    }
};

export const getSavedLocations = async (req, res) => {
    try {
        const result = await getSavedLocationsHelper(req.user);

        if (!result.status) {
            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error('getSavedLocations controller error :', error);
        return unknownError(res, error.message);
    }
};

export const updateSavedLocation = async (req, res) => {
    try {
        const result = await updateSavedLocationHelper(req.user, req.params.savedLocationId || req.params.locationId, req.body);

        if (!result.status) {
            if (result.message && (result.message.includes('not found') || result.message.includes('permission'))) {
                return notFound(res, result.message);
            }

            if (result.message && (result.message.includes('required') || result.message.includes('already exists'))) {
                return badRequest(res, result.message, result.data);
            }

            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error('updateSavedLocation controller error :', error);
        return unknownError(res, error.message);
    }
};

export const deleteSavedLocation = async (req, res) => {
    try {
        const result = await deleteSavedLocationHelper(req.user, req.params.savedLocationId || req.params.locationId);

        if (!result.status) {
            if (result.message && (result.message.includes('not found') || result.message.includes('permission'))) {
                return notFound(res, result.message);
            }

            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error('deleteSavedLocation controller error :', error);
        return unknownError(res, error.message);
    }
};

export const getNotificationHistory = async (req, res) => {
    try {
        const result = await getNotificationHistoryHelper(req.user);

        if (!result.status) {
            if (result.message === 'Notification history is not available for this user role.') {
                return badRequest(res, result.message, result.data);
            }

            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error('getNotificationHistory controller error :', error);
        return unknownError(res, error.message);
    }
};

export const getUnreadCount = async (req, res) => {
    try {
        const result = await getUnreadCountHelper(req.user);

        if (!result.status) {
            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error('getUnreadCount controller error :', error);
        return unknownError(res, error.message);
    }
};

export const markNotificationsAsRead = async (req, res) => {
    try {
        const result = await markNotificationsAsReadHelper(req.user);

        if (!result.status) {
            if (result.message === 'Cannot mark notifications as read for this user role.') {
                return badRequest(res, result.message, result.data);
            }

            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error('markNotificationsAsRead controller error :', error);
        return unknownError(res, error.message);
    }
};

export const markNotificationAsRead = async (req, res) => {
    try {
        const result = await markNotificationAsReadHelper(req.user, req.params.notificationId);

        if (!result.status) {
            if (
                result.message === 'Invalid notification ID format.' ||
                result.message === 'Cannot mark notifications as read for this user role.'
            ) {
                return badRequest(res, result.message, result.data);
            }

            if (result.message === 'Notification not found or you do not have permission to update it.') {
                return notFound(res, result.message);
            }

            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error('markNotificationAsRead controller error :', error);
        return unknownError(res, error.message);
    }
};

export const sendBookingNotification = async (req, res) => {
    try {
        const result = await sendBookingNotificationHelper(req.user, req.body);

        if (!result.status) {
            if (result.message === driverInAppChatDisabledMessage) {
                return forbidden(res, result.message);
            }

            if (
                result.message === 'Booking ID and message are required.' ||
                result.message === 'You are not authorized to send messages for this booking.' ||
                result.message === 'Driver not found for this booking.' ||
                result.message === 'Passenger not found for this booking.' ||
                result.message === 'Your user role cannot send this notification.'
            ) {
                return badRequest(res, result.message, result.data);
            }

            if (result.message === 'Booking not found.') {
                return notFound(res, result.message);
            }

            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error('sendBookingNotification controller error :', error);
        return unknownError(res, error.message);
    }
};

export const getWallet = async (req, res) => {
    try {
        const result = await getWalletHelper(req.user);

        if (!result.status) {
            if (result.message === 'Wallet not found for this user.') {
                return notFound(res, result.message);
            }

            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error('getWallet controller error :', error);
        return unknownError(res, error.message);
    }
};

export const getWalletHistory = async (req, res) => {
    try {
        const result = await getWalletHistoryHelper(req.user, req.query);

        if (!result.status) {
            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error('getWalletHistory controller error :', error);
        return unknownError(res, error.message);
    }
};

export const getRewardHistory = async (req, res) => {
    try {
        const result = await getRewardHistoryHelper(req.user, req.query);

        if (!result.status) {
            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error('getRewardHistory controller error :', error);
        return unknownError(res, error.message);
    }
};

export const getPaymentMethods = async (req, res) => {
    try {
        const result = await getPaymentMethodsHelper(req.user, req.merchantId);

        if (!result.status) {
            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error('getPaymentMethods controller error :', error);
        return unknownError(res, error.message);
    }
};

export const createPaymentMethodSetupIntent = async (req, res) => {
    try {
        const merchantId = req.merchantId || req.body?.merchantId || null;
        const result = await createPaymentMethodSetupIntentHelper(req.user, merchantId);

        if (!result.status) {
            return badRequest(res, result.message, result.data);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error('createPaymentMethodSetupIntent controller error :', error);
        return unknownError(res, error.message);
    }
};

export const syncSavedPaymentMethod = async (req, res) => {
    try {
        const merchantId = req.merchantId || req.body?.merchantId || null;
        const result = await syncSavedPaymentMethodHelper(req.user, merchantId, req.body);

        if (!result.status) {
            return badRequest(res, result.message, result.data);
        }

        return created(res, result.message, result.data);
    } catch (error) {
        console.error('syncSavedPaymentMethod controller error :', error);
        return unknownError(res, error.message);
    }
};

export const createPaymentMethod = async (req, res) => {
    try {
        const merchantId = req.merchantId || req.body?.merchantId || null;
        const result = await createPaymentMethodHelper(req.user, req.body, merchantId);

        if (!result.status) {
            if (result.message === 'Payment method validation failed.') {
                return badRequest(res, result.message, result.data);
            }

            return unknownError(res, result.message);
        }

        return created(res, result.message, result.data);
    } catch (error) {
        console.error('createPaymentMethod controller error :', error);
        return unknownError(res, error.message);
    }
};

export const deletePaymentMethod = async (req, res) => {
    try {
        const merchantId = req.merchantId || null;
        const result = await deletePaymentMethodHelper(req.user, req.params.paymentMethodId, merchantId);

        if (!result.status) {
            if (result.message === 'Payment method validation failed.') {
                return badRequest(res, result.message, result.data);
            }

            if (result.message === 'Payment method not found or you do not have permission to access it.') {
                return notFound(res, result.message);
            }

            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error('deletePaymentMethod controller error :', error);
        return unknownError(res, error.message);
    }
};

export const setDefaultPaymentMethod = async (req, res) => {
    try {
        const result = await setDefaultPaymentMethodHelper(req.user, req.params.paymentMethodId);

        if (!result.status) {
            if (result.message === 'Payment method validation failed.') {
                return badRequest(res, result.message, result.data);
            }

            if (result.message === 'Payment method not found or you do not have permission to access it.') {
                return notFound(res, result.message);
            }

            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error('setDefaultPaymentMethod controller error :', error);
        return unknownError(res, error.message);
    }
};

export const getEmergencyContacts = async (req, res) => {
    try {
        const requestedUserId = req.params.userId || req.query.userId || req.user?.uid;
        const targetUserId = req.user?.uid;

        if (requestedUserId && targetUserId && String(requestedUserId) !== String(targetUserId)) {
            return forbidden(res, 'You can only view your own emergency contacts.');
        }

        const result = await getEmergencyContactsHelper(targetUserId);

        if (!result.status) {
            if (result.message === 'Emergency contact validation failed.') {
                return badRequest(res, result.message, result.data);
            }

            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error('getEmergencyContacts controller error :', error);
        return unknownError(res, error.message);
    }
};

export const createEmergencyContact = async (req, res) => {
    try {
        const result = await createEmergencyContactHelper(req.user, req.body);

        if (!result.status) {
            if (
                result.message === 'Emergency contact validation failed.' ||
                result.message === emergencyContactAlreadyExistsMessage ||
                result.message === emergencyContactMaxLimitReachedMessage ||
                result.message?.startsWith('Maximum limit of')
            ) {
                return badRequest(res, result.message, result.data);
            }

            return unknownError(res, result.message);
        }

        return created(res, result.message, result.data);
    } catch (error) {
        console.error('createEmergencyContact controller error :', error);
        return unknownError(res, error.message);
    }
};

export const updateEmergencyContact = async (req, res) => {
    try {
        const result = await updateEmergencyContactHelper(req.user, req.params.contactId, req.body);

        if (!result.status) {
            if (
                result.message === emergencyContactValidationFailedMessage ||
                result.message === emergencyContactAlreadyExistsMessage
            ) {
                return badRequest(res, result.message, result.data);
            }

            if (result.message === emergencyContactNotFoundMessage) {
                return notFound(res, result.message);
            }

            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error('updateEmergencyContact controller error :', error);
        return unknownError(res, error.message);
    }
};

export const deleteEmergencyContact = async (req, res) => {
    try {
        const result = await deleteEmergencyContactHelper(req.user, req.params.contactId);

        if (!result.status) {
            if (result.message === 'Emergency contact validation failed.') {
                return badRequest(res, result.message, result.data);
            }

            if (result.message === 'Emergency contact not found or you do not have permission to access it.') {
                return notFound(res, result.message);
            }

            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error('deleteEmergencyContact controller error :', error);
        return unknownError(res, error.message);
    }
};

export const getUserSettings = async (req, res) => {
    try {
        const result = await getUserSettingsHelper(req.user);

        if (!result.status) {
            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error('getUserSettings controller error :', error);
        return unknownError(res, error.message);
    }
};

export const updateUserSettings = async (req, res) => {
    try {
        const result = await updateUserSettingsHelper(req.user, req.body);

        if (!result.status) {
            if (result.message === 'Validation failed') {
                return badRequest(res, result.message, result.data);
            }

            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error('updateUserSettings controller error :', error);
        return unknownError(res, error.message);
    }
};
