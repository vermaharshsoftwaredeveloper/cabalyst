

import express from 'express';
import {
    onboard,
    getProfile,
    updateProfile,
    getPassengerReferralSummary,
    getPassengerRewardsDashboard,
    getPassengerRewardsHistory,
} from '../../../controller/user/user/passenger.controller.js';
import {
    getWallet,
    getWalletHistory,
    getUserSettings,
    updateUserSettings,
    requestAccountDeletion,
    recoverAccount,
    getEmergencyContacts,
    createEmergencyContact,
    updateEmergencyContact,
    deleteEmergencyContact,
} from '../../../controller/user/userProfile/profile.controller.js';
import { getFaqs } from '../../../controller/common/faq/faq.controller.js';
import { resolveMerchantContext, requireMerchantAppAccess } from '../../../middlewares/merchant.middleware.js';
import { requireAnyRole } from '../../../middlewares/permission.middleware.js';

const router = express.Router();
const appAccessGate = [
    resolveMerchantContext({ requireContext: true }),
    requireMerchantAppAccess(),
];

router.use(requireAnyRole(['PASSENGER']));

// onboarding passenger
router.post('/onboard', ...appAccessGate, onboard);

// get and update profile
router.get('/profile', ...appAccessGate, getProfile);
router.put('/profile/update', ...appAccessGate, updateProfile);
router.get('/referral', ...appAccessGate, getPassengerReferralSummary);
router.get('/referral/summary', ...appAccessGate, getPassengerReferralSummary);

// rewards and milestones
router.get('/rewards', ...appAccessGate, getPassengerRewardsDashboard);
router.get('/rewards/history', ...appAccessGate, getPassengerRewardsHistory);

// wallet
router.get('/wallet', ...appAccessGate, getWallet);
router.get('/wallet/history', ...appAccessGate, getWalletHistory);

// settings
router.get('/settings', ...appAccessGate, getUserSettings);
router.put('/settings', ...appAccessGate, updateUserSettings);
router.patch('/settings', ...appAccessGate, updateUserSettings);

// faqs
router.get('/faqs', ...appAccessGate, getFaqs);

// account lifecycle (self deletion and 30-day recovery)
router.delete('/account/delete', ...appAccessGate, requestAccountDeletion);
router.delete('/account', ...appAccessGate, requestAccountDeletion);
router.put('/account/recover', ...appAccessGate, recoverAccount);

// emergency contacts
const emergencyContactAccessGate = [
    resolveMerchantContext({ requireContext: false }),
];
router.get('/emergency-contacts', ...emergencyContactAccessGate, getEmergencyContacts);
router.get('/emergency-contacts/:userId', ...emergencyContactAccessGate, getEmergencyContacts);
router.post('/emergency-contacts', ...emergencyContactAccessGate, createEmergencyContact);
router.put('/emergency-contacts/:contactId', ...emergencyContactAccessGate, updateEmergencyContact);
router.delete('/emergency-contacts/:contactId', ...emergencyContactAccessGate, deleteEmergencyContact);

export default router;
