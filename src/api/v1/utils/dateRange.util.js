const DATE_ONLY_REGEX = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Parses a date input into a valid Date instance, returning null for empty or invalid values.
 */
export const parseValidDate = (value) => {
    if (value === undefined || value === null || value === '') return null;
    const parsed = value instanceof Date ? new Date(value.getTime()) : new Date(value);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
};

const isUtcMidnight = (date) =>
    date.getUTCHours() === 0 &&
    date.getUTCMinutes() === 0 &&
    date.getUTCSeconds() === 0 &&
    date.getUTCMilliseconds() === 0;

const isLocalMidnight = (date) =>
    date.getHours() === 0 &&
    date.getMinutes() === 0 &&
    date.getSeconds() === 0 &&
    date.getMilliseconds() === 0;

/**
 * Normalizes a date boundary to the start of its day (00:00:00.000) when date-only or midnight.
 * Preserves explicit non-midnight timestamps and returns undefined when input is empty.
 */
export const normalizeStartOfDay = (value) => {
    if (value === undefined || value === null || value === '') return undefined;
    const parsed = parseValidDate(value);
    if (!parsed) return undefined;

    if (typeof value === 'string' && DATE_ONLY_REGEX.test(value.trim())) {
        parsed.setUTCHours(0, 0, 0, 0);
        return parsed;
    }

    if (isUtcMidnight(parsed)) {
        parsed.setUTCHours(0, 0, 0, 0);
        return parsed;
    }

    if (isLocalMidnight(parsed)) {
        parsed.setHours(0, 0, 0, 0);
    }

    return parsed;
};

/**
 * Normalizes a date boundary to the end of its 24-hour day (23:59:59.999) when date-only or midnight.
 * Preserves explicit non-midnight timestamps and returns undefined when input is empty.
 */
export const normalizeEndOfDay = (value) => {
    if (value === undefined || value === null || value === '') return undefined;
    const parsed = parseValidDate(value);
    if (!parsed) return undefined;

    if (typeof value === 'string' && DATE_ONLY_REGEX.test(value.trim())) {
        parsed.setUTCHours(23, 59, 59, 999);
        return parsed;
    }

    if (isUtcMidnight(parsed)) {
        parsed.setUTCHours(23, 59, 59, 999);
        return parsed;
    }

    if (isLocalMidnight(parsed)) {
        parsed.setHours(23, 59, 59, 999);
    }

    return parsed;
};

/**
 * Builds an inclusive Prisma date range object ({ gte, lte }) with end-of-day completion on toDate.
 */
export const buildInclusiveDateRange = (fromDate, toDate) => {
    const start = normalizeStartOfDay(fromDate);
    const end = normalizeEndOfDay(toDate);

    if (!start && !end) return null;

    return {
        ...(start ? { gte: start } : {}),
        ...(end ? { lte: end } : {}),
    };
};

/**
 * Resolves the effective expiry timestamp, extending date-only/midnight dates to 23:59:59.999.
 */
export const resolveEffectiveExpiryDate = (expiryDate) => {
    const parsed = parseValidDate(expiryDate);
    if (!parsed) return null;
    return normalizeEndOfDay(parsed);
};

/**
 * Lower bound for Prisma `expiryDate: { gte }` queries so midnight-stored dates remain active all 24 hours.
 */
export const getExpiryLookupThreshold = (now = new Date()) => {
    const threshold = new Date(now instanceof Date ? now.getTime() : Date.now());
    threshold.setUTCHours(0, 0, 0, 0);
    return threshold;
};

/**
 * Checks whether an expiryDate has passed, honoring full 24-hour validity for date-only/midnight dates.
 */
export const isExpiryDateExpired = (expiryDate, now = new Date()) => {
    const effectiveExpiry = resolveEffectiveExpiryDate(expiryDate);
    if (!effectiveExpiry) return false;
    const compareTime = now instanceof Date ? now.getTime() : new Date(now).getTime();
    return effectiveExpiry.getTime() < compareTime;
};

