export const revenueSettingGroup = 'PRICING';

export const REVENUE_SETTING_GROUP = revenueSettingGroup;

export const revenueSettingKeys = Object.freeze({
    COMMISSION_GST: 'revenue.commission_gst',
    PLATFORM_FEE_GST: 'revenue.platform_fee_gst',
});

export const REVENUE_SETTING_KEYS = revenueSettingKeys;

export const revenueDefaults = Object.freeze({
    commissionRate: 0,
    commissionGstRate: 0,
    platformFee: 0,
    platformGstRate: 0,
    gstRegistrationNo: '000-000-0000',
    taxInvoicePrefix: '000',
    applyPlatformFeeOnAllRides: true,
    includeGstInFareEstimate: true,
    isActive: true,
});

export const REVENUE_DEFAULTS = revenueDefaults;
