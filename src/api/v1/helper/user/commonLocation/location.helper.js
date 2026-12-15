

import { z } from 'zod';
import prisma from '../../../config/db.js';
import { returnFormatter } from '../../../formatters/common.formatter.js';
import { buildPagination, parseListQuery } from '../../common/listQuery.helper.js';

import {
    getStateListFormatter,
    getCitiesByStateIdFormatter,
    getCityByIdFormatter,
    getAllCitiesFormatter,
    saveOnboardingDraftFormatter,
    recentAddressListFormatter,
    recentAddressCreateFormatter,
} from '../../../formatters/user/commonLocations/location.formatter.js';

import {
    failedToFetchStatesMessage,
    cityNotFoundMessage,
    failedToFetchCityDetailsMessage,
    failedToFetchAllCitiesMessage,
    failedToSaveDraftMessage,
    validationFailedMessage,
    locationSavedSuccessfullyMessage,
    recentAddressesFetchedSuccessfullyMessage,
    recentAddressesFetchFailedMessage,
    recentSearchesFetchedSuccessfullyMessage,
    failedToFetchRecentSearchesMessage,
    internalServerErrorWhileSavingAddressMessage,
} from '../../../constants/userMessage.constant.js';



const saveAddressSchema = z.object({
    latitude: z.number(),
    longitude: z.number(),
    address: z.string().min(1, 'Address is required'),
    type: z.enum(['PICKUP', 'DROP']),
});

const recentAddressListSchema = z.object({
    limit: z.coerce.number().int().positive().max(50).optional().default(10),
});

export const getStatesHelper = async (query = {}) => {
    try {
        const { page, limit, search, skip } = parseListQuery(query);
        const where = search
            ? {
                OR: [
                    { name: { contains: search, mode: 'insensitive' } },
                    { code: { contains: search, mode: 'insensitive' } },
                ],
            }
            : {};
        const [total, states] = await Promise.all([
            prisma.state.count({ where }),
            prisma.state.findMany({
                ...getStateListFormatter(),
                where,
                skip,
                take: limit,
            }),
        ]);

        return returnFormatter(true, null, {
            items: states,
            pagination: buildPagination({ page, limit, total }),
        });
    } catch (error) {
        console.error('Error fetching states:', error);
        return returnFormatter(false, failedToFetchStatesMessage, error);
    }
};

export const getCitiesByStateIdHelper = async (stateId, query = {}) => {
    try {
        const { page, limit, search, skip } = parseListQuery(query);
        const baseQuery = getCitiesByStateIdFormatter(stateId);
        const where = {
            ...baseQuery.where,
            ...(search
                ? {
                    OR: [
                        { name: { contains: search, mode: 'insensitive' } },
                    ],
                }
                : {}),
        };
        const [total, cities] = await Promise.all([
            prisma.city.count({ where }),
            prisma.city.findMany({
                ...baseQuery,
                where,
                skip,
                take: limit,
            }),
        ]);

        return returnFormatter(true, null, {
            items: cities,
            pagination: buildPagination({ page, limit, total }),
        });
    } catch (error) {
        console.error(`Error fetching cities for state ID ${stateId}:`, error);
        return returnFormatter(false, failedToFetchStatesMessage, error);
    }
};

export const getCityByIdHelper = async (cityId) => {
    try {
        const city = await prisma.city.findUnique(getCityByIdFormatter(cityId));

        if (!city) {
            return returnFormatter(false, cityNotFoundMessage, null);
        }

        return returnFormatter(true, null, city);
    } catch (error) {
        console.error(`Error fetching city with ID ${cityId}:`, error);
        return returnFormatter(false, failedToFetchCityDetailsMessage, error);
    }
};

