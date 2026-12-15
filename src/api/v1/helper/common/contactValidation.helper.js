import { z } from 'zod';

const realEmailSchema = z.string().trim().email('Invalid email address');
const reservedEmailDomains = new Set(['localhost']);
const reservedEmailSuffixes = ['.local', '.test', '.example', '.invalid'];

export const realEmailAddressInvalidMessage = 'Please use a real email address.';
export const tenDigitPhoneInvalidMessage = 'Phone number must be exactly 10 digits.';
export const DEFAULT_COUNTRY_CODE = '+91';

/**
 * Normalizes any country/dial code (e.g., "91", "+91", "0091", "") into "+<digits>" with a fallback of "+91".
 */
export const normalizeDialCode = (dialCode, fallback = DEFAULT_COUNTRY_CODE) => {
    const raw = String(dialCode ?? '').trim().replace(/\s+/g, '');
    if (!raw) return fallback;

    let digits = raw;
    if (digits.startsWith('00')) {
        digits = digits.slice(2);
    } else if (digits.startsWith('+')) {
        digits = digits.slice(1);
    }

    digits = digits.replace(/\D/g, '');
    if (!digits || digits.length > 4) {
        return fallback;
    }

    return `+${digits}`;
};

/**
 * Normalizes phone number + country code so DB persistence always stores E.164 (`+91XXXXXXXXXX`) in `phoneNo`
 * and normalized `+<dialCode>` (`+91`) in `countryCode`, while avoiding double-prefixing.
 */
export const normalizePhoneWithCountryCode = (
    phoneValue,
    dialCode = null,
    fallbackDialCode = DEFAULT_COUNTRY_CODE
) => {
    const raw = String(phoneValue ?? '').trim();
    const hasExplicitDialCode = dialCode !== undefined && dialCode !== null && String(dialCode).trim() !== '';
    const defaultCountryCode = normalizeDialCode(fallbackDialCode, DEFAULT_COUNTRY_CODE);
    const resolvedCountryCode = normalizeDialCode(dialCode, defaultCountryCode);

    if (!raw) {
        return {
            ok: false,
            message: tenDigitPhoneInvalidMessage,
            phoneNo: null,
            localPhoneNo: null,
            countryCode: resolvedCountryCode,
        };
    }

    const allDigits = raw.replace(/\D/g, '');

    if (!hasExplicitDialCode && raw.startsWith('+')) {
        if (/^91\d{10}$/.test(allDigits)) {
            const localPhoneNo = allDigits.slice(2);
            return {
                ok: true,
                message: null,
                phoneNo: `+91${localPhoneNo}`,
                localPhoneNo,
                countryCode: '+91',
            };
        }

        if (/^\d{10,15}$/.test(allDigits) && allDigits.length > 10) {
            const prefixLen = allDigits.length - 10;
            if (prefixLen >= 1 && prefixLen <= 4) {
                const extractedCode = `+${allDigits.slice(0, prefixLen)}`;
                const localPhoneNo = allDigits.slice(prefixLen);
                return {
                    ok: true,
                    message: null,
                    phoneNo: `+${allDigits}`,
                    localPhoneNo,
                    countryCode: extractedCode,
                };
            }
        }
    }

    const cleanDialDigits = resolvedCountryCode.slice(1);
    let localDigits = allDigits;

    if (raw.startsWith('+') && localDigits.startsWith(cleanDialDigits) && localDigits.length > cleanDialDigits.length) {
        localDigits = localDigits.slice(cleanDialDigits.length);
    } else if (cleanDialDigits === '91' && localDigits.length === 12 && localDigits.startsWith('91')) {
        localDigits = localDigits.slice(2);
    } else if (
        cleanDialDigits !== '91' &&
        localDigits.startsWith(cleanDialDigits) &&
        localDigits.length - cleanDialDigits.length >= 6 &&
        localDigits.length > 10
    ) {
        localDigits = localDigits.slice(cleanDialDigits.length);
    }

    if (localDigits.length === 11 && localDigits.startsWith('0')) {
        localDigits = localDigits.slice(1);
    }

    const isValidLocal = cleanDialDigits === '91'
        ? /^\d{10}$/.test(localDigits)
        : /^\d{6,14}$/.test(localDigits) && (cleanDialDigits.length + localDigits.length) <= 15;

    if (!isValidLocal) {
        return {
            ok: false,
            message: tenDigitPhoneInvalidMessage,
            phoneNo: null,
            localPhoneNo: null,
            countryCode: resolvedCountryCode,
        };
    }

    return {
        ok: true,
        message: null,
        phoneNo: `${resolvedCountryCode}${localDigits}`,
        localPhoneNo: localDigits,
        countryCode: resolvedCountryCode,
    };
};

