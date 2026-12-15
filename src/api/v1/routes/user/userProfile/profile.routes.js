
import express from 'express';
import { resolveMerchantContext, requireMerchantAppAccess } from '../../../middlewares/merchant.middleware.js';
import {
    meController,
    getWalletHistory,
    getWallet,
    getRewardHistory,
    updateFcmToken,
    recoverAccount,
    requestAccountDeletion,
    getNotificationHistory,
    getUnreadCount,
    markNotificationsAsRead,
    markNotificationAsRead,
    createFavoriteLocation,
    getFavoriteLocations,
    updateFavoriteLocation,
    deleteFavoriteLocation,
    createSavedLocation,
    getSavedLocations,
    updateSavedLocation,
    deleteSavedLocation,
    sendBookingNotification,
    getPaymentMethods,
    createPaymentMethodSetupIntent,
    syncSavedPaymentMethod,
    createPaymentMethod,
    deletePaymentMethod,
    setDefaultPaymentMethod,
    getEmergencyContacts,
    createEmergencyContact,
    updateEmergencyContact,
    deleteEmergencyContact,
    getUserSettings,
    updateUserSettings,
} from '../../../controller/user/userProfile/profile.controller.js';

const router = express.Router();
const appAccessGate = [
    resolveMerchantContext({ requireContext: true }),
    requireMerchantAppAccess(),
];
const emergencyContactAccessGate = [
    resolveMerchantContext({ requireContext: false }),
];
const universalNotificationGate = [
    resolveMerchantContext({ requireContext: false }),
];

router.get('/', ...appAccessGate, meController);
router.get('/wallet', ...appAccessGate, getWallet);
router.get('/wallet/history', ...appAccessGate, getWalletHistory);
router.get('/reward/history', ...appAccessGate, getRewardHistory);
router.get('/payment-methods', ...appAccessGate, getPaymentMethods);
router.post('/payment-methods', ...appAccessGate, createPaymentMethod);
router.post('/payment-methods/setup-intent', ...appAccessGate, createPaymentMethodSetupIntent);
router.post('/payment-methods/sync', ...appAccessGate, syncSavedPaymentMethod);
router.delete('/payment-methods/:paymentMethodId', ...appAccessGate, deletePaymentMethod);
router.put('/payment-methods/:paymentMethodId/default', ...appAccessGate, setDefaultPaymentMethod);
router.delete('/account/delete', ...appAccessGate, requestAccountDeletion);
router.put('/account/recover', ...appAccessGate, recoverAccount);

// fcm token for push notification (universal for all roles)
router.post('/fcm-token', ...universalNotificationGate, updateFcmToken);

// notifications api (universal for all roles: PASSENGER, DRIVER, MERCHANT, ADMIN)
router.get('/notifications', ...universalNotificationGate, getNotificationHistory);
router.get('/notifications/unread-count', ...universalNotificationGate, getUnreadCount);
router.put('/notifications/read-all', ...universalNotificationGate, markNotificationsAsRead);
router.put('/notifications/:notificationId/read', ...universalNotificationGate, markNotificationAsRead);
router.post('/notify/message', ...appAccessGate, sendBookingNotification);

// 1. Favorite location APIs (No name, only create, list, delete)
router.post(['/favorites', '/favorite-locations', '/locations'], ...appAccessGate, createFavoriteLocation);
router.get(['/favorites', '/favorite-locations', '/locations'], ...appAccessGate, getFavoriteLocations);
router.delete(['/favorites/:locationId', '/favorite-locations/:locationId', '/locations/:locationId'], ...appAccessGate, deleteFavoriteLocation);

// 2. Saved location APIs (Full CRUD: name, address, coordinates, optional mobileNumber)
router.post(['/saved-locations', '/savedLocations'], ...appAccessGate, createSavedLocation);
router.get(['/saved-locations', '/savedLocations'], ...appAccessGate, getSavedLocations);
router.put(['/saved-locations/:savedLocationId', '/savedLocations/:savedLocationId'], ...appAccessGate, updateSavedLocation);
router.delete(['/saved-locations/:savedLocationId', '/savedLocations/:savedLocationId'], ...appAccessGate, deleteSavedLocation);

// emergency contact APIs
router.get('/emergency-contacts', ...emergencyContactAccessGate, getEmergencyContacts);
router.get('/emergency-contacts/:userId', ...emergencyContactAccessGate, getEmergencyContacts);
router.post('/emergency-contacts', ...emergencyContactAccessGate, createEmergencyContact);
router.put('/emergency-contacts/:contactId', ...emergencyContactAccessGate, updateEmergencyContact);
router.delete('/emergency-contacts/:contactId', ...emergencyContactAccessGate, deleteEmergencyContact);

// settings APIs
router.get('/settings', ...appAccessGate, getUserSettings);
router.put('/settings', ...appAccessGate, updateUserSettings);
router.patch('/settings', ...appAccessGate, updateUserSettings);

export default router;
