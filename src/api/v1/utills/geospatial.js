import '../config/env.js';
import { Client } from '@googlemaps/google-maps-services-js';

import { consumeGoogleTokens, hasEnoughGoogleTokens } from '../services/tokenTracking.service.js';
import prisma from '../config/db.js';

/**
 * Helper to get Google Maps credentials from AdminSetting
 */
const getGoogleMapsCredentials = async () => {
    const adminSetting = await prisma.adminSetting.findFirst({
        select: { googleMapsApiKey: true }
    });
    // Fallback to env if DB is empty for backwards compatibility during dev
    const apiKey = adminSetting?.googleMapsApiKey || process.env.GOOGLE_MAPS_API_KEY;
    const source = adminSetting?.googleMapsApiKey ? 'Database (AdminSetting)' : 'Environment (.env)';
    return { apiKey, source };
};

export const haversineDistance = (coords1, coords2) => {
    const toRad = (value) => (value * Math.PI) / 180;
    const R = 6371;

    const dLat = toRad(coords2.latitude - coords1.latitude);
    const dLon = toRad(coords2.longitude - coords1.longitude);

    const a =
        Math.sin(dLat / 2) * Math.sin(dLat / 2) +
        Math.cos(toRad(coords1.latitude)) *
        Math.cos(toRad(coords2.latitude)) *
        Math.sin(dLon / 2) *
        Math.sin(dLon / 2);

    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

    return R * c;
};

export const getGoogleDrivingDistanceAndDuration = async (startCoords, endCoords, merchantId = null, waypoints = []) => {
    const client = new Client({});
    const { apiKey, source } = await getGoogleMapsCredentials();

    try {
        if (merchantId) {
            const hasTokens = await hasEnoughGoogleTokens(merchantId, 1);
            if (!hasTokens) {
                throw new Error('INSUFFICIENT_GOOGLE_TOKENS');
            }
        }

        if (!apiKey) throw new Error("Google Maps API Key is missing");
        
        console.log('Attempting to fetch route from Google Maps API (Directions API)...');

        const params = {
            origin: startCoords,
            destination: endCoords,
            key: apiKey,
            departure_time: 'now',
        };

        if (Array.isArray(waypoints) && waypoints.length > 0) {
            params.waypoints = waypoints.map((wp) => {
                const lat = wp.latitude ?? wp.lat;
                const lng = wp.longitude ?? wp.lng;
                return `${lat},${lng}`;
            });
        }

        const response = await client.directions({
            params,
            timeout: 3000,
        });

        if (response.data.routes && response.data.routes.length > 0) {
            const legs = response.data.routes[0].legs || [];
            let totalDistanceMeters = 0;
            let totalDurationSeconds = 0;

            for (const leg of legs) {
                totalDistanceMeters += Number(leg.distance?.value || 0);
                const legDuration = leg.duration_in_traffic
                    ? Number(leg.duration_in_traffic.value || 0)
                    : Number(leg.duration?.value || 0);
                totalDurationSeconds += legDuration;
            }

            const distanceInKm = totalDistanceMeters / 1000;
            const durationInMinutes = totalDurationSeconds / 60;

            console.log('Successfully fetched route from Google Maps (Directions API).');
            
            // Track token consumption on success
            if (merchantId) {
                consumeGoogleTokens(merchantId, 1).catch(err => console.error("Google token tracking err:", err));
            }

            return {
                distance: distanceInKm,
                duration: durationInMinutes,
            };
        }

        throw new Error('Google Maps API returned no routes.');
    } catch (error) {
        if (error.message === 'INSUFFICIENT_GOOGLE_TOKENS') {
            throw new Error('Insufficient Google API tokens to calculate fare. Please contact support.');
        }

        console.warn('\n❌ ==================== GOOGLE MAPS API ERROR ====================');
        console.error('API / Service: Google Maps (Directions API)');
        console.error('API Key Used:', apiKey || 'None');
        console.error('Key Source:', source);
        console.error('Failed to fetch route. Falling back to Haversine distance.');
        console.error('Error Message:', error.response?.data?.error_message || error.message);
        console.error('=================================================================\n');

        let distanceInKm = 0;
        if (Array.isArray(waypoints) && waypoints.length > 0) {
            const allPoints = [startCoords, ...waypoints, endCoords];
            for (let i = 0; i < allPoints.length - 1; i++) {
                distanceInKm += haversineDistance(allPoints[i], allPoints[i + 1]);
            }
        } else {
            distanceInKm = haversineDistance(startCoords, endCoords);
        }
        const averageMinutesPerKm = 2;
        const durationInMinutes = distanceInKm * averageMinutesPerKm;

        console.log(
            `Fallback calculation: Distance=${distanceInKm.toFixed(2)} km, Estimated Duration=${durationInMinutes.toFixed(2)} mins.`
        );

        return {
            distance: distanceInKm,
            duration: durationInMinutes,
        };
    }
};