/**
 * Builds candidate phone strings (`+91XXXXXXXXXX`, `91XXXXXXXXXX`, `XXXXXXXXXX`) so DB lookups match
 * both normalized E.164 rows and any legacy unprefixed rows.
 */
export const buildPhoneLookupCandidates = (
    phoneValue,
    dialCode = null,
    fallbackDialCode = DEFAULT_COUNTRY_CODE
) => {
    const candidates = new Set();
    const raw = String(phoneValue ?? '').trim();
    if (raw) candidates.add(raw);

    const digits = raw.replace(/\D/g, '');
    if (digits) {
        candidates.add(digits);
        candidates.add(`+${digits}`);
    }

    const normalized = normalizePhoneWithCountryCode(phoneValue, dialCode, fallbackDialCode);
    if (normalized.ok) {
        candidates.add(normalized.phoneNo);
        candidates.add(normalized.phoneNo.slice(1));
        candidates.add(normalized.localPhoneNo);
    }

    const tenDigit = validateTenDigitPhoneNo(phoneValue);
    if (tenDigit.ok) {
        const cc = normalizeDialCode(dialCode, fallbackDialCode);
        candidates.add(tenDigit.value);
        candidates.add(`${cc}${tenDigit.value}`);
        candidates.add(`${cc.slice(1)}${tenDigit.value}`);
        candidates.add(`+91${tenDigit.value}`);
        candidates.add(`91${tenDigit.value}`);
    }

    return [...candidates].filter(Boolean);
};

/**
 * Combines countryCode and phoneNo safely for display without duplicating `+91`.
 */
export const formatCombinedPhoneDisplay = (
    countryCode,
    phoneNo,
    fallbackDialCode = DEFAULT_COUNTRY_CODE
) => {
    if (!phoneNo) return null;
    const rawPhone = String(phoneNo).trim();
    if (!rawPhone) return null;
    if (rawPhone.startsWith('+')) return rawPhone;

    const cc = normalizeDialCode(countryCode, fallbackDialCode);
    const cleanDialDigits = cc.slice(1);
    const digits = rawPhone.replace(/\D/g, '');

    if (cleanDialDigits === '91' && digits.length === 12 && digits.startsWith('91')) {
        return `+${digits}`;
    }

    return `${cc}${rawPhone}`;
};

export const validateRealEmailAddress = (value, { allowReservedDomains = false } = {}) => {
    const parsed = realEmailSchema.safeParse(value);

    if (!parsed.success) {
        return {
            ok: false,
            message: 'Invalid email address',
            value: null,
        };
    }

    const normalized = parsed.data.toLowerCase();
    const domain = normalized.split('@')[1] || '';

    if (!allowReservedDomains) {
        const isReservedDomain =
            reservedEmailDomains.has(domain) ||
            reservedEmailSuffixes.some((suffix) => domain.endsWith(suffix));

        if (isReservedDomain) {
            return {
                ok: false,
                message: realEmailAddressInvalidMessage,
                value: null,
            };
        }
    }

    return {
        ok: true,
        message: null,
        value: normalized,
    };
};

export const validateTenDigitPhoneNo = (value) => {
    let normalized = String(value || '').replace(/\D/g, '').trim();

    // Strip country code: if 12 digits and starts with 91, take last 10
    if (normalized.length === 12 && normalized.startsWith('91')) {
        normalized = normalized.slice(2);
    }

    // Strip country code: if 11 digits and starts with 0, take last 10
    if (normalized.length === 11 && normalized.startsWith('0')) {
        normalized = normalized.slice(1);
    }

    if (!/^\d{10}$/.test(normalized)) {
        return {
            ok: false,
            message: tenDigitPhoneInvalidMessage,
            value: null,
        };
    }

    return {
        ok: true,
        message: null,
        value: normalized,
    };
};
