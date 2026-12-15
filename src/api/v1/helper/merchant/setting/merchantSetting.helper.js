import prisma from '../../../config/db.js';
import { returnFormatter } from '../../../formatters/common.formatter.js';
import { writeMerchantAuditLog } from '../audit/merchantAudit.helper.js';
import {
    DEFAULT_COUNTRY_CODE,
    buildPhoneLookupCandidates,
    normalizePhoneWithCountryCode,
} from '../../common/contactValidation.helper.js';

// Static keys catalog and their corresponding DB columns
export const KEY_FIELD_MAP = {
    'service.local_rides': 'localRides',
    'service.rental_rides': 'rentalRides',
    'service.outstation_rides': 'outstationRides',
    'service.airport_rides': 'airportRides',
    'service.parcel_delivery': 'parcelDelivery',
    'pricing.tipping': 'tipping',
    'driver.pause_ride_shop_stop': 'pauseRides',
    'supportEmail': 'supportEmail',
    'supportNumber': 'supportNumber',
    'mailHost': 'mailHost',
    'mailPort': 'mailPort',
    'mailUser': 'mailUser',
    'mailPass': 'mailPass',
    'companyName': 'companyName',
    'companyAddress': 'companyAddress',
    'companyPincode': 'companyPincode',
    'companyIcon': 'companyIcon',
    'minAllowedYear': 'minAllowedYear',
    'googleTabManagerKey': 'googleTabManagerKey',
    'metaPixelCodeKey': 'metaPixelCodeKey',
    'isGSTApplicable': 'isGSTApplicable',
    'isGstApplicable': 'isGSTApplicable',
    'gstPercentage': 'gstPercentage',
    'gstpercentage': 'gstPercentage',
    'trackingDomain': 'trackingDomain',
    'tracking.domain': 'trackingDomain',
    'trackingUrl': 'trackingDomain',
    'minimumWalletBalance': 'minimumWalletBalance',
    'driver.minimum_wallet_balance': 'minimumWalletBalance',
};

// Reverse map for generating API responses
const FIELD_KEY_MAP = {
    ...Object.fromEntries(
        Object.entries(KEY_FIELD_MAP).map(([key, field]) => [field, key])
    ),
    isGSTApplicable: 'isGSTApplicable',
    gstPercentage: 'gstPercentage',
    minimumWalletBalance: 'minimumWalletBalance',
};

// Map service setting keys to SaaS feature keys
const SERVICE_FEATURE_MAP = {
    'service.local_rides': 'LOCAL_RIDE',
    'service.rental_rides': 'RENTAL',
    'service.outstation_rides': 'OUTSTATION',
    'service.airport_rides': 'AIRPORT',
    'service.parcel_delivery': 'PARCEL',
};

// Formatter to map DB record back to API payload format with password masking
const formatSettingsResponse = (dbRecord) => {
    const formatted = {};
    for (const [field, key] of Object.entries(FIELD_KEY_MAP)) {
        if (field === 'mailPass') {
            formatted[key] = dbRecord[field] ? '••••••••' : null;
        } else if (field === 'mailPort' || field === 'minAllowedYear') {
            formatted[key] = dbRecord[field] !== null && dbRecord[field] !== undefined ? Number(dbRecord[field]) : null;
        } else if (field === 'gstPercentage' || field === 'minimumWalletBalance') {
            formatted[key] = dbRecord[field] !== null && dbRecord[field] !== undefined ? Number(dbRecord[field]) : 0;
        } else if (field === 'isGSTApplicable') {
            formatted[key] = Boolean(dbRecord[field]);
        } else {
            formatted[key] = dbRecord[field];
        }
    }
    return formatted;
};

// Ensure settings exist for the merchant, if not create with defaults
const ensureSettingsRecord = async (merchantId, tx = prisma) => {
    let settings = await tx.merchantSetting.findUnique({
        where: { merchantId },
    });

    if (!settings) {
        settings = await tx.merchantSetting.create({
            data: {
                merchantId,
                localRides: true,
                rentalRides: true,
                outstationRides: true,
                airportRides: true,
                parcelDelivery: true,
                tipping: true,
                pauseRides: true,
                isGSTApplicable: false,
                gstPercentage: 0,
                minimumWalletBalance: 0,
            },
        });
    }

    return settings;
};

