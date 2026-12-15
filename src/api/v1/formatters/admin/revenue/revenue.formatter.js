import { revenueDefaults } from '../../../constants/revenue.constant.js';

const toBoolean = (value, fallback = false) => {
    if (typeof value === 'boolean') return value;
    if (value === 'true') return true;
    if (value === 'false') return false;
    return fallback;
};

const toNumberOrDefault = (value, fallback = 0) => {
    if (value === undefined || value === null || value === '') return fallback;
    if (typeof value?.toNumber === 'function') {
        const converted = value.toNumber();
        return Number.isFinite(converted) ? converted : fallback;
    }
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
};

const toTrimmedStringOrDefault = (value, fallback = '') => {
    if (value === undefined || value === null) return fallback;
    return String(value).trim();
};

export function commissionRevenueFormatter(reqData = {}, existing = null) {
    const body = reqData.body || reqData || {};

    return {
        commissionRate:
            body.commissionRate !== undefined
                ? toNumberOrDefault(body.commissionRate, revenueDefaults.commissionRate)
                : toNumberOrDefault(existing?.commissionRate, revenueDefaults.commissionRate),
        gstOnCommission:
            body.gstOnCommission !== undefined
                ? toNumberOrDefault(body.gstOnCommission, revenueDefaults.commissionGstRate)
                : toNumberOrDefault(existing?.gstOnCommission, revenueDefaults.commissionGstRate),
        isActive:
            body.isActive !== undefined
                ? toBoolean(body.isActive, revenueDefaults.isActive)
                : toBoolean(existing?.isActive, revenueDefaults.isActive),
    };
}

export function platformFeeGstRevenueFormatter(reqData = {}, existing = null) {
    const body = reqData.body || reqData || {};

    return {
        platformFee:
            body.platformFee !== undefined
                ? toNumberOrDefault(body.platformFee, revenueDefaults.platformFee)
                : toNumberOrDefault(existing?.platformFee, revenueDefaults.platformFee),
        gstOnPlatformFee:
            body.gstOnPlatformFee !== undefined
                ? toNumberOrDefault(body.gstOnPlatformFee, revenueDefaults.platformGstRate)
                : toNumberOrDefault(existing?.gstOnPlatformFee, revenueDefaults.platformGstRate),
        gstRegistrationNo:
            body.gstRegistrationNo !== undefined
                ? toTrimmedStringOrDefault(body.gstRegistrationNo, revenueDefaults.gstRegistrationNo)
                : toTrimmedStringOrDefault(existing?.gstRegistrationNo, revenueDefaults.gstRegistrationNo),
        taxInvoicePrefix:
            body.taxInvoicePrefix !== undefined
                ? toTrimmedStringOrDefault(body.taxInvoicePrefix, revenueDefaults.taxInvoicePrefix)
                : toTrimmedStringOrDefault(existing?.taxInvoicePrefix, revenueDefaults.taxInvoicePrefix),
        applyPlatformFeeOnAllRides:
            body.applyPlatformFeeOnAllRides !== undefined
                ? toBoolean(body.applyPlatformFeeOnAllRides, revenueDefaults.applyPlatformFeeOnAllRides)
                : toBoolean(existing?.applyPlatformFeeOnAllRides, revenueDefaults.applyPlatformFeeOnAllRides),
        includeGstInFareEstimate:
            body.includeGstInFareEstimate !== undefined
                ? toBoolean(body.includeGstInFareEstimate, revenueDefaults.includeGstInFareEstimate)
                : toBoolean(existing?.includeGstInFareEstimate, revenueDefaults.includeGstInFareEstimate),
        isActive:
            body.isActive !== undefined
                ? toBoolean(body.isActive, revenueDefaults.isActive)
                : toBoolean(existing?.isActive, revenueDefaults.isActive),
    };
}

export function normalizeRevenuePlatformFeeGstRecord(record = null) {
    if (!record) {
        return {
            platformFee: revenueDefaults.platformFee,
            gstOnPlatformFee: revenueDefaults.platformGstRate,
            gstRegistrationNo: revenueDefaults.gstRegistrationNo,
            taxInvoicePrefix: revenueDefaults.taxInvoicePrefix,
            applyPlatformFeeOnAllRides: revenueDefaults.applyPlatformFeeOnAllRides,
            includeGstInFareEstimate: revenueDefaults.includeGstInFareEstimate,
            isActive: revenueDefaults.isActive,
            updatedAt: null,
        };
    }

    const value = record.value && typeof record.value === 'object' ? record.value : {};

    return {
        platformFee: toNumberOrDefault(value.platformFee, revenueDefaults.platformFee),
        gstOnPlatformFee: toNumberOrDefault(value.gstOnPlatformFee, revenueDefaults.platformGstRate),
        gstRegistrationNo: toTrimmedStringOrDefault(value.gstRegistrationNo, revenueDefaults.gstRegistrationNo),
        taxInvoicePrefix: toTrimmedStringOrDefault(value.taxInvoicePrefix, revenueDefaults.taxInvoicePrefix),
        applyPlatformFeeOnAllRides: toBoolean(
            value.applyPlatformFeeOnAllRides,
            revenueDefaults.applyPlatformFeeOnAllRides,
        ),
        includeGstInFareEstimate: toBoolean(
            value.includeGstInFareEstimate,
            revenueDefaults.includeGstInFareEstimate,
        ),
        isActive: toBoolean(record.isActive, revenueDefaults.isActive),
        updatedAt: record.updatedAt || null,
    };
}
