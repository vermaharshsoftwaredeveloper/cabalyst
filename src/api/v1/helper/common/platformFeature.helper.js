import prisma from '../../config/db.js';
import { returnFormatter } from '../../formatters/common.formatter.js';
import {
    platformSettingFeatureCatalog,
    normalizePlatformSettingKey,
} from '../../constants/platformSetting.constant.js';

const catalogMap = new Map(platformSettingFeatureCatalog.map((item) => [item.key, item]));

const readEnabledValue = (setting) => {
    if (!setting) return null;

    if (typeof setting.value === 'boolean') {
        return setting.value;
    }

    if (setting.value && typeof setting.value === 'object' && 'enabled' in setting.value) {
        return Boolean(setting.value.enabled);
    }

    if (typeof setting.isActive === 'boolean') {
        return setting.isActive;
    }

    return null;
};

export const getPlatformFeatureCatalogItem = (key) => {
    const normalizedKey = normalizePlatformSettingKey(key);
    return catalogMap.get(normalizedKey) || null;
};

export const isPlatformFeatureEnabled = async (key, fallbackEnabled = false, merchantId = null) => {
    const normalizedKey = normalizePlatformSettingKey(key);
    const catalogItem = getPlatformFeatureCatalogItem(normalizedKey);

    if (!normalizedKey) {
        return false;
    }

    if (merchantId) {
        // 1. SaaS Plan check for services
        const SERVICE_FEATURE_MAP = {
            'service.local_rides': 'LOCAL_RIDE',
            'service.rental_rides': 'RENTAL',
            'service.outstation_rides': 'OUTSTATION',
            'service.airport_rides': 'AIRPORT',
            'service.parcel_delivery': 'PARCEL',
        };

        const mappedFeature = SERVICE_FEATURE_MAP[normalizedKey];
        if (mappedFeature) {
            const hasAccess = await prisma.merchantFeatureAccess.findUnique({
                where: {
                    merchantId_featureKey: {
                        merchantId,
                        featureKey: mappedFeature,
                    },
                },
                select: { enabled: true },
            });

            if (!hasAccess || !hasAccess.enabled) {
                return false; // Not allowed in their subscription plan
            }
        }

        // 2. Merchant settings override check
        const KEY_FIELD_MAP = {
            'service.local_rides': 'localRides',
            'service.rental_rides': 'rentalRides',
            'service.outstation_rides': 'outstationRides',
            'service.airport_rides': 'airportRides',
            'service.parcel_delivery': 'parcelDelivery',
            'pricing.tipping': 'tipping',
            'driver.pause_ride_shop_stop': 'pauseRides',
        };

        const fieldName = KEY_FIELD_MAP[normalizedKey];
        if (fieldName) {
            const settings = await prisma.merchantSetting.findUnique({
                where: { merchantId },
                select: { [fieldName]: true },
            });

            // If settings record exists and the specific setting is disabled, return false
            if (settings && settings[fieldName] === false) {
                return false;
            }
        }
    }

    // 3. Fallback to global Admin Setting checks
    const setting = await prisma.adminPlatformSetting.findUnique({
        where: { key: normalizedKey },
        select: {
            key: true,
            value: true,
            isActive: true,
        },
    });

    const persistedEnabled = readEnabledValue(setting);

    if (persistedEnabled !== null) {
        return persistedEnabled;
    }

    if (catalogItem) {
        return Boolean(catalogItem.defaultEnabled);
    }

    return Boolean(fallbackEnabled);
};

export const assertPlatformFeatureEnabled = async (key, disabledMessage, fallbackEnabled = false) => {
    const enabled = await isPlatformFeatureEnabled(key, fallbackEnabled);

    if (enabled) {
        return returnFormatter(true, '', { enabled: true });
    }

    return returnFormatter(false, disabledMessage, null);
};

export const resolvePaymentMethodFeatureKey = (paymentMethod) => {
    const normalized = String(paymentMethod || '').trim().toUpperCase();

    const map = {
        CASH: 'payment.cash_payments',
        ONLINE: 'payment.online_payments',
        CASHFREE: 'payment.cashfree_payments',
        CARD: 'payment.card_payments',
        UPI: 'payment.upi_payments',
        WALLET: 'payment.wallet_payments',
    };

    return map[normalized] || null;
};

export const assertPaymentMethodEnabled = async (paymentMethod, disabledMessage) => {
    const featureKey = resolvePaymentMethodFeatureKey(paymentMethod);

    if (!featureKey) {
        return returnFormatter(true, '', { enabled: true });
    }

    const enabled = await isPlatformFeatureEnabled(featureKey, true);

    if (enabled) {
        return returnFormatter(true, '', { enabled: true });
    }

    return returnFormatter(false, disabledMessage, null);
};
