import redisClient from "../config/redis.js";
import { haversineDistance } from "../utils/geospatial.js";
import { toRound2 } from "../utils/currency.js";

const isRedisAvailable = () =>
    typeof redisClient?.isReady === "boolean" ? redisClient.isReady : false;

const REDIS_PREFIX = "trip:distance:";
const TRIP_TTL_SECONDS = 86400; // 24 hours

// Jitter and Sanity Thresholds
const MIN_DISPLACEMENT_KM = 0.020; // 20 meters: below this is stationary GPS drift/jitter
const MIN_SPEED_KMH = 2.0;         // 2 km/h: speeds below this are considered stationary
const MAX_SPEED_KMH = 160.0;       // 160 km/h: speeds above this are considered GPS glitches/teleports

// In-memory fallback cache for development or when Redis is offline
const localTripDistanceCache = new Map();

/**
 * Initialize distance tracking for a booking when the ride starts (IN_PROGRESS).
 */
export const initTripTracking = async (bookingId, initialCoords = null) => {
    if (!bookingId) return;

    const lat = initialCoords?.latitude !== undefined && initialCoords?.latitude !== null
        ? Number(initialCoords.latitude)
        : null;
    const lng = initialCoords?.longitude !== undefined && initialCoords?.longitude !== null
        ? Number(initialCoords.longitude)
        : null;

    const state = {
        bookingId,
        totalDistanceKm: 0,
        startLat: lat,
        startLng: lng,
        lastLat: lat,
        lastLng: lng,
        lastTimestamp: Date.now(),
        pingsCount: 0,
        validMovementsCount: 0,
    };

    localTripDistanceCache.set(bookingId, state);

    if (isRedisAvailable()) {
        try {
            await redisClient.set(`${REDIS_PREFIX}${bookingId}`, JSON.stringify(state), {
                EX: TRIP_TTL_SECONDS,
            });
        } catch (error) {
            console.error(`[TripDistanceTracker] Redis init failed for ${bookingId}:`, error.message);
        }
    }

    console.log(`[TripDistanceTracker:Init] Initialized tracking for bookingId=${bookingId} coords=(${lat}, ${lng})`);
};

/**
 * Get current trip tracking state from Redis or local memory.
 */
const getTripState = async (bookingId) => {
    if (isRedisAvailable()) {
        try {
            const raw = await redisClient.get(`${REDIS_PREFIX}${bookingId}`);
            if (raw) {
                return JSON.parse(raw);
            }
        } catch (error) {
            console.error(`[TripDistanceTracker] Redis get failed for ${bookingId}:`, error.message);
        }
    }
    return localTripDistanceCache.get(bookingId) || null;
};

/**
 * Save trip tracking state to Redis and local memory.
 */
const saveTripState = async (bookingId, state) => {
    localTripDistanceCache.set(bookingId, state);

    if (isRedisAvailable()) {
        try {
            await redisClient.set(`${REDIS_PREFIX}${bookingId}`, JSON.stringify(state), {
                EX: TRIP_TTL_SECONDS,
            });
        } catch (error) {
            console.error(`[TripDistanceTracker] Redis save failed for ${bookingId}:`, error.message);
        }
    }
};

/**
 * Record a location ping emitted by the driver app during an active trip.
 * Filters out stationary jitter and GPS glitches.
 */
export const recordTripLocationPing = async (bookingId, currentCoords, reportedSpeed = null) => {
    if (!bookingId || !currentCoords) return 0;

    const currentLat = Number(currentCoords.latitude ?? currentCoords.lat);
    const currentLng = Number(currentCoords.longitude ?? currentCoords.lng);

    if (!Number.isFinite(currentLat) || !Number.isFinite(currentLng)) {
        return 0;
    }

    let state = await getTripState(bookingId);
    if (!state) {
        await initTripTracking(bookingId, { latitude: currentLat, longitude: currentLng });
        return 0;
    }

    const now = Date.now();
    state.pingsCount = (state.pingsCount || 0) + 1;

    // First coordinate received after init without initial coords
    if (state.lastLat === null || state.lastLng === null) {
        state.lastLat = currentLat;
        state.lastLng = currentLng;
        state.lastTimestamp = now;
        await saveTripState(bookingId, state);
        return state.totalDistanceKm || 0;
    }

    const deltaDistanceKm = haversineDistance(
        { latitude: state.lastLat, longitude: state.lastLng },
        { latitude: currentLat, longitude: currentLng },
    );

    const deltaSeconds = Math.max(1, (now - (state.lastTimestamp || now)) / 1000);
    const impliedSpeedKmh = (deltaDistanceKm / deltaSeconds) * 3600;

    // Filter 1: Stationary Jitter Filter (displacement < 20 meters or reported speed < 2 km/h)
    if (deltaDistanceKm < MIN_DISPLACEMENT_KM) {
        // Discard stationary GPS noise (phone on desk, traffic light, waiting)
        return state.totalDistanceKm || 0;
    }

    if (reportedSpeed !== null && reportedSpeed !== undefined && Number(reportedSpeed) < MIN_SPEED_KMH && deltaDistanceKm < 0.050) {
        // Driver reported speed is 0 or near-zero, discard small drift
        return state.totalDistanceKm || 0;
    }

    // Filter 2: Teleportation / Anomaly Filter (implied speed > 160 km/h)
    if (impliedSpeedKmh > MAX_SPEED_KMH) {
        console.warn(`[TripDistanceTracker:Anomaly] Discarded GPS glitch for ${bookingId}: deltaDistance=${deltaDistanceKm.toFixed(3)}km in ${deltaSeconds}s (implied speed: ${impliedSpeedKmh.toFixed(1)} km/h)`);
        return state.totalDistanceKm || 0;
    }

    // Valid movement passed all filters
    state.totalDistanceKm = toRound2((state.totalDistanceKm || 0) + deltaDistanceKm);
    state.lastLat = currentLat;
    state.lastLng = currentLng;
    state.lastTimestamp = now;
    state.validMovementsCount = (state.validMovementsCount || 0) + 1;

    await saveTripState(bookingId, state);

    return state.totalDistanceKm;
};

/**
 * Retrieve the verified distance accumulated by the server for a booking.
 * Returns null if tracking was never initialized for this booking.
 */
export const getTripTrackedDistance = async (bookingId) => {
    if (!bookingId) return null;
    const state = await getTripState(bookingId);
    if (!state) return null;
    return toRound2(state.totalDistanceKm || 0);
};

/**
 * Retrieve full tracking metadata (distance + initial start coordinates).
 */
export const getTripTrackingMetadata = async (bookingId) => {
    if (!bookingId) return null;
    const state = await getTripState(bookingId);
    if (!state) return null;
    return {
        totalDistanceKm: toRound2(state.totalDistanceKm || 0),
        startLat: state.startLat ?? null,
        startLng: state.startLng ?? null,
        pingsCount: state.pingsCount || 0,
    };
};

/**
 * Remove tracking state from memory and Redis upon trip completion or cancellation.
 */
export const clearTripTracking = async (bookingId) => {
    if (!bookingId) return;
    localTripDistanceCache.delete(bookingId);

    if (isRedisAvailable()) {
        try {
            await redisClient.del(`${REDIS_PREFIX}${bookingId}`);
        } catch (error) {
            console.error(`[TripDistanceTracker] Redis del failed for ${bookingId}:`, error.message);
        }
    }
};

export default {
    initTripTracking,
    recordTripLocationPing,
    getTripTrackedDistance,
    getTripTrackingMetadata,
    clearTripTracking,
};

