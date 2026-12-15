export const pricingScopes = ["GLOBAL", "STATE", "CITY"];
export const pricingFieldAliases = {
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
    maxWeightInKg: ["maxWeightInKg", "max_weight_in_kg", "maxWeight", "max_weight"],
    maxKmLimit: ["maxKmLimit", "max_km_limit", "maxKm", "max_km"]
};

export const pricingServiceSchemas = {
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
            "peakHourCharge"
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
            "extraKmCharge"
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
            "peakHourCharge"
        ]
    }
};

export const allPricingFields = [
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
    "maxKmLimit"
];

export const getPricingServiceSchema = (serviceCode) => pricingServiceSchemas[serviceCode] || null;

export const normalizePricingScope = (scope) => {
    if (scope === undefined || scope === null || scope === "") {
        return "";
    }

    let val = String(scope).trim().toUpperCase();
    if (val === "COUNTRY") {
        val = "GLOBAL";
    }
    return val;
};

export const isValidPricingScope = (scope) => pricingScopes.includes(normalizePricingScope(scope));

export const buildPricingKey = ({ scope, countryId, stateId = null, cityId = null, serviceTypeId, vehicleCategoryId }) => {
    const scopeValue = normalizePricingScope(scope) || "GLOBAL";
    const parts = [
        scopeValue,
        countryId || "NA",
        stateId || "NA",
        cityId || "NA",
        serviceTypeId || "NA",
        vehicleCategoryId || "NA"
    ];

    return `PR:${parts.join(":")}`;
};
