import prisma from '../../../config/db.js';

const POSITIVE_CACHE_TTL_MS = 60 * 1000; // 60 seconds TTL for allowed origins
const NEGATIVE_CACHE_TTL_MS = 5 * 1000;  // 5 seconds TTL for rejected/unknown origins

// In-memory cache: normalizedOrigin -> { allowed, merchantId, reason, cachedAt, ttl }
const corsOriginCache = new Map();

// Allowed Origin Type Enum (matching Prisma MerchantCorsOriginType)
export const MERCHANT_CORS_ORIGIN_TYPES = Object.freeze({
    MERCHANT_WEB: 'MERCHANT_WEB',
    WEB_APP: 'WEB_APP',
    DRIVER_WEB: 'DRIVER_WEB',
    LANDING_PAGE: 'LANDING_PAGE',
    OTHER: 'OTHER',
});

export const ALLOWED_CORS_ORIGIN_TYPES = Object.values(MERCHANT_CORS_ORIGIN_TYPES);

/**
 * Normalizes and validates a CORS origin type.
 * Defaults to 'MERCHANT_WEB' if missing or invalid.
 * @param {string|undefined|null} type
 * @returns {'MERCHANT_WEB' | 'WEB_APP' | 'DRIVER_WEB' | 'LANDING_PAGE' | 'OTHER'}
 */
export const normalizeCorsOriginType = (type) => {
    if (!type || typeof type !== 'string') return MERCHANT_CORS_ORIGIN_TYPES.MERCHANT_WEB;
    const upper = type.trim().toUpperCase();
    return ALLOWED_CORS_ORIGIN_TYPES.includes(upper) ? upper : MERCHANT_CORS_ORIGIN_TYPES.MERCHANT_WEB;
};

/**
 * Resolves the primary URL for a merchant based on the requested origin type.
 * Searches database for an active origin matching the merchant and type.
 * Falls back to environment variable or standard default.
 *
 * @param {string} merchantId
 * @param {'MERCHANT_WEB' | 'WEB_APP' | 'DRIVER_WEB' | 'LANDING_PAGE' | 'OTHER'} [type='MERCHANT_WEB']
 * @param {string} [fallbackEnvKey='MERCHANT_PORTAL_URL']
 * @returns {Promise<string>}
 */
export const getMerchantOriginUrl = async (merchantId, type = MERCHANT_CORS_ORIGIN_TYPES.MERCHANT_WEB, fallbackEnvKey = 'MERCHANT_PORTAL_URL') => {
    const normalizedType = normalizeCorsOriginType(type);

    if (merchantId) {
        try {
            const match = await prisma.merchantCorsOrigin.findFirst({
                where: {
                    merchantId,
                    type: normalizedType,
                    isActive: true,
                },
                select: { origin: true },
                orderBy: { createdAt: 'asc' },
            });

            if (match?.origin) {
                return match.origin;
            }
        } catch (err) {
            console.error(`Failed to lookup merchant origin URL for merchant ${merchantId} and type ${type}:`, err);
        }
    }

    if (fallbackEnvKey && process.env[fallbackEnvKey]) {
        return process.env[fallbackEnvKey];
    }

    if (normalizedType === MERCHANT_CORS_ORIGIN_TYPES.WEB_APP) {
        return process.env.PASSENGER_APP_URL || process.env.FRONTEND_BASE_URL || 'https://cabalyst.com';
    }
    if (normalizedType === MERCHANT_CORS_ORIGIN_TYPES.DRIVER_WEB) {
        return process.env.DRIVER_APP_URL || process.env.FRONTEND_BASE_URL || 'https://driver.cabalyst.com';
    }

    return process.env.MERCHANT_PORTAL_URL || process.env.FRONTEND_BASE_URL || 'https://cabalyst.com';
};

/**
 * Normalizes an origin string (lowercased, trailing slash removed).
 * @param {string} origin
 * @returns {string}
 */
