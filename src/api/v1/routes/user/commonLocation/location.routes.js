

import express from 'express';
import firebaseAuthMiddleware from '../../../middlewares/firebaseAuth.middleware.js';
import { optionalAuthMiddleware } from '../../../middlewares/auth.middleware.js';
import { resolveMerchantContext, requireMerchantAppAccess } from '../../../middlewares/merchant.middleware.js';
import {
    getStates,
    getCitiesByStateId,
    getCityById,
    getAllCities,
    saveOnboardingDraft,
    saveAddress,
    getRecentAddresses,
    getRecentSearches,
    searchGooglePlacesAutocomplete,
    getGooglePlaceDetails
} from '../../../controller/user/commonLocation/location.controller.js';

const router = express.Router();
const appAccessGate = [
    firebaseAuthMiddleware,
    resolveMerchantContext({ requireContext: true }),
    requireMerchantAppAccess(),
];

// Google Location Caching APIs (Accessible without user auth, requires merchant context for API tracking)
router.get('/autocomplete', optionalAuthMiddleware, resolveMerchantContext({ requireContext: true }), searchGooglePlacesAutocomplete);
router.get('/details', optionalAuthMiddleware, resolveMerchantContext({ requireContext: true }), getGooglePlaceDetails);

// GET all states and cities also by :id
router.get('/states', getStates);
router.get('/states/:stateId/cities', getCitiesByStateId);
router.get('/cities/:cityId', getCityById);
router.get('/cities', getAllCities);

// Save Draft
router.post('/save-draft', ...appAccessGate, saveOnboardingDraft);

// Routes for saving search addresses and recent searches
router.post('/save-address', ...appAccessGate, saveAddress);
router.get(['/recent-searches', '/recent-addresses'], ...appAccessGate, getRecentSearches);

export default router;