// Fetch allowed services for the merchant based on SaaS plan
const getAllowedServices = async (merchantId, tx = prisma) => {
    const featureAccesses = await tx.merchantFeatureAccess.findMany({
        where: {
            merchantId,
            enabled: true,
            featureKey: {
                in: ['LOCAL_RIDE', 'RENTAL', 'OUTSTATION', 'AIRPORT', 'PARCEL'],
            },
        },
        select: { featureKey: true },
    });

    const enabledFeatures = featureAccesses.map((f) => f.featureKey);
    if (enabledFeatures.length > 0) {
        return enabledFeatures;
    }

    const merchant = await tx.merchant.findUnique({
        where: { merchantId },
        include: { currentPlan: true },
    });

    if (merchant?.currentPlan?.services && Array.isArray(merchant.currentPlan.services)) {
        return merchant.currentPlan.services;
    }

    return [];
};

export const getMerchantSettingsHelper = async (merchantId) => {
    if (!merchantId) {
        return returnFormatter(false, 'Invalid merchant token.', null);
    }

    try {
        const [merchant, settings, allowedServices] = await Promise.all([
            prisma.merchant.findUnique({
                where: { merchantId },
                select: {
                    name: true,
                    legalName: true,
                    contactName: true,
                    email: true,
                    phoneNo: true,
                    address: true,
                    gstNo: true,
                    panNo: true,
                },
            }),
            ensureSettingsRecord(merchantId),
            getAllowedServices(merchantId),
        ]);

        if (!merchant) {
            return returnFormatter(false, 'Merchant not found.', null);
        }

        // Format settings object and omit service keys that are not allowed in SaaS plan
        const formattedSettings = formatSettingsResponse(settings);
        const filteredSettings = {};

        // Non-service settings are always included
        const alwaysInclude = [
            'pricing.tipping',
            'driver.pause_ride_shop_stop',
            'supportEmail',
            'supportNumber',
            'mailHost',
            'mailPort',
            'mailUser',
            'mailPass',
            'companyName',
            'companyAddress',
            'companyPincode',
            'companyIcon',
            'minAllowedYear',
            'googleTabManagerKey',
            'metaPixelCodeKey',
            'isGSTApplicable',
            'gstPercentage',
            'trackingDomain',
            'minimumWalletBalance',
        ];

        for (const [key, value] of Object.entries(formattedSettings)) {
            if (alwaysInclude.includes(key)) {
                filteredSettings[key] = value;
                continue;
            }

            // For service keys (e.g. 'service.local_rides'), only include if feature key (e.g. 'LOCAL_RIDE') is allowed
            const mappedFeature = SERVICE_FEATURE_MAP[key];
            if (mappedFeature && allowedServices.includes(mappedFeature)) {
                filteredSettings[key] = value;
            }
        }

        return returnFormatter(true, 'Merchant platform settings fetched successfully.', {
            profile: merchant,
            settings: filteredSettings,
            allowedServices,
        });
    } catch (error) {
        console.error('getMerchantSettingsHelper error:', error);
        return returnFormatter(false, 'Failed to fetch settings.', error.message);
    }
};

