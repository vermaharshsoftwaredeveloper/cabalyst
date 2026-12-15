import { normalizePricingScope } from "../../../helper/merchant/pricing/pricing.rules.js";

const getFirstDefinedValue = (source, aliases = []) => {
    for (const alias of aliases) {
        if (source?.[alias] !== undefined) {
            return source[alias];
        }
    }

    return undefined;
};

const normalizeNullableId = (value) => {
    if (value === undefined) return undefined;
    if (value === null || value === "") return null;
    return value;
};

const normalizeNumericValue = (value) => {
    if (value === undefined || value === null || value === "") {
        return undefined;
    }

    if (typeof value === "number") {
        return Number.isFinite(value) ? value : Number.NaN;
    }

    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : Number.NaN;
};

const pricingFieldAliases = {
    baseFare: ["baseFare", "base_fare"],
    perKmCharge: ["perKmCharge", "perKm", "per_km"],
    perMinCharge: ["perMinCharge", "perMin", "per_min"],
    minimumFare: ["minimumFare", "minimum_fare"],
    fixedKm: ["fixedKm", "fixed_km"],
    fixedHours: ["fixedHours", "fixed_hours", "fixedMinutes", "fixed_minutes"],
    freeTime: ["freeTime", "free_time"],
    waitingChargePerMin: ["waitingChargePerMin", "waitingCharge", "waiting_charge_per_min"],
    nightCharge: ["nightCharge", "nightSurcharge", "night_surcharge"],
    cancellationFee: ["cancellationFee", "cancellation_charge"],
    weatherCharge: ["weatherCharge", "weather_charge"],
    peakHourCharge: ["peakHourCharge", "peak_hour_charge"],
    airportSurcharge: ["airportSurcharge", "airport_surcharge"],
    parkingCharge: ["parkingCharge", "parking_charge"],
    meetAndGreetFee: ["meetAndGreetFee", "meet_and_greet_fee"],
    driverAllowancePerDay: ["driverAllowancePerDay", "driverAllowance", "driver_allowance", "driver_allowance_per_day"],
    haltCharge: ["haltCharge", "halt_charge"],
    extraKmCharge: ["extraKmCharge", "extra_km_charge"],
    rateAfterFixedKm: ["rateAfterFixedKm", "rate_after_fixed_km"],
    rateAfterFixedTime: ["rateAfterFixedTime", "rate_after_fixed_time"],
    fragileItemSurcharge: ["fragileItemSurcharge", "fragile_item_surcharge"],
    insuranceChargePer100: ["insuranceChargePer100", "insurancePer100", "insurance_per_100"],
    weightSurchargePerKg: ["weightSurchargePerKg", "weightSurcharge", "weight_surcharge", "weight_charge_per_kg"],
    codCharge: ["codCharge", "cod_charge"],
    waitingChargeAfterMin: ["waitingChargeAfterMin", "waiting_charge_after_min", "waiting_charge_after_time", "waitingChargeAfterTime"],
    cancellationFeeAfterRides: ["cancellationFeeAfterRides", "cancellation_fee_after_rides", "cancellationFeeAfterCount", "cancellationFeeAfterRidesLimit"],
    cancellationFeeAfterMin: ["cancellationFeeAfterMin", "cancellation_fee_after_min", "cancellationWindowMin", "cancellation_window_min", "freeCancellationMin", "cancellationTimeLimitMin"],
    packageName: ["packageName", "package_name"],
    packageFare: ["packageFare", "package_fare", "packagePrice", "package_price"],
    advancePayment: ["advancePayment", "advance_payment"],
    maxWeightInKg: ["maxWeightInKg", "max_weight_in_kg", "maxWeight", "max_weight"],
    maxKmLimit: ["maxKmLimit", "max_km_limit", "maxKm", "max_km"]
};