export const getReverseGeocode = async (lat, lng, merchantId = null) => {
    const client = new Client({});
    const { apiKey, source } = await getGoogleMapsCredentials();

    try {
        if (merchantId) {
            const hasTokens = await hasEnoughGoogleTokens(merchantId, 1);
            if (!hasTokens) {
                throw new Error('Insufficient Google API tokens for Reverse Geocoding. Please contact support.');
            }
        }

        if (!apiKey) throw new Error("Google Maps API Key is missing");

        const response = await client.reverseGeocode({
            params: {
                latlng: { lat, lng },
                key: apiKey,
            },
        });

        if (response.data.results.length > 0) {
            const result = response.data.results[0];

            const getComponent = (type) =>
                result.address_components.find((c) => c.types.includes(type));

            const stateComponent = result.address_components.find((c) =>
                c.types.includes('administrative_area_level_1')
            );
            const cityComponent =
                getComponent('locality') ||
                getComponent('administrative_area_level_2') ||
                getComponent('sublocality') ||
                getComponent('postal_town');

            // Track token consumption on success
            if (merchantId) {
                consumeGoogleTokens(merchantId, 1).catch(err => console.error("Google token tracking err:", err));
            }

            return {
                stateName: stateComponent ? stateComponent.long_name : null,
                cityName: cityComponent ? cityComponent.long_name : null,
                formattedAddress: result.formatted_address,
            };
        }

        return null;
    } catch (error) {
        if (error.message.includes('Insufficient Google API tokens')) {
            throw error;
        }
        console.error('\n❌ ==================== GOOGLE MAPS API ERROR ====================');
        console.error('API / Service: Google Maps (Geocoding / Reverse Geocode API)');
        console.error('API Key Used:', apiKey || 'None');
        console.error('Key Source:', source);
        console.error(`Failed to reverse geocode coords: lat=${lat}, lng=${lng}`);
        console.error('Error Message:', error?.response?.data?.error_message || error.message);
        console.error('=================================================================\n');
        return null;
    }
};

export const getPlaceAutocomplete = async (input, merchantId = null) => {
    const client = new Client({});
    const { apiKey, source } = await getGoogleMapsCredentials();

    try {
        if (merchantId) {
            const hasTokens = await hasEnoughGoogleTokens(merchantId, 1);
            if (!hasTokens) {
                throw new Error('Insufficient Google API tokens for Autocomplete. Please contact support.');
            }
        }

        if (!apiKey) throw new Error("Google Maps API Key is missing");

        const response = await client.placeAutocomplete({
            params: {
                input,
                key: apiKey,
            },
        });

        if (response.data.predictions) {
            console.log(`\n✅ [Google Maps API - Places Autocomplete] Successfully fetched ${response.data.predictions.length} predictions for "${input}"`);
            // Track token consumption on success
            if (merchantId) {
                consumeGoogleTokens(merchantId, 1).catch(err => console.error("Google token tracking err:", err));
            }
            return response.data.predictions;
        }

        return [];
    } catch (error) {
        if (error.message.includes('Insufficient Google API tokens')) {
            throw error;
        }
        
        console.error("\n❌ ==================== GOOGLE MAPS API ERROR ====================");
        console.error("API / Service: Google Places API (Place Autocomplete)");
        console.error("API Key Used:", apiKey || "None");
        console.error("Key Source:", source);
        console.error("Failed to fetch autocomplete for:", input);
        console.error("Error Message:", error?.response?.data?.error_message || error?.response?.data || error.message);
        console.error("=================================================================\n");
        return [];
    }
};

export const getPlaceDetails = async (placeId, merchantId = null) => {
    const client = new Client({});
    const { apiKey, source } = await getGoogleMapsCredentials();

    try {
        if (merchantId) {
            const hasTokens = await hasEnoughGoogleTokens(merchantId, 1);
            if (!hasTokens) {
                throw new Error('Insufficient Google API tokens for Place Details. Please contact support.');
            }
        }

        if (!apiKey) throw new Error("Google Maps API Key is missing");

        const response = await client.placeDetails({
            params: {
                place_id: placeId,
                key: apiKey,
                // We only request specific fields to minimize cost/payload if possible, but let's just get the main ones
                fields: ['place_id', 'name', 'formatted_address', 'geometry', 'address_components', 'types']
            },
        });

        if (response.data.result) {
            console.log(`\n✅ [Google Maps API - Place Details] Successfully fetched details for placeId "${placeId}"`);
            // Track token consumption on success
            if (merchantId) {
                consumeGoogleTokens(merchantId, 1).catch(err => console.error("Google token tracking err:", err));
            }
            return response.data.result;
        }

        return null;
    } catch (error) {
        if (error.message.includes('Insufficient Google API tokens')) {
            throw error;
        }
        console.error("\n❌ ==================== GOOGLE MAPS API ERROR ====================");
        console.error("API / Service: Google Places API (Place Details)");
        console.error("API Key Used:", apiKey || "None");
        console.error("Key Source:", source);
        console.error("Failed to fetch details for placeId:", placeId);
        console.error("Error Message:", error?.response?.data?.error_message || error?.response?.data || error.message);
        console.error("=================================================================\n");
        return null;
    }
};

export default {
    haversineDistance,
    getGoogleDrivingDistanceAndDuration,
    getReverseGeocode,
    getPlaceAutocomplete,
    getPlaceDetails,
};