export const normalizeOrigin = (origin) => {
    if (!origin || typeof origin !== 'string') return '';
    return origin.trim().replace(/\/+$/, '').toLowerCase();
};

/**
 * Sanitizes and extracts the origin (scheme + host + port) from user/admin input.
 * Supports values like "https://merchant.app", "http://localhost:3000", or "merchant.app".
 * @param {string} input
 * @returns {string|null}
 */
export const sanitizeOriginInput = (input) => {
    if (!input || typeof input !== 'string') return null;
    let raw = input.trim();
    if (!raw) return null;

    if (!/^https?:\/\//i.test(raw)) {
        raw = `https://${raw}`;
    }

    try {
        const parsed = new URL(raw);
        return normalizeOrigin(parsed.origin);
    } catch {
        return null;
    }
};

/**
 * Parses and returns the set of static allowed origins configured via environment variables.
 * @returns {Set<string>}
 */
export const getStaticAllowedOrigins = () => {
    return new Set(
        String(process.env.CORS_ORIGINS || process.env.FRONTEND_BASE_URL || 'http://localhost:5173')
            .split(',')
            .map((origin) => normalizeOrigin(origin))
            .filter(Boolean),
    );
};

/**
 * Invalidates the in-memory CORS origin cache.
 * @param {string|null} [merchantId=null] If provided, removes cache entries for this merchant.
 * @param {string|string[]|object[]|null} [origins=null] If provided, removes cache entries for these specific origins.
 */
export const invalidateCorsOriginCache = (merchantId = null, origins = null) => {
    if (origins) {
        const originList = Array.isArray(origins) ? origins : [origins];
        for (const item of originList) {
            const raw = typeof item === 'string' ? item : item?.origin;
            const normalized = normalizeOrigin(raw);
            if (normalized) {
                corsOriginCache.delete(normalized);
            }
        }
    }

    if (merchantId) {
        for (const [key, value] of corsOriginCache.entries()) {
            if (value.merchantId === merchantId) {
                corsOriginCache.delete(key);
            }
        }
    }

    if (!merchantId && !origins) {
        corsOriginCache.clear();
    }
};

/**
 * Validates whether an incoming HTTP/WebSocket request origin is permitted.
 * Checks static env origins first, followed by in-memory cache, and finally the database.
 * 
 * Rules:
 * 1. Missing origin (e.g. mobile apps, curl, server-to-server) is allowed.
 * 2. Static env origins (Super Admin portals, dev origins) are always allowed.
 * 3. Registered merchant origins are allowed ONLY IF:
 *    - merchantCorsOrigin.isActive === true
 *    - merchant.isDeleted === false
 *    - merchant.status === 'ACTIVE'
 * 
 * @param {string|undefined|null} origin
 * @returns {Promise<{ allowed: boolean, merchantId?: string|null, reason: string, origin?: string }>}
 */
