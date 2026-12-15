import { returnFormatter } from "../../../formatters/common.formatter.js";
import {
    invalidPricingAmountMessage,
    invalidPricingScopeMessage,
    invalidServiceTypeIdMessage,
    pricingCityIdRequiredMessage,
    pricingConfigRequiredMessage,
    pricingCountryIdRequiredMessage,
    pricingScopeRequiredMessage,
    pricingServiceTypeIdRequiredMessage,
    pricingStateIdRequiredMessage,
    pricingVehicleCategoryIdRequiredMessage
} from "../../../constants/adminMessage.constant.js";
import {
    buildPricingConfig,
    getPricingServiceSchema,
    isValidPricingNumber
} from "../../../formatters/merchant/pricing/pricing.formatter.js";
import {
    isValidPricingScope,
    normalizePricingScope
} from "./pricing.rules.js";

export const validatePricingScopePayload = (payload = {}) => {
    const scope = normalizePricingScope(payload.scope);
    if (!scope) {
        return returnFormatter(false, pricingScopeRequiredMessage);
    }

    if (!isValidPricingScope(scope)) {
        return returnFormatter(false, invalidPricingScopeMessage);
    }

    if (!payload.countryId) {
        return returnFormatter(false, pricingCountryIdRequiredMessage);
    }

    if (!payload.serviceTypeId) {
        return returnFormatter(false, pricingServiceTypeIdRequiredMessage);
    }

    if (!payload.vehicleCategoryId) {
        return returnFormatter(false, pricingVehicleCategoryIdRequiredMessage);
    }

    if (scope === "STATE" && !payload.stateId) {
        return returnFormatter(false, pricingStateIdRequiredMessage);
    }

    if (scope === "CITY" && !payload.stateId) {
        return returnFormatter(false, pricingStateIdRequiredMessage);
    }

    if (scope === "CITY" && !payload.cityId) {
        return returnFormatter(false, pricingCityIdRequiredMessage);
    }

    return returnFormatter(true, "", scope);
};

const ALLOWED_ADVANCE_PAYMENT_SERVICES = ["RENTAL", "OUTSTATION", "AIRPORT"];

const validatePricingNumberValues = (pricingConfig) => {
    const invalidField = Object.entries(pricingConfig || {}).find(([key, value]) => {
        if (value === undefined || value === null || value === "") {
            return false;
        }

        if (key === "packageName" || key === "package_name" || key === "advancePayment" || key === "advance_payment") {
            return false;
        }

        return Number.isNaN(Number(value)) || Number(value) < 0;
    });

    if (invalidField) {
        return returnFormatter(false, invalidPricingAmountMessage);
    }

    return returnFormatter(true, "", pricingConfig);
};

export const validateAdvancePaymentConfig = (configSource = {}, serviceCode = "") => {
    const rawAdvancePayment = configSource.advancePayment !== undefined
        ? configSource.advancePayment
        : configSource.advance_payment;

    if (rawAdvancePayment === undefined || rawAdvancePayment === null) {
        return returnFormatter(true, "");
    }

    const normalizedCode = String(serviceCode || "").trim().toUpperCase();
    if (!ALLOWED_ADVANCE_PAYMENT_SERVICES.includes(normalizedCode)) {
        return returnFormatter(
            false,
            `Advance payment configuration is not allowed for ${normalizedCode || "this service"}. It is only supported for RENTAL, OUTSTATION, and AIRPORT.`
        );
    }

    if (typeof rawAdvancePayment !== "object" || Array.isArray(rawAdvancePayment)) {
        return returnFormatter(false, "Invalid advance payment configuration format. Expected an object.");
    }

    const validateRule = (rule, ruleName) => {
        if (!rule) return returnFormatter(true, "");
        if (typeof rule !== "object" || Array.isArray(rule)) {
            return returnFormatter(false, `Invalid ${ruleName} advance payment rule. Expected an object.`);
        }

        const rawType = String(rule.type || rule.advancePaymentType || rule.calculationType || "").trim().toUpperCase();
        if (rawType && !["FIXED", "FLAT", "PERCENTAGE"].includes(rawType)) {
            return returnFormatter(false, `Invalid ${ruleName} advance payment type: '${rawType}'. Must be FIXED or PERCENTAGE.`);
        }

        const value = rule.value !== undefined ? Number(rule.value) : (rule.amount !== undefined ? Number(rule.amount) : undefined);
        if (value !== undefined) {
            if (Number.isNaN(value) || value < 0) {
                return returnFormatter(false, `Invalid ${ruleName} advance payment value: must be a non-negative number.`);
            }
            if ((rawType === "PERCENTAGE" || !rawType) && value > 100) {
                return returnFormatter(false, `Invalid ${ruleName} advance payment percentage: cannot exceed 100%.`);
            }
        }

        return returnFormatter(true, "");
    };

    const bookNowRule = rawAdvancePayment.bookNow || rawAdvancePayment.book_now || rawAdvancePayment.now;
    const bookNowValidation = validateRule(bookNowRule, "bookNow");
    if (!bookNowValidation.status) {
        return bookNowValidation;
    }

    const scheduleRule = rawAdvancePayment.schedule || rawAdvancePayment.scheduled || rawAdvancePayment.bookLater || rawAdvancePayment.book_later || rawAdvancePayment.later;
    const scheduleValidation = validateRule(scheduleRule, "schedule");
    if (!scheduleValidation.status) {
        return scheduleValidation;
    }

    return returnFormatter(true, "");
};

export const validatePricingConfigPayload = (payload, serviceCode, baseConfig = {}) => {
    const schema = getPricingServiceSchema(serviceCode);
    if (!schema) {
        return returnFormatter(false, invalidServiceTypeIdMessage);
    }

    const configSource = payload.pricingInput || {};
    if (!Object.keys(configSource).length && !Object.keys(baseConfig || {}).length) {
        return returnFormatter(false, pricingConfigRequiredMessage);
    }

    const advancePaymentValidation = validateAdvancePaymentConfig(configSource, serviceCode);
    if (!advancePaymentValidation.status) {
        return advancePaymentValidation;
    }

    const pricingConfig = buildPricingConfig(configSource, serviceCode, baseConfig || {});
    const numericValidation = validatePricingNumberValues(pricingConfig);
    if (!numericValidation.status) {
        return numericValidation;
    }

    const missingRequiredFields = schema.requiredFields.filter((field) => pricingConfig[field] === undefined || pricingConfig[field] === null || pricingConfig[field] === "");
    if (missingRequiredFields.length) {
        return returnFormatter(false, `${pricingConfigRequiredMessage}: ${missingRequiredFields.join(", ")}`);
    }

    return returnFormatter(true, "", pricingConfig);
};

export const isValidPricingAmount = isValidPricingNumber;
