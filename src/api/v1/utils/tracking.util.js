import crypto from 'crypto';
import prisma from '../config/db.js';

/**
 * Generates an unguessable 32-character hex tracking token prefixed with 'trk_'
 * @returns {string}
 */
export const generateTrackingToken = () => {
    return 'trk_' + crypto.randomBytes(16).toString('hex');
};

/**
 * Builds the fully qualified tracking URL based on merchant custom domain or system fallback.
 * @param {string} token 
 * @param {string|null} merchantDomain 
 * @returns {string|null}
 */
export const buildTrackingUrl = (token, merchantDomain = null) => {
    if (!token) return null;
    let base = merchantDomain && typeof merchantDomain === 'string' && merchantDomain.trim().length > 0
        ? merchantDomain.trim()
        : (process.env.TRACKING_WEB_URL || 'https://track.rideswift.com');
    base = base.replace(/\/+$/, '');
    return `${base}/${token}`;
};

let cachedVehicleIcons = null;
let cacheExpiresAt = 0;
const CACHE_TTL_MS = 60 * 1000; // 1 minute in-memory cache

export const invalidateAdminTrackingVehicleIconsCache = () => {
    cachedVehicleIcons = null;
    cacheExpiresAt = 0;
};

export const DEFAULT_TRACKING_VEHICLE_ICONS = {
    CAR: 'https://cdn-icons-png.flaticon.com/512/3202/3202926.png',
    BIKE: 'https://cdn-icons-png.flaticon.com/512/2972/2972185.png',
    AUTO: 'https://cdn-icons-png.flaticon.com/512/1048/1048313.png',
};

/**
 * Resolves the global vehicle tracking icons for each VehicleSuperType (CAR, BIKE, AUTO).
 * Uses in-memory caching to avoid database queries on high-frequency tracking/nearby calls.
 */
export const getAdminTrackingVehicleIcons = async (tx = prisma) => {
    const now = Date.now();
    if (cachedVehicleIcons && now < cacheExpiresAt) {
        return cachedVehicleIcons;
    }

    try {
        const settings = await tx.adminSetting.findFirst({
            select: {
                trackingCarIcon: true,
                trackingBikeIcon: true,
                trackingAutoIcon: true,
            },
        });

        cachedVehicleIcons = {
            CAR: settings?.trackingCarIcon || DEFAULT_TRACKING_VEHICLE_ICONS.CAR,
            BIKE: settings?.trackingBikeIcon || DEFAULT_TRACKING_VEHICLE_ICONS.BIKE,
            AUTO: settings?.trackingAutoIcon || DEFAULT_TRACKING_VEHICLE_ICONS.AUTO,
        };
        cacheExpiresAt = now + CACHE_TTL_MS;
        return cachedVehicleIcons;
    } catch (err) {
        console.error('Error fetching admin tracking vehicle icons:', err?.message);
        return DEFAULT_TRACKING_VEHICLE_ICONS;
    }
};

/**
 * Resolves tracking icon for a specific VehicleSuperType (e.g., 'CAR', 'BIKE', 'AUTO')
 */
export const resolveTrackingVehicleIcon = (superType, vehicleIcons) => {
    if (!superType) return null;
    const normalized = String(superType).trim().toUpperCase();
    return vehicleIcons?.[normalized] || null;
};

const formatShortAddress = (addr, fallback) => {
    if (!addr) return fallback;
    const parts = addr.split(',').map((p) => p.trim()).filter(Boolean);
    if (parts.length === 0) return fallback;
    const meaningful = [];
    for (const p of parts) {
        meaningful.push(p);
        if (/[a-zA-Z]/.test(p) && p.length >= 3) break;
        if (meaningful.length >= 3) break;
    }
    return meaningful.join(', ');
};

/**
 * Builds a structured share tracking object for a booking, ready for frontend one-click copying,
 * WhatsApp sharing, and SMS sending.
 * @param {object} booking
 * @returns {object|null}
 */
export const buildShareTrackingObject = (booking) => {
    if (!booking) return null;
    const token = booking.trackingToken || null;
    if (!token) return null;

    const merchantDomain = booking.merchant?.platformSettings?.trackingDomain || null;
    const trackingUrl = buildTrackingUrl(token, merchantDomain);
    const merchantName = booking.merchant?.name || 'RideSwift';

    const pickupLoc = formatShortAddress(booking.pickupAddress, 'Pickup');
    const dropLoc = formatShortAddress(booking.dropAddress, 'Destination');

    const driverName = booking.driver?.displayName
        || (booking.driver?.firstName ? `${booking.driver.firstName} ${booking.driver.lastName || ''}`.trim() : null)
        || null;
    const vehicleModel = booking.driver?.vehicle?.vehicleModel
        || booking.vehicle?.vehicleModel
        || booking.vehicleCategory?.name
        || null;
    const vehiclePlateNo = booking.driver?.vehicle?.vehiclePlateNo
        || booking.vehicle?.vehiclePlateNo
        || null;

    let driverVehicleSnippet = '';
    if (driverName && vehiclePlateNo) {
        driverVehicleSnippet = ` with driver ${driverName} (${vehiclePlateNo})`;
    } else if (driverName) {
        driverVehicleSnippet = ` with driver ${driverName}`;
    }

    const shareMessage = `Track my ${merchantName} ride from ${pickupLoc} to ${dropLoc}${driverVehicleSnippet}: ${trackingUrl}`;

    return {
        shareMessage,
        trackingUrl,
        trackingToken: token,
        whatsappUrl: `https://api.whatsapp.com/send?text=${encodeURIComponent(shareMessage)}`,
        smsUrl: `sms:?&body=${encodeURIComponent(shareMessage)}`,
        driverName,
        vehicleModel,
        vehiclePlateNo,
        pickupAddress: booking.pickupAddress || null,
        dropAddress: booking.dropAddress || null,
    };
};