export const getAllCitiesHelper = async (query = {}) => {
    try {
        const { page, limit, search, skip } = parseListQuery(query);
        const where = search
            ? {
                OR: [
                    { name: { contains: search, mode: 'insensitive' } },
                    { state: { is: { name: { contains: search, mode: 'insensitive' } } } },
                ],
            }
            : {};

        const [total, cities] = await Promise.all([
            prisma.city.count({ where }),
            prisma.city.findMany({
                ...getAllCitiesFormatter(),
                where,
                skip,
                take: limit,
            }),
        ]);

        return returnFormatter(true, null, {
            items: cities,
            pagination: buildPagination({ page, limit, total }),
        });
    } catch (error) {
        console.error('Error fetching all cities:', error);
        return returnFormatter(false, failedToFetchAllCitiesMessage, error);
    }
};

export const saveOnboardingDraftHelper = async (user, body) => {
    try {
        const { uid } = user;
        const { data, step } = body;

        // This project schema currently does not ship a persisted onboarding draft model.
        // Keep the endpoint non-breaking so the client can still treat draft-save as successful.
        if (!prisma.onboardingDraft) {
            return returnFormatter(true, null, {
                success: true,
                draft: {
                    uid,
                    data: data || null,
                    currentStep: step || null,
                    persisted: false,
                },
            });
        }

        const draft = await prisma.onboardingDraft.upsert(
            saveOnboardingDraftFormatter({
                uid,
                data,
                step,
            }),
        );

        return returnFormatter(true, null, { success: true, draft });
    } catch (error) {
        console.error('Error saving onboarding draft:', error);
        return returnFormatter(false, failedToSaveDraftMessage, error);
    }
};

export const saveAddressHelper = async (user, body) => {
    try {
        const validation = saveAddressSchema.safeParse(body);

        if (!validation.success) {
            return returnFormatter(false, validationFailedMessage, validation.error.format());
        }

        const { latitude, longitude, address, type } = validation.data;

        const newLocation = await prisma.recentAddress.create({
            data: recentAddressCreateFormatter(user.uid, {
                latitude,
                longitude,
                address,
                type,
            }),
        });

        return returnFormatter(true, locationSavedSuccessfullyMessage, newLocation);
    } catch (error) {
        console.error('Error saving address:', error);
        return returnFormatter(false, internalServerErrorWhileSavingAddressMessage, error);
    }
};

export const getRecentAddressesHelper = async (user, query = {}) => {
    try {
        const validation = recentAddressListSchema.safeParse(query || {});

        if (!validation.success) {
            return returnFormatter(false, validationFailedMessage, validation.error.format());
        }

        const recentAddresses = await prisma.recentAddress.findMany(
            recentAddressListFormatter(user.uid, validation.data.limit),
        );

        return returnFormatter(true, recentAddressesFetchedSuccessfullyMessage, recentAddresses);
    } catch (error) {
        console.error('Error fetching recent addresses:', error);
        return returnFormatter(false, recentAddressesFetchFailedMessage, error);
    }
};