const allPricingFields = [
    "baseFare",
    "perKmCharge",
    "perMinCharge",
    "minimumFare",
    "fixedKm",
    "fixedHours",
    "freeTime",
    "waitingChargePerMin",
    "nightCharge",
    "cancellationFee",
    "weatherCharge",
    "peakHourCharge",
    "airportSurcharge",
    "parkingCharge",
    "meetAndGreetFee",
    "driverAllowancePerDay",
    "haltCharge",
    "extraKmCharge",
    "rateAfterFixedKm",
    "rateAfterFixedTime",
    "fragileItemSurcharge",
    "insuranceChargePer100",
    "weightSurchargePerKg",
    "codCharge",
    "waitingChargeAfterMin",
    "cancellationFeeAfterRides",
    "cancellationFeeAfterMin",
    "packageName",
    "packageFare",
    "advancePayment",
    "maxWeightInKg",
    "maxKmLimit"
];

const pricingServiceSchemas = {
    LOCAL: {
        label: "Local",
        requiredFields: ["perKmCharge", "perMinCharge", "minimumFare"],
        fields: [
            "perKmCharge",
            "perMinCharge",
            "minimumFare",
            "waitingChargePerMin",
            "waitingChargeAfterMin",
            "nightCharge",
            "cancellationFee",
            "cancellationFeeAfterRides",
            "weatherCharge",
            "peakHourCharge",
            "maxKmLimit"
        ]
    },
    PARCEL: {
        label: "Parcel",
        requiredFields: ["perKmCharge", "perMinCharge", "minimumFare"],
        fields: [
            "perKmCharge",
            "perMinCharge",
            "minimumFare",
            "waitingChargePerMin",
            "waitingChargeAfterMin",
            "nightCharge",
            "cancellationFee",
            "cancellationFeeAfterRides",
            "weatherCharge",
            "peakHourCharge",
            "weightSurchargePerKg",
            "codCharge",
            "maxWeightInKg"
        ]
    },
    AIRPORT: {
        label: "Airport",
        requiredFields: ["perKmCharge", "perMinCharge", "minimumFare"],
        fields: [
            "perKmCharge",
            "perMinCharge",
            "minimumFare",
            "waitingChargePerMin",
            "waitingChargeAfterMin",
            "nightCharge",
            "cancellationFee",
            "cancellationFeeAfterRides",
            "airportSurcharge",
            "parkingCharge",
            "meetAndGreetFee",
            "weatherCharge",
            "peakHourCharge",
            "advancePayment"
        ]
    },
    OUTSTATION: {
        label: "Outstation",
        requiredFields: ["baseFare", "perKmCharge", "perMinCharge", "freeTime", "driverAllowancePerDay", "haltCharge", "extraKmCharge"],
        fields: [
            "baseFare",
            "perKmCharge",
            "perMinCharge",
            "freeTime",
            "waitingChargePerMin",
            "waitingChargeAfterMin",
            "driverAllowancePerDay",
            "haltCharge",
            "nightCharge",
            "cancellationFee",
            "cancellationFeeAfterRides",
            "extraKmCharge",
            "advancePayment"
        ]
    },
    RENTAL: {
        label: "Rental",
        requiredFields: ["packageName", "packageFare", "fixedKm", "fixedHours", "rateAfterFixedKm", "rateAfterFixedTime"],
        fields: [
            "packageName",
            "packageFare",
            "fixedKm",
            "fixedHours",
            "rateAfterFixedKm",
            "rateAfterFixedTime",
            "nightCharge",
            "cancellationFee",
            "cancellationFeeAfterRides",
            "weatherCharge",
            "peakHourCharge",
            "advancePayment"
        ]
    }
};

const ALLOWED_ADVANCE_PAYMENT_SERVICES = ["RENTAL", "OUTSTATION", "AIRPORT"];

