import {
    invalidPromoCodeMessage,
    promoCodeBookingTypeMismatchMessage,
    promoCodeDisabledMessage,
    promoCodeExpiredMessage,
    promoCodeLocationMismatchMessage,
    promoCodeMinOrderValueMessage,
    promoCodeUserUsageLimitReachedMessage,
    promoCodeUsageLimitReachedMessage
} from "../constants/userMessage.constant.js";

import { toRound2 } from "./currency.js";
import { isExpiryDateExpired } from "../utils/dateRange.util.js";

export const promoDecimalTwo = toRound2;

export const promoToNumber = (value) => {
    if (value === null || value === undefined) return 0;
    if (typeof value?.toNumber === "function") return value.toNumber();
    return Number(value);
};

export const validatePromoApplicability = ({
    promoCode,
    serviceTypeId,
    bookingStateId = null,
    bookingCityId = null,
    orderAmount = 0,
    usedCount = 0,
    usedByPassengerCount = 0,
    now = new Date(),
    ignoreMinOrderValue = false
}) => {
    if (!promoCode) {
        return { valid: false, message: invalidPromoCodeMessage };
    }

    if (!promoCode.isEnabled) {
        return { valid: false, message: promoCodeDisabledMessage };
    }

    if (promoCode.expiryDate && isExpiryDateExpired(promoCode.expiryDate, now)) {
        return { valid: false, message: promoCodeExpiredMessage };
    }

    if (promoCode.serviceTypeId && promoCode.serviceTypeId !== serviceTypeId) {
        return { valid: false, message: promoCodeBookingTypeMismatchMessage };
    }

    if (promoCode.usageLimit !== null && promoCode.usageLimit !== undefined && usedCount >= promoCode.usageLimit) {
        return { valid: false, message: promoCodeUsageLimitReachedMessage };
    }

    if (
        promoCode.maxUsagePerUser !== null &&
        promoCode.maxUsagePerUser !== undefined &&
        usedByPassengerCount >= promoCode.maxUsagePerUser
    ) {
        return { valid: false, message: promoCodeUserUsageLimitReachedMessage };
    }

    if (
        !ignoreMinOrderValue &&
        promoCode.minOrderValue !== null &&
        promoCode.minOrderValue !== undefined &&
        promoToNumber(orderAmount) < promoToNumber(promoCode.minOrderValue)
    ) {
        return { valid: false, message: promoCodeMinOrderValueMessage };
    }

    if (promoCode.locationScope === "STATE" && promoCode.stateId && promoCode.stateId !== bookingStateId) {
        return { valid: false, message: promoCodeLocationMismatchMessage };
    }

    if (promoCode.locationScope === "CITY" && promoCode.cityId && promoCode.cityId !== bookingCityId) {
        return { valid: false, message: promoCodeLocationMismatchMessage };
    }

    return { valid: true };
};

export const calculatePromoDiscount = ({ promoCode, amount }) => {
    const baseAmount = promoToNumber(amount);

    if (!promoCode || baseAmount <= 0) {
        return 0;
    }

    let discount = 0;

    if (promoCode.discountType === "PERCENTAGE") {
        discount = promoDecimalTwo((baseAmount * promoToNumber(promoCode.discountValue)) / 100);

        if (promoCode.maxDiscountAmount !== null && promoCode.maxDiscountAmount !== undefined) {
            discount = Math.min(discount, promoToNumber(promoCode.maxDiscountAmount));
        }
    } else {
        discount = promoToNumber(promoCode.discountValue);
    }

    return promoDecimalTwo(Math.min(discount, baseAmount));
};
