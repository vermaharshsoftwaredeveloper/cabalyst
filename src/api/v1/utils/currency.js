/**
 * Currency & Price Rounding Utilities
 * Ensures all monetary values, fares, taxes, commissions, discounts,
 * and balances are strictly rounded to 2 decimal places.
 * Example: 99.66559988 -> 99.67
 */

export const toRound2 = (value, fallback = 0) => {
    if (value === null || value === undefined || value === '') return fallback;
    const num = typeof value?.toNumber === 'function' ? value.toNumber() : Number(value);
    if (!Number.isFinite(num)) return fallback;
    return Math.round((num + Number.EPSILON) * 100) / 100;
};

// Aliases for convenience & backward compatibility
export const decimalTwo = toRound2;
export const promoDecimalTwo = toRound2;
