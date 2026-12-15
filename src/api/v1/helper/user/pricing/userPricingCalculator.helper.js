import { toRound2 } from '../../../utils/currency.js';

const decimalTwo = (value) => toRound2(value);

const toNumber = (value) => {
    if (value === null || value === undefined || value === '') return 0;
    if (typeof value === 'number') return value;
    if (typeof value?.toNumber === 'function') return value.toNumber();
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : 0;
};

const getConfigNumber = (pricingConfig = {}, key) => toNumber(pricingConfig?.[key]);

const calculateCommonRidePricing = ({
    pricingConfig = {},
    distanceKm = 0,
    durationMin = 0,
    waitingMin = 0,
    tripNights = 0,
    isAdverseWeather = false,
    serviceCode = '',
}) => {
    const baseFare = getConfigNumber(pricingConfig, 'baseFare');
    const distanceCharge = decimalTwo(Number(distanceKm || 0) * getConfigNumber(pricingConfig, 'perKmCharge'));
    const timeCharge = decimalTwo(Number(durationMin || 0) * getConfigNumber(pricingConfig, 'perMinCharge'));
    const waitingCharge = decimalTwo(Number(waitingMin || 0) * getConfigNumber(pricingConfig, 'waitingChargePerMin'));
    const nightChargeRate = getConfigNumber(pricingConfig, 'nightCharge');
    const nightCharge = decimalTwo(nightChargeRate * Math.max(Number(tripNights || 0), 0));
    
    // Rule: AIRPORT service does not apply peakHourCharge
    const isAirport = String(serviceCode).toUpperCase() === 'AIRPORT';
    const peakHourCharge = isAirport ? 0 : getConfigNumber(pricingConfig, 'peakHourCharge');

    const airportSurcharge = getConfigNumber(pricingConfig, 'airportSurcharge');
    const parkingCharge = getConfigNumber(pricingConfig, 'parkingCharge');
    const weatherChargeRate = getConfigNumber(pricingConfig, 'weatherCharge');
    const weatherCharge = isAdverseWeather ? decimalTwo(weatherChargeRate) : 0;
    const meetAndGreetFee = 0; // Completely removed per rule
    const minimumFare = getConfigNumber(pricingConfig, 'minimumFare');

    const rawSubtotal = decimalTwo(
        baseFare +
        distanceCharge +
        timeCharge +
        waitingCharge +
        nightCharge +
        peakHourCharge +
        airportSurcharge +
        parkingCharge +
        weatherCharge,
    );

    const minimumFareAdjustment = rawSubtotal < minimumFare
        ? decimalTwo(minimumFare - rawSubtotal)
        : 0;

    const subtotal = decimalTwo(rawSubtotal + minimumFareAdjustment);

    return {
        baseFare: decimalTwo(baseFare),
        distanceCharge,
        timeCharge,
        waitingCharge,
        nightCharge,
        peakHourCharge: decimalTwo(peakHourCharge),
        airportSurcharge: decimalTwo(airportSurcharge),
        parkingCharge: decimalTwo(parkingCharge),
        weatherCharge,
        meetAndGreetFee: 0,
        minimumFare: decimalTwo(minimumFare),
        minimumFareAdjustment,
        subtotal,
    };
};

const calculateOutstationPricing = ({
    pricingConfig = {},
    distanceKm = 0,
    durationMin = 0,
    tripNights = 0,
    waitingMin = 0,
    haltDurationMin = 0,
    isAdverseWeather = false,
}) => {
    const baseFare = getConfigNumber(pricingConfig, 'baseFare');
    const distanceCharge = decimalTwo(Number(distanceKm || 0) * getConfigNumber(pricingConfig, 'perKmCharge'));
    const freeTime = getConfigNumber(pricingConfig, 'freeTime');
    const billableDuration = Math.max(Number(durationMin || 0) - freeTime, 0);
    const timeCharge = decimalTwo(billableDuration * getConfigNumber(pricingConfig, 'perMinCharge'));
    const waitingCharge = decimalTwo(Number(waitingMin || 0) * getConfigNumber(pricingConfig, 'waitingChargePerMin'));
    const driverAllowance = decimalTwo(getConfigNumber(pricingConfig, 'driverAllowancePerDay'));

    // Per-minute Halt Charge rule: haltChargeRate * haltDurationMin
    const haltChargeRate = getConfigNumber(pricingConfig, 'haltCharge');
    const haltCharge = decimalTwo(haltChargeRate * Number(haltDurationMin || 0));

    // Per-night Night Charge rule: nightChargeRate * tripNights (defaults to 0 for day trips)
    const nightChargeRate = getConfigNumber(pricingConfig, 'nightCharge');
    const nightCharge = decimalTwo(nightChargeRate * Math.max(Number(tripNights || 0), 0));

    const peakHourCharge = getConfigNumber(pricingConfig, 'peakHourCharge');

    const weatherChargeRate = getConfigNumber(pricingConfig, 'weatherCharge');
    const weatherCharge = isAdverseWeather ? decimalTwo(weatherChargeRate) : 0;

    const subtotal = decimalTwo(
        baseFare +
        distanceCharge +
        timeCharge +
        waitingCharge +
        driverAllowance +
        haltCharge +
        nightCharge +
        peakHourCharge +
        weatherCharge,
    );

    return {
        baseFare: decimalTwo(baseFare),
        distanceCharge,
        timeCharge,
        waitingCharge,
        driverAllowance,
        haltCharge,
        nightCharge,
        peakHourCharge: decimalTwo(peakHourCharge),
        weatherCharge,
        freeTime: decimalTwo(freeTime),
        subtotal,
    };
};