export const normalizeAdvancePaymentConfig = (source, baseConfig = {}) => {
    const raw = getFirstDefinedValue(source, ["advancePayment", "advance_payment"]);
    if (raw === undefined) {
        return baseConfig?.advancePayment ?? null;
    }

    if (raw === null || raw === false) {
        return {
            isEnabled: false,
            bookNow: null,
            schedule: null
        };
    }

    if (typeof raw !== "object" || Array.isArray(raw)) {
        return null;
    }

    const isEnabled = raw.isEnabled !== undefined
        ? Boolean(raw.isEnabled)
        : (raw.is_enabled !== undefined ? Boolean(raw.is_enabled) : true);

    const parseRule = (ruleObj) => {
        if (!ruleObj || typeof ruleObj !== "object" || Array.isArray(ruleObj)) return null;
        const rawType = String(ruleObj.type || ruleObj.advancePaymentType || ruleObj.calculationType || "PERCENTAGE").trim().toUpperCase();
        const type = rawType === "FIXED" || rawType === "FLAT" ? "FIXED" : "PERCENTAGE";
        const rawVal = ruleObj.value !== undefined ? ruleObj.value : (ruleObj.amount !== undefined ? ruleObj.amount : 0);
        const parsedVal = normalizeNumericValue(rawVal);
        const value = Number.isFinite(parsedVal) && parsedVal >= 0 ? parsedVal : 0;
        return {
            type,
            value
        };
    };

    const bookNow = parseRule(raw.bookNow || raw.book_now || raw.now);
    const schedule = parseRule(raw.schedule || raw.scheduled || raw.bookLater || raw.book_later || raw.later);

    return {
        isEnabled,
        bookNow,
        schedule
    };
};

const getFixedHoursValue = (source, baseConfig = {}) => {
    const directValue = getFirstDefinedValue(source, ["fixedHours", "fixed_hours"]);
    if (directValue !== undefined) {
        return normalizeNumericValue(directValue);
    }

    const fixedMinutes = getFirstDefinedValue(source, ["fixedMinutes", "fixed_minutes"]);
    if (fixedMinutes !== undefined) {
        const parsedMinutes = normalizeNumericValue(fixedMinutes);
        if (parsedMinutes === undefined || Number.isNaN(parsedMinutes)) {
            return parsedMinutes;
        }

        return parsedMinutes / 60;
    }

    return baseConfig.fixedHours;
};

export const getPricingServiceSchema = (serviceCode) => pricingServiceSchemas[serviceCode] || null;

export const isValidPricingNumber = (value) => {
    if (value === null || value === undefined || value === "") return false;
    return !Number.isNaN(Number(value)) && Number(value) >= 0;
};

export const buildPricingConfig = (source = {}, serviceCode = "", baseConfig = {}) => {
    const normalizedServiceCode = String(serviceCode || "").trim().toUpperCase();
    const isAdvanceAllowed = ALLOWED_ADVANCE_PAYMENT_SERVICES.includes(normalizedServiceCode);
    const schema = getPricingServiceSchema(normalizedServiceCode) || { requiredFields: [], fields: allPricingFields };
    const config = {};
    const fields = Array.isArray(schema.fields) && schema.fields.length ? schema.fields : allPricingFields;

    for (const field of fields) {
        if (field === "advancePayment") {
            if (isAdvanceAllowed) {
                const advancePayment = normalizeAdvancePaymentConfig(source, baseConfig);
                if (advancePayment) {
                    config.advancePayment = advancePayment;
                }
            }
            continue;
        }

        if (field === "maxKmLimit") {
            const aliases = pricingFieldAliases[field] || [field];
            const rawValue = getFirstDefinedValue(source, aliases);
            if (rawValue !== undefined && rawValue !== null && rawValue !== "") {
                const parsed = normalizeNumericValue(rawValue);
                config[field] = Number.isFinite(parsed) && parsed > 0 ? parsed : null;
            } else if (baseConfig[field] !== undefined) {
                config[field] = baseConfig[field];
            } else {
                config[field] = null;
            }
            continue;
        }

        const aliases = pricingFieldAliases[field] || [field];
        const rawValue = field === "fixedHours" ? getFixedHoursValue(source, baseConfig) : getFirstDefinedValue(source, aliases);

        if (rawValue !== undefined) {
            config[field] = (field === "packageName" || field === "package_name") ? rawValue : normalizeNumericValue(rawValue);
            continue;
        }

        if (baseConfig[field] !== undefined) {
            config[field] = baseConfig[field];
            continue;
        }

        config[field] = schema.requiredFields.includes(field) ? undefined : (field === "packageName" ? null : 0);
    }

    return config;
};

