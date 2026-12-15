import crypto from 'crypto';
import prisma from '../config/db.js';

export const BOOKING_DISPLAY_PREFIX_MAP = Object.freeze({
    NORMAL: 'LOC',
    LOCAL: 'LOC',
    LOCAL_RIDE: 'LOC',
    RIDE: 'LOC',
    OUTSTATION: 'OUT',
    AIRPORT: 'AIR',
    PARCEL: 'PRC',
    RENTAL: 'RNT',
});

/**
 * Generates a cryptographically random 6-digit numeric string (100000 - 999999).
 * @returns {string}
 */
export const generateSixDigitCode = () => String(crypto.randomInt(100000, 1000000));

/**
 * Formats a Driver displayId using the unified Option B pattern: `DRV-XXXXXX`.
 * @returns {string}
 */
export const formatDriverDisplayId = () => `DRV-${generateSixDigitCode()}`;

/**
 * Generates a unique Driver displayId (`DRV-XXXXXX`) verified against the database.
 * Falls back to 8 digits if all 6-digit attempts collide under extreme density.
 * @param {object} [tx=prisma]
 * @returns {Promise<string>}
 */
export const generateUniqueDriverDisplayId = async (tx = prisma) => {
    for (let attempt = 0; attempt < 25; attempt++) {
        const displayId = formatDriverDisplayId();
        const existingUser = await tx.user.findUnique({
            where: { displayId },
            select: { uid: true },
        });
        if (!existingUser) {
            return displayId;
        }
    }

    return `DRV-${crypto.randomInt(10000000, 100000000)}`;
};

/**
 * Formats a Booking displayId using the unified Option B pattern: `<TYPE>-XXXXXX`
 * (`LOC-XXXXXX`, `OUT-XXXXXX`, `AIR-XXXXXX`, `PRC-XXXXXX`, `RNT-XXXXXX`).
 * @param {string} [bookingType='NORMAL']
 * @returns {string}
 */
export const formatBookingDisplayId = (bookingType = 'NORMAL') => {
    const normalizedType = String(bookingType || 'NORMAL').trim().toUpperCase();
    const prefix = BOOKING_DISPLAY_PREFIX_MAP[normalizedType] || 'BKG';
    return `${prefix}-${generateSixDigitCode()}`;
};

/**
 * Generates a unique Booking displayId (`<TYPE>-XXXXXX`) verified against the database.
 * @param {string} [bookingType='NORMAL']
 * @param {object} [tx=prisma]
 * @returns {Promise<string>}
 */
export const generateUniqueBookingDisplayId = async (bookingType = 'NORMAL', tx = prisma) => {
    const normalizedType = String(bookingType || 'NORMAL').trim().toUpperCase();
    const prefix = BOOKING_DISPLAY_PREFIX_MAP[normalizedType] || 'BKG';

    for (let attempt = 0; attempt < 25; attempt++) {
        const displayId = `${prefix}-${generateSixDigitCode()}`;
        const existingBooking = await tx.booking.findUnique({
            where: { displayId },
            select: { bookingId: true },
        });
        if (!existingBooking) {
            return displayId;
        }
    }

    return `${prefix}-${crypto.randomInt(10000000, 100000000)}`;
};

