import {
    getStatesHelper,
    getCitiesByStateIdHelper,
    getCityByIdHelper,
    getAllCitiesHelper,
    saveOnboardingDraftHelper,
    saveAddressHelper,
    getRecentSearchesHelper,
} from '../../../helper/user/commonLocation/location.helper.js';

import { searchCachedLocations, cacheLocationDetails } from '../../../helper/common/location/locationCache.helper.js';
import { getPlaceAutocomplete, getPlaceDetails } from '../../../utills/geospatial.js';
import prisma from '../../../config/db.js';

import {
    success,
    badRequest,
    notFound,
    forbidden,
    unknownError,
} from '../../../helper/response.helper.js';

export const searchGooglePlacesAutocomplete = async (req, res) => {
    try {
        const { query } = req.query;
        if (!query || query.trim().length < 3) {
            return badRequest(res, 'Please provide a search query of at least 3 characters.');
        }

        // 1. Search DB Cache First
        const cachedResults = await searchCachedLocations(query);
        if (cachedResults && cachedResults.length > 0) {
            const formattedCache = cachedResults.map((c) => ({
                placeId: c.placeId,
                mainText: c.mainText,
                secondaryText: c.secondaryText || '',
                formattedAddress: c.formattedAddress || '',
                latitude: c.latitude ? Number(c.latitude) : null,
                longitude: c.longitude ? Number(c.longitude) : null,
                city: c.city || null,
                state: c.state || null,
                country: c.country || null,
                postalCode: c.postalCode || null,
                types: c.types || [],
                provider: c.provider || 'CACHE',
            }));
            return success(res, 'Locations fetched from cache successfully', formattedCache);
        }

        // 2. If DB returns 0, hit Google API
        const merchantId = req.merchantId || req.merchant?.merchantId;
        const predictions = await getPlaceAutocomplete(query, merchantId);

        if (!predictions || predictions.length === 0) {
            return success(res, 'No locations found', []);
        }

        // 3. Batch check if any of these predictions are already cached in DB
        const placeIds = predictions.map((p) => p.place_id).filter(Boolean);
        const existingCached = await prisma.cachedLocation.findMany({
            where: { placeId: { in: placeIds } },
        });
        const cacheMap = new Map(existingCached.map((item) => [item.placeId, item]));

        // 4. Resolve coordinates and details in parallel
        const formattedPredictions = await Promise.all(
            predictions.map(async (p) => {
                const cached = cacheMap.get(p.place_id);
                if (cached && cached.latitude && cached.longitude) {
                    return {
                        placeId: cached.placeId,
                        mainText: cached.mainText,
                        secondaryText: cached.secondaryText || '',
                        formattedAddress: cached.formattedAddress || '',
                        latitude: Number(cached.latitude),
                        longitude: Number(cached.longitude),
                        city: cached.city || null,
                        state: cached.state || null,
                        country: cached.country || null,
                        postalCode: cached.postalCode || null,
                        types: cached.types || [],
                        provider: cached.provider || 'GOOGLE',
                    };
                }

                try {
                    const details = await getPlaceDetails(p.place_id, merchantId);
                    if (details) {
                        const getComponent = (type) =>
                            details.address_components?.find((c) => c.types.includes(type))?.long_name || null;

                        const lat = details.geometry?.location?.lat ?? null;
                        const lng = details.geometry?.location?.lng ?? null;
                        const city =
                            getComponent('locality') ||
                            getComponent('administrative_area_level_2') ||
                            getComponent('sublocality');
                        const state = getComponent('administrative_area_level_1');
                        const country = getComponent('country');
                        const postalCode = getComponent('postal_code');
                        const types = details.types || p.types || [];

                        const placeData = {
                            placeId: details.place_id,
                            provider: 'GOOGLE',
                            mainText: details.name || p.structured_formatting?.main_text || p.description,
                            secondaryText: details.formatted_address || p.structured_formatting?.secondary_text || '',
                            formattedAddress: details.formatted_address || p.description,
                            latitude: lat,
                            longitude: lng,
                            city,
                            state,
                            country,
                            postalCode,
                            types,
                        };

                        // Auto-cache so future searches cost 0 API calls
                        cacheLocationDetails(placeData).catch((err) =>
                            console.error('cacheLocationDetails async err:', err)
                        );

                        return {
                            ...placeData,
                            latitude: lat !== null ? Number(lat) : null,
                            longitude: lng !== null ? Number(lng) : null,
                        };
                    }
                } catch (err) {
                    console.error(`Error resolving place details for ${p.place_id}:`, err?.message || err);
                }

                return {
                    placeId: p.place_id,
                    mainText: p.structured_formatting?.main_text || p.description,
                    secondaryText: p.structured_formatting?.secondary_text || '',
                    formattedAddress: p.description,
                    latitude: null,
                    longitude: null,
                    city: null,
                    state: null,
                    country: null,
                    postalCode: null,
                    types: p.types || [],
                    provider: 'GOOGLE_AUTOCOMPLETE',
                };
            })
        );

        return success(res, 'Locations fetched from Google successfully', formattedPredictions);
    } catch (error) {
        console.error('searchGooglePlacesAutocomplete error:', error);
        if (error.message?.includes('Insufficient Google API tokens')) {
            return forbidden(res, error.message);
        }
        return unknownError(res, error.message);
    }
};