export const getRecentSearchesHelper = async (user, query = {}) => {
    try {
        const userId = user.uid;
        const requestedLimit = Math.min(Math.max(parseInt(query.limit, 10) || 10, 1), 20);

        // 1. Fetch recent completed bookings for this passenger
        const completedBookings = await prisma.booking.findMany({
            where: {
                passengerId: userId,
                status: 'COMPLETED',
            },
            orderBy: {
                createdAt: 'desc',
            },
            take: 50,
            select: {
                bookingId: true,
                pickupAddress: true,
                pickupLat: true,
                pickupLong: true,
                dropAddress: true,
                dropLat: true,
                dropLong: true,
                createdAt: true,
            },
        });

        // 2. Fetch user's favorite locations and saved locations in parallel
        const [favorites, savedLocations] = await Promise.all([
            prisma.favoriteLocation.findMany({
                where: { userId },
                select: { id: true, address: true, latitude: true, longitude: true },
            }),
            prisma.savedLocation.findMany({
                where: { userId },
                select: { id: true, name: true, address: true, latitude: true, longitude: true, mobileNumber: true },
            }),
        ]);

        // Helper to check match between two locations (coordinates within ~100m or identical address)
        const isLocationMatch = (locA, locB) => {
            if (!locA || !locB) return false;
            const latA = Number(locA.latitude);
            const lngA = Number(locA.longitude);
            const latB = Number(locB.latitude);
            const lngB = Number(locB.longitude);

            if (!Number.isNaN(latA) && !Number.isNaN(lngA) && !Number.isNaN(latB) && !Number.isNaN(lngB)) {
                const latDiff = Math.abs(latA - latB);
                const lngDiff = Math.abs(lngA - lngB);
                // ~0.001 deg is approximately 110 meters
                if (latDiff <= 0.0015 && lngDiff <= 0.0015) {
                    return true;
                }
            }

            if (locA.address && locB.address) {
                const normA = String(locA.address).trim().toLowerCase();
                const normB = String(locB.address).trim().toLowerCase();
                if (normA && normB && (normA === normB || normA.includes(normB) || normB.includes(normA))) {
                    return true;
                }
            }

            return false;
        };

        // 3. Extract unique locations (Drop first, then Pickup) from completed bookings
        const uniqueLocations = [];
        const seenLocations = new Set();

        const getCoordKey = (lat, lng, address) => {
            const numLat = Number(lat);
            const numLng = Number(lng);
            if (!Number.isNaN(numLat) && !Number.isNaN(numLng) && (numLat !== 0 || numLng !== 0)) {
                return `${numLat.toFixed(3)}_${numLng.toFixed(3)}`;
            }
            return String(address || '').trim().toLowerCase();
        };

        for (const booking of completedBookings) {
            // Drop location (Destination)
            if (booking.dropAddress && booking.dropLat !== null && booking.dropLong !== null) {
                const dropKey = getCoordKey(booking.dropLat, booking.dropLong, booking.dropAddress);
                if (dropKey && !seenLocations.has(dropKey)) {
                    seenLocations.add(dropKey);
                    uniqueLocations.push({
                        address: booking.dropAddress,
                        latitude: Number(booking.dropLat),
                        longitude: Number(booking.dropLong),
                        type: 'DROP',
                        lastBookedAt: booking.createdAt,
                    });
                }
            }

            if (uniqueLocations.length >= requestedLimit) break;

            // Pickup location
            if (booking.pickupAddress && booking.pickupLat !== null && booking.pickupLong !== null) {
                const pickupKey = getCoordKey(booking.pickupLat, booking.pickupLong, booking.pickupAddress);
                if (pickupKey && !seenLocations.has(pickupKey)) {
                    seenLocations.add(pickupKey);
                    uniqueLocations.push({
                        address: booking.pickupAddress,
                        latitude: Number(booking.pickupLat),
                        longitude: Number(booking.pickupLong),
                        type: 'PICKUP',
                        lastBookedAt: booking.createdAt,
                    });
                }
            }

            if (uniqueLocations.length >= requestedLimit) break;
        }

        // 4. Enrich with isFavoriteLocation and isSavedLocation/savedLocationName
        const enrichedLocations = uniqueLocations.map((loc) => {
            const matchedFav = favorites.find((fav) => isLocationMatch(loc, fav));
            const matchedSaved = savedLocations.find((saved) => isLocationMatch(loc, saved));

            return {
                address: loc.address,
                latitude: loc.latitude,
                longitude: loc.longitude,
                type: loc.type,
                lastBookedAt: loc.lastBookedAt,
                isFavoriteLocation: Boolean(matchedFav),
                favoriteLocationId: matchedFav ? matchedFav.id : null,
                isSavedLocation: Boolean(matchedSaved),
                savedLocationId: matchedSaved ? matchedSaved.id : null,
                savedLocationName: matchedSaved ? matchedSaved.name : null,
            };
        });

        return returnFormatter(true, recentSearchesFetchedSuccessfullyMessage, enrichedLocations);
    } catch (error) {
        console.error('Error fetching recent searches:', error);
        return returnFormatter(false, failedToFetchRecentSearchesMessage, error);
    }
};