const calculateRentalPricing = ({
    pricingConfig = {},
    distanceKm = 0,
    durationMin = 0,
    waitingMin = 0,
    tripNights = 0,
    isAdverseWeather = false,
}) => {
    const packageName = pricingConfig.packageName || null;
    const packageFare = getConfigNumber(pricingConfig, 'packageFare');
    const fixedKm = getConfigNumber(pricingConfig, 'fixedKm');
    const fixedHours = getConfigNumber(pricingConfig, 'fixedHours');
    const rateAfterFixedKm = getConfigNumber(pricingConfig, 'rateAfterFixedKm');
    const rateAfterFixedTime = getConfigNumber(pricingConfig, 'rateAfterFixedTime');
    
    // Per-night Night Charge rule
    const nightChargeRate = getConfigNumber(pricingConfig, 'nightCharge');
    const nightCharge = decimalTwo(nightChargeRate * Math.max(Number(tripNights || 0), 0));
    
    const weatherChargeRate = getConfigNumber(pricingConfig, 'weatherCharge');
    const weatherCharge = isAdverseWeather ? decimalTwo(weatherChargeRate) : 0;
    
    // Rule: RENTAL service does not apply peakHourCharge
    const peakHourCharge = 0;
    const waitingCharge = decimalTwo(Number(waitingMin || 0) * getConfigNumber(pricingConfig, 'waitingChargePerMin'));

    const extraKm = Math.max(Number(distanceKm || 0) - fixedKm, 0);
    const extraHours = Math.max((Number(durationMin || 0) / 60) - fixedHours, 0);

    const distanceCharge = decimalTwo(extraKm * rateAfterFixedKm);
    const timeCharge = decimalTwo(extraHours * rateAfterFixedTime);
    const subtotal = decimalTwo(
        packageFare +
        distanceCharge +
        timeCharge +
        waitingCharge +
        nightCharge +
        weatherCharge,
    );

    return {
        packageName,
        packageFare: decimalTwo(packageFare),
        fixedKm: decimalTwo(fixedKm),
        fixedHours: decimalTwo(fixedHours),
        distanceCharge,
        timeCharge,
        waitingCharge,
        nightCharge,
        weatherCharge,
        peakHourCharge: 0,
        extraKm: decimalTwo(extraKm),
        extraHours: decimalTwo(extraHours),
        subtotal,
    };
};

export function calculatePricingBreakdownFromRule({
    pricingRule,
    distanceKm = 0,
    durationMin = 0,
    waitingMin = 0,
    tripDays = 1,
    tripNights = 0,
    haltDurationMin = 0,
    isAdverseWeather = false,
    tripMode = 'ONE_WAY',
}) {
    const pricingConfig = pricingRule?.pricingConfig || {};
    const serviceCode = String(pricingRule?.serviceType?.code || '').toUpperCase();

    if (serviceCode === 'RENTAL') {
        return {
            serviceCode,
            subtotal: 0,
            ...calculateRentalPricing({
                pricingConfig,
                distanceKm,
                durationMin,
                waitingMin,
                tripNights,
                isAdverseWeather,
            }),
        };
    }

    if (serviceCode === 'OUTSTATION') {
        return {
            serviceCode,
            subtotal: 0,
            ...calculateOutstationPricing({
                pricingConfig,
                distanceKm,
                durationMin,
                tripNights,
                waitingMin,
                haltDurationMin,
                isAdverseWeather,
            }),
        };
    }

    return {
        serviceCode,
        subtotal: 0,
        ...calculateCommonRidePricing({
            pricingConfig,
            distanceKm,
            durationMin,
            waitingMin,
            tripNights,
            isAdverseWeather,
            serviceCode,
        }),
    };
}

/**
 * Calculates required advance payment amount based on Merchant DB Pricing Config and finalFare.
 * STRICT RULE: Only uses `finalFare` (never extra keys).
 */
export const calculateRequiredAdvancePayment = ({
    advancePaymentRule,
    finalFare = 0,
    isScheduled = false,
}) => {
    const finalFareNum = decimalTwo(finalFare || 0);

    if (!advancePaymentRule || !advancePaymentRule.isEnabled) {
        return {
            isAdvanceRequired: false,
            requiredAdvanceAmount: 0,
            remainingAmount: finalFareNum,
            ruleApplied: null,
        };
    }

    const ruleToApply = isScheduled
        ? (advancePaymentRule.schedule || advancePaymentRule.bookNow)
        : (advancePaymentRule.bookNow || advancePaymentRule.schedule);

    if (!ruleToApply) {
        return {
            isAdvanceRequired: false,
            requiredAdvanceAmount: 0,
            remainingAmount: finalFareNum,
            ruleApplied: null,
        };
    }

    const rawType = String(ruleToApply.type || '').toUpperCase();
    const isPercentage = rawType === 'PERCENTAGE' || rawType === 'PERCENT';

    let requiredAdvanceAmount = 0;
    if (isPercentage) {
        requiredAdvanceAmount = decimalTwo((finalFareNum * Number(ruleToApply.value || 0)) / 100);
    } else {
        requiredAdvanceAmount = decimalTwo(ruleToApply.value);
    }

    requiredAdvanceAmount = Math.min(requiredAdvanceAmount, finalFareNum);
    const remainingAmount = decimalTwo(finalFareNum - requiredAdvanceAmount);

    return {
        isAdvanceRequired: requiredAdvanceAmount > 0,
        requiredAdvanceAmount,
        remainingAmount,
        ruleApplied: {
            mode: isScheduled ? 'SCHEDULE' : 'BOOK_NOW',
            type: isPercentage ? 'PERCENTAGE' : 'FIXED',
            value: ruleToApply.value,
        },
    };
};