export const getGooglePlaceDetails = async (req, res) => {
    try {
        const { placeId } = req.query;
        if (!placeId) {
            return badRequest(res, 'Please provide a valid placeId.');
        }

        // 1. Check if we already have the FULL details in cache
        // We only return from cache if latitude and longitude exist
        const cachedResults = await searchCachedLocations(placeId);
        const exactMatch = cachedResults.find(c => c.placeId === placeId && c.latitude && c.longitude);
        if (exactMatch) {
            // Update hitCount async
            cacheLocationDetails({ ...exactMatch }).catch(err => console.error(err));
            return success(res, 'Location details fetched from cache successfully', exactMatch);
        }

        // 2. Not in DB (or missing coordinates), so fetch from Google Details API
        const merchantId = req.merchantId || req.merchant?.merchantId;
        const googleDetails = await getPlaceDetails(placeId, merchantId);

        if (!googleDetails) {
            return badRequest(res, 'Could not fetch location details from Google.');
        }

        // 3. Extract necessary data
        const getComponent = (type) => googleDetails.address_components?.find((c) => c.types.includes(type))?.long_name;
        
        const placeDataToCache = {
            placeId: googleDetails.place_id,
            provider: 'GOOGLE',
            mainText: googleDetails.name,
            secondaryText: googleDetails.formatted_address,
            formattedAddress: googleDetails.formatted_address,
            latitude: googleDetails.geometry?.location?.lat,
            longitude: googleDetails.geometry?.location?.lng,
            city: getComponent('locality') || getComponent('administrative_area_level_2') || getComponent('sublocality'),
            state: getComponent('administrative_area_level_1'),
            country: getComponent('country'),
            postalCode: getComponent('postal_code'),
            types: googleDetails.types || []
        };

        // 4. Save to Cache DB!
        const savedCache = await cacheLocationDetails(placeDataToCache);

        return success(res, 'Location details fetched from Google and cached successfully', savedCache || placeDataToCache);
    } catch (error) {
        console.error('getGooglePlaceDetails error:', error);
        if (error.message?.includes('Insufficient Google API tokens')) {
            return forbidden(res, error.message);
        }
        return unknownError(res, error.message);
    }
};

export const getStates = async (req, res) => {
    try {
        const result = await getStatesHelper(req.query);

        if (!result.status) {
            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error('getStates controller error :', error);
        return unknownError(res, error.message);
    }
};

export const getCitiesByStateId = async (req, res) => {
    try {
        const result = await getCitiesByStateIdHelper(req.params.stateId, req.query);

        if (!result.status) {
            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error('getCitiesByStateId controller error :', error);
        return unknownError(res, error.message);
    }
};

export const getCityById = async (req, res) => {
    try {
        const result = await getCityByIdHelper(req.params.cityId);

        if (!result.status) {
            if (result.message === 'City not found') {
                return notFound(res, result.message);
            }

            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error('getCityById controller error :', error);
        return unknownError(res, error.message);
    }
};

export const getAllCities = async (req, res) => {
    try {
        const result = await getAllCitiesHelper(req.query);

        if (!result.status) {
            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error('getAllCities controller error :', error);
        return unknownError(res, error.message);
    }
};

export const saveOnboardingDraft = async (req, res) => {
    try {
        const result = await saveOnboardingDraftHelper(req.user, req.body);

        if (!result.status) {
            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error('saveOnboardingDraft controller error :', error);
        return unknownError(res, error.message);
    }
};

export const saveAddress = async (req, res) => {
    try {
        const result = await saveAddressHelper(req.user, req.body);

        if (!result.status) {
            if (result.message === 'Validation failed') {
                return badRequest(res, result.message, result.data);
            }

            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error('saveAddress controller error :', error);
        return unknownError(res, error.message);
    }
};

export const getRecentAddresses = async (req, res) => {
    try {
        const result = await getRecentAddressesHelper(req.user, req.query);

        if (!result.status) {
            if (result.message === 'Validation failed') {
                return badRequest(res, result.message, result.data);
            }

            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error('getRecentAddresses controller error :', error);
        return unknownError(res, error.message);
    }
};

export const getRecentSearches = async (req, res) => {
    try {
        const result = await getRecentSearchesHelper(req.user, req.query);

        if (!result.status) {
            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error('getRecentSearches controller error :', error);
        return unknownError(res, error.message);
    }
};