export const validateOrigin = async (origin) => {
    // 1. Missing origin (non-browser client) or local file:// testing ("null")
    if (!origin || origin === 'null') {
        return { allowed: true, reason: !origin ? 'NO_ORIGIN' : 'LOCAL_FILE_ORIGIN', origin: origin || '' };
    }

    const normalized = normalizeOrigin(origin);

    // 2. Allow localhost, 127.0.0.1, 10.0.2.2, or ngrok
    if (
        normalized.includes('localhost') ||
        normalized.includes('127.0.0.1') ||
        normalized.includes('10.0.2.2') ||
        normalized.includes('ngrok')
    ) {
        return { allowed: true, reason: 'LOCALHOST_ALLOWED', origin: normalized };
    }

    // 2. Static origins from .env
    const staticOrigins = getStaticAllowedOrigins();
    if (staticOrigins.has(normalized)) {
        return { allowed: true, reason: 'STATIC_ALLOWED', origin: normalized };
    }

    // 3. Cache check
    const cached = corsOriginCache.get(normalized);
    if (cached) {
        const ttl = cached.ttl || (cached.allowed ? POSITIVE_CACHE_TTL_MS : NEGATIVE_CACHE_TTL_MS);
        if (Date.now() - cached.cachedAt < ttl) {
            return {
                allowed: cached.allowed,
                merchantId: cached.merchantId,
                reason: cached.reason,
                origin: normalized,
            };
        }
    }

    // 4. Database lookup
    try {
        const corsRecord = await prisma.merchantCorsOrigin.findFirst({
            where: {
                origin: normalized,
                isActive: true,
                merchant: {
                    isDeleted: false,
                    status: 'ACTIVE',
                },
            },
            select: {
                id: true,
                merchantId: true,
                isActive: true,
                merchant: {
                    select: {
                        merchantId: true,
                        status: true,
                        isDeleted: true,
                    },
                },
            },
        });

        if (corsRecord) {
            corsOriginCache.set(normalized, {
                allowed: true,
                merchantId: corsRecord.merchantId,
                reason: 'MERCHANT_ACTIVE',
                cachedAt: Date.now(),
                ttl: POSITIVE_CACHE_TTL_MS,
            });

            return {
                allowed: true,
                merchantId: corsRecord.merchantId,
                reason: 'MERCHANT_ACTIVE',
                origin: normalized,
            };
        }

        // Determine specific reason for block/rejection
        const blockedRecord = await prisma.merchantCorsOrigin.findFirst({
            where: { origin: normalized },
            select: {
                merchantId: true,
                isActive: true,
                merchant: {
                    select: {
                        status: true,
                        isDeleted: true,
                    },
                },
            },
        });

        let reason = 'ORIGIN_NOT_REGISTERED';
        if (blockedRecord) {
            if (!blockedRecord.isActive) {
                reason = 'ORIGIN_INACTIVE';
            } else if (blockedRecord.merchant?.status === 'BLOCKED') {
                reason = 'MERCHANT_BLOCKED';
            } else if (blockedRecord.merchant?.isDeleted) {
                reason = 'MERCHANT_DELETED';
            } else if (blockedRecord.merchant?.status === 'INACTIVE') {
                reason = 'MERCHANT_INACTIVE';
            }
        }

        corsOriginCache.set(normalized, {
            allowed: false,
            merchantId: blockedRecord?.merchantId || null,
            reason,
            cachedAt: Date.now(),
            ttl: NEGATIVE_CACHE_TTL_MS,
        });

        return {
            allowed: false,
            merchantId: blockedRecord?.merchantId || null,
            reason,
            origin: normalized,
        };
    } catch (error) {
        console.error('Error during dynamic CORS validation:', error);
        return { allowed: false, reason: 'DB_ERROR', origin: normalized };
    }
};

/**
 * Express CORS middleware delegate callback.
 */
export const dynamicCorsDelegate = (req, callback) => {
    const origin = req.header('Origin');
    validateOrigin(origin)
        .then((result) => {
            if (result.allowed) {
                callback(null, {
                    origin: true,
                    credentials: true,
                    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS', 'PATCH'],
                });
            } else {
                callback(new Error(`CORS blocked for origin: ${origin} (Reason: ${result.reason})`));
            }
        })
        .catch((err) => callback(err));
};

/**
 * Universal origin validator callback compatible with both Express cors middleware and Socket.IO.
 */
export const corsOriginValidator = (origin, callback) => {
    validateOrigin(origin)
        .then((result) => {
            if (result.allowed) {
                callback(null, true);
            } else {
                callback(new Error(`CORS blocked for origin: ${origin} (Reason: ${result.reason})`));
            }
        })
        .catch((err) => callback(err));
};

export default {
    MERCHANT_CORS_ORIGIN_TYPES,
    ALLOWED_CORS_ORIGIN_TYPES,
    normalizeCorsOriginType,
    getMerchantOriginUrl,
    normalizeOrigin,
    sanitizeOriginInput,
    getStaticAllowedOrigins,
    invalidateCorsOriginCache,
    validateOrigin,
    dynamicCorsDelegate,
    corsOriginValidator,
};