export const updateMerchantSettingsHelper = async (merchantId, payload = {}, adminUser = null) => {
    if (!merchantId) {
        return returnFormatter(false, 'Invalid merchant token.', null);
    }

    const { profile: profilePayload, settings: settingsPayload } = payload;

    try {
        const allowedServices = await getAllowedServices(merchantId);

        let profileUpdateData = null;
        let settingsUpdateData = null;

        // 1. Process profile updates
        if (profilePayload && typeof profilePayload === 'object') {
            profileUpdateData = {};
            const allowedProfileFields = ['name', 'legalName', 'contactName', 'email', 'phoneNo', 'address', 'gstNo', 'panNo'];

            for (const field of allowedProfileFields) {
                if (profilePayload[field] !== undefined) {
                    if (field === 'gstNo' || field === 'panNo') {
                        profileUpdateData[field] = profilePayload[field] ? String(profilePayload[field]).trim().toUpperCase() : null;
                    } else {
                        profileUpdateData[field] = profilePayload[field];
                    }
                }
            }

            // Unique checks for email and phoneNo
            if (profileUpdateData.email) {
                const conflict = await prisma.merchant.findFirst({
                    where: {
                        email: profileUpdateData.email,
                        NOT: { merchantId },
                    },
                });
                if (conflict) {
                    return returnFormatter(false, 'Email is already in use by another merchant.', null);
                }
            }

            if (profileUpdateData.phoneNo) {
                const phoneValidation = normalizePhoneWithCountryCode(
                    profileUpdateData.phoneNo,
                    profilePayload?.countryCode || profilePayload?.dialCode || DEFAULT_COUNTRY_CODE,
                    DEFAULT_COUNTRY_CODE
                );
                if (!phoneValidation.ok) {
                    return returnFormatter(false, phoneValidation.message, null);
                }
                profileUpdateData.phoneNo = phoneValidation.phoneNo;

                const conflict = await prisma.merchant.findFirst({
                    where: {
                        phoneNo: { in: buildPhoneLookupCandidates(profileUpdateData.phoneNo) },
                        NOT: { merchantId },
                    },
                });
                if (conflict) {
                    return returnFormatter(false, 'Phone number is already in use by another merchant.', null);
                }
            }
        }

        // 2. Process settings updates
        if (settingsPayload && typeof settingsPayload === 'object') {
            settingsUpdateData = {};
            const invalidKeys = [];
            const planViolationKeys = [];

            for (const [key, value] of Object.entries(settingsPayload)) {
                const fieldName = KEY_FIELD_MAP[key];

                if (!fieldName) {
                    invalidKeys.push(key);
                    continue;
                }

                // Check plan restrictions for service keys
                const mappedFeature = SERVICE_FEATURE_MAP[key];
                if (mappedFeature && value === true && !allowedServices.includes(mappedFeature)) {
                    planViolationKeys.push(key);
                    continue;
                }

                // SMTP Password Selective Update
                if (fieldName === 'mailPass') {
                    if (value === '••••••••' || value === undefined) {
                        // Skip updating password if it is the masked string
                        continue;
                    }
                    settingsUpdateData[fieldName] = value;
                } else if (fieldName === 'mailPort') {
                    settingsUpdateData[fieldName] = value !== null ? Number(value) : null;
                } else if (fieldName === 'gstPercentage') {
                    if (value === null || value === undefined || value === '') {
                        settingsUpdateData[fieldName] = 0;
                    } else {
                        const parsedGst = Number(value);
                        if (!Number.isFinite(parsedGst) || parsedGst < 0 || parsedGst > 100) {
                            return returnFormatter(false, 'gstPercentage must be a valid number between 0 and 100.', null);
                        }
                        settingsUpdateData[fieldName] = parsedGst;
                    }
                } else if (fieldName === 'minimumWalletBalance') {
                    if (value === null || value === undefined || value === '') {
                        settingsUpdateData[fieldName] = 0;
                    } else {
                        const parsedMin = Number(value);
                        if (!Number.isFinite(parsedMin)) {
                            return returnFormatter(false, 'minimumWalletBalance must be a valid number.', null);
                        }
                        settingsUpdateData[fieldName] = parsedMin;
                    }
                } else if (fieldName === 'isGSTApplicable') {
                    settingsUpdateData[fieldName] = Boolean(value);
                } else {
                    settingsUpdateData[fieldName] = value;
                }
            }

            if (invalidKeys.length > 0) {
                return returnFormatter(
                    false,
                    `Invalid setting keys: ${invalidKeys.join(', ')}`,
                    null
                );
            }

            if (planViolationKeys.length > 0) {
                return returnFormatter(
                    false,
                    `These services are not allowed in your subscription plan: ${planViolationKeys.join(', ')}`,
                    null
                );
            }
        }

        if (!profileUpdateData && !settingsUpdateData) {
            return returnFormatter(false, 'No valid changes provided.', null);
        }

        // 3. Execute updates in a transaction
        const result = await prisma.$transaction(async (tx) => {
            let updatedMerchant = null;
            let updatedSettings = null;
            let oldSettingsFormatted = null;
            let newSettingsFormatted = null;

            if (profileUpdateData && Object.keys(profileUpdateData).length > 0) {
                updatedMerchant = await tx.merchant.update({
                    where: { merchantId },
                    data: profileUpdateData,
                    select: {
                        name: true,
                        legalName: true,
                        contactName: true,
                        email: true,
                        phoneNo: true,
                        address: true,
                        gstNo: true,
                        panNo: true,
                    },
                });
            } else {
                updatedMerchant = await tx.merchant.findUnique({
                    where: { merchantId },
                    select: {
                        name: true,
                        legalName: true,
                        contactName: true,
                        email: true,
                        phoneNo: true,
                        address: true,
                        gstNo: true,
                        panNo: true,
                    },
                });
            }

            if (settingsUpdateData && Object.keys(settingsUpdateData).length > 0) {
                const oldSettings = await ensureSettingsRecord(merchantId, tx);
                oldSettingsFormatted = formatSettingsResponse(oldSettings);

                const updated = await tx.merchantSetting.update({
                    where: { merchantId },
                    data: settingsUpdateData,
                });
                updatedSettings = updated;
                newSettingsFormatted = formatSettingsResponse(updated);

                // Write audit log
                const performedBy = typeof adminUser === 'string' ? adminUser : adminUser?.uid || null;
                await writeMerchantAuditLog(tx, {
                    merchantId,
                    action: 'UPDATE_MERCHANT_SETTINGS',
                    entityId: updated.id,
                    oldValue: {
                        profile: profileUpdateData ? 'Profile updated' : undefined,
                        settings: oldSettingsFormatted,
                    },
                    newValue: {
                        profile: profileUpdateData ? profileUpdateData : undefined,
                        settings: newSettingsFormatted,
                    },
                    performedBy,
                });
            } else {
                updatedSettings = await ensureSettingsRecord(merchantId, tx);
                newSettingsFormatted = formatSettingsResponse(updatedSettings);

                if (profileUpdateData && Object.keys(profileUpdateData).length > 0) {
                    const performedBy = typeof adminUser === 'string' ? adminUser : adminUser?.uid || null;
                    await writeMerchantAuditLog(tx, {
                        merchantId,
                        action: 'UPDATE_MERCHANT_SETTINGS',
                        entityId: merchantId,
                        oldValue: { profile: 'Previous profile data' },
                        newValue: { profile: profileUpdateData },
                        performedBy,
                    });
                }
            }

            // Apply SaaS Plan filter to service toggles in the response
            const filteredSettings = {};
            const alwaysInclude = [
                'pricing.tipping',
                'driver.pause_ride_shop_stop',
                'supportEmail',
                'supportNumber',
                'mailHost',
                'mailPort',
                'mailUser',
                'mailPass',
                'companyName',
                'companyAddress',
                'companyPincode',
                'companyIcon',
                'minAllowedYear',
                'googleTabManagerKey',
                'metaPixelCodeKey',
                'isGSTApplicable',
                'gstPercentage',
                'trackingDomain',
                'minimumWalletBalance',
            ];

            for (const [key, value] of Object.entries(newSettingsFormatted)) {
                if (alwaysInclude.includes(key)) {
                    filteredSettings[key] = value;
                    continue;
                }

                const mappedFeature = SERVICE_FEATURE_MAP[key];
                if (mappedFeature && allowedServices.includes(mappedFeature)) {
                    filteredSettings[key] = value;
                }
            }

            return {
                profile: updatedMerchant,
                settings: filteredSettings,
            };
        });

        return returnFormatter(true, 'Merchant platform settings updated successfully.', result);
    } catch (error) {
        console.error('updateMerchantSettingsHelper error:', error);
        return returnFormatter(false, 'Failed to update settings.', error.message);
    }
};