export const pricingCreateFormatter = (body, userId = null) => {
    const pricingInput = body?.pricingConfig && typeof body.pricingConfig === "object"
        ? { ...body.pricingConfig, ...body }
        : { ...body };

    const scope = normalizePricingScope(body?.scope);

    return {
        scope,
        countryId: body?.countryId,
        stateId: normalizeNullableId(body?.stateId),
        cityId: normalizeNullableId(body?.cityId),
        serviceTypeId: body?.serviceTypeId,
        vehicleCategoryId: body?.vehicleCategoryId,
        parentPricingId: normalizeNullableId(body?.parentPricingId),
        pricingInput,
        isActive: body?.isActive ?? true,
        changeReason: body?.changeReason ?? null,
        createdBy: userId,
        updatedBy: userId
    };
};

export const pricingUpdateFormatter = (body, userId = null) => {
    const data = {};

    if (body?.scope !== undefined) data.scope = normalizePricingScope(body.scope);
    if (body?.countryId !== undefined) data.countryId = body.countryId;
    if (body?.stateId !== undefined) data.stateId = normalizeNullableId(body.stateId);
    if (body?.cityId !== undefined) data.cityId = normalizeNullableId(body.cityId);
    if (body?.serviceTypeId !== undefined) data.serviceTypeId = body.serviceTypeId;
    if (body?.vehicleCategoryId !== undefined) data.vehicleCategoryId = body.vehicleCategoryId;
    if (body?.parentPricingId !== undefined) data.parentPricingId = normalizeNullableId(body.parentPricingId);
    data.pricingInput = body?.pricingConfig && typeof body.pricingConfig === "object"
        ? { ...body.pricingConfig, ...body }
        : { ...body };
    if (body?.isActive !== undefined) data.isActive = body.isActive;
    if (body?.changeReason !== undefined) data.changeReason = body.changeReason;

    data.updatedBy = userId;

    return data;
};

export const pricingStatusFormatter = (body, userId = null) => ({
    isActive: body?.isActive,
    changeReason: body?.changeReason ?? null,
    updatedBy: userId
});

export const pricingListFormatter = (query) => ({
    page: Number(query?.page) > 0 ? Number(query.page) : 1,
    limit: Number(query?.limit) > 0 ? Number(query.limit) : 10,
    search: query?.search?.trim() || "",
    scope: query?.scope ? normalizePricingScope(query.scope) : "",
    countryId: query?.countryId || "",
    stateId: query?.stateId || "",
    cityId: query?.cityId || "",
    serviceTypeId: query?.serviceTypeId || "",
    vehicleCategoryId: query?.vehicleCategoryId || "",
    isActive: query?.isActive
});

export const pricingCatalogFormatter = (query) => ({
    countryId: query?.countryId || "",
    stateId: query?.stateId || ""
});

export const pricingHistoryFormatter = (query) => ({
    page: Number(query?.page) > 0 ? Number(query.page) : 1,
    limit: Number(query?.limit) > 0 ? Number(query.limit) : 10
});

export const pricingTemplateFormatter = (query) => ({
    pricingRuleId: query?.pricingRuleId || "",
    parentPricingId: query?.parentPricingId || "",
    scope: query?.scope ? normalizePricingScope(query.scope) : "",
    countryId: query?.countryId || "",
    stateId: query?.stateId || "",
    cityId: query?.cityId || "",
    serviceTypeId: query?.serviceTypeId || "",
    vehicleCategoryId: query?.vehicleCategoryId || ""
});

export {
    pricingServiceSchemas
};
