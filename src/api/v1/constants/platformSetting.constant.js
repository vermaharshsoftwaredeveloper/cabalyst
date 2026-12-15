export const platformSettingGroups = Object.freeze([
    'BOOKING',
    'SAFETY',
    'PRICING',
    'DRIVER',
    'SERVICE',
    'PAYMENT',
    'NOTIFICATION',
    'GENERAL',
]);

export const PLATFORM_SETTING_GROUPS = platformSettingGroups;

export const platformSettingFeatureCatalog = Object.freeze([
    {
        key: 'booking.bid_for_taxi',
        group: 'BOOKING',
        label: 'Bid for Taxi',
        description: 'Allow riders to place bids for taxi rides.',
        defaultEnabled: true,
    },
    {
        key: 'booking.book_for_later',
        group: 'BOOKING',
        label: 'Book for Later',
        description: 'Allow scheduled bookings for later trips.',
        defaultEnabled: true,
    },
    {
        key: 'booking.rental_packages',
        group: 'BOOKING',
        label: 'Rental Packages',
        description: 'Allow rental ride booking packages.',
        defaultEnabled: true,
    },
    {
        key: 'booking.book_for_someone_else',
        group: 'BOOKING',
        label: 'Book for Someone Else',
        description: 'Allow users to book rides for another passenger.',
        defaultEnabled: true,
    },
    {
        key: 'booking.airport_rides',
        group: 'BOOKING',
        label: 'Airport Rides',
        description: 'Allow airport pickup and drop bookings.',
        defaultEnabled: false,
    },
    {
        key: 'booking.parcel_delivery',
        group: 'BOOKING',
        label: 'Parcel Delivery',
        description: 'Allow parcel delivery bookings.',
        defaultEnabled: false,
    },
    {
        key: 'booking.multiple_stops',
        group: 'BOOKING',
        label: 'Multiple Stops',
        description: 'Allow riders to add multiple stops in a single trip.',
        defaultEnabled: true,
    },
    {
        key: 'service.local_rides',
        group: 'SERVICE',
        label: 'Local Rides',
        description: 'Enable the core local ride booking flow.',
        defaultEnabled: true,
    },
    {
        key: 'service.airport_rides',
        group: 'SERVICE',
        label: 'Airport Rides',
        description: 'Enable airport ride booking flow.',
        defaultEnabled: true,
    },
    {
        key: 'service.rental_rides',
        group: 'SERVICE',
        label: 'Rental Rides',
        description: 'Enable rental ride booking flow.',
        defaultEnabled: true,
    },
    {
        key: 'service.outstation_rides',
        group: 'SERVICE',
        label: 'Outstation Rides',
        description: 'Enable outstation ride booking flow.',
        defaultEnabled: true,
    },
    {
        key: 'service.parcel_delivery',
        group: 'SERVICE',
        label: 'Parcel Delivery',
        description: 'Enable parcel booking flow.',
        defaultEnabled: true,
    },
    {
        key: 'safety.otp_verification_new_user',
        group: 'SAFETY',
        label: 'OTP Verification (New User)',
        description: 'Require OTP verification for new user signup and login.',
        defaultEnabled: true,
    },
    {
        key: 'safety.otp_to_start_ride',
        group: 'SAFETY',
        label: 'OTP to Start Ride',
        description: 'Require OTP before a ride can start.',
        defaultEnabled: true,
    },
    {
        key: 'safety.voip_call_masking',
        group: 'SAFETY',
        label: 'VOIP Call Masking',
        description: 'Mask phone numbers during in-app calls.',
        defaultEnabled: true,
    },
    {
        key: 'safety.geo_verification_driver_arrived',
        group: 'SAFETY',
        label: 'Geo Verification (Driver Arrived)',
        description: 'Verify driver arrival through location checks.',
        defaultEnabled: true,
    },
    {
        key: 'safety.cookie_consent_gdpr',
        group: 'SAFETY',
        label: 'Cookie Consent (GDPR)',
        description: 'Show cookie consent and GDPR controls.',
        defaultEnabled: true,
    },
    {
        key: 'safety.live_ride_tracking',
        group: 'SAFETY',
        label: 'Live Ride Tracking',
        description: 'Allow live ride tracking for riders and admins.',
        defaultEnabled: true,
    },
    {
        key: 'safety.emergency_contacts',
        group: 'SAFETY',
        label: 'Emergency Contacts',
        description: 'Allow users to manage emergency contacts.',
        defaultEnabled: true,
    },
    {
        key: 'pricing.surge_pricing',
        group: 'PRICING',
        label: 'Surge Pricing',
        description: 'Enable surge pricing during high demand.',
        defaultEnabled: true,
    },
    {
        key: 'pricing.ai_dynamic_pricing',
        group: 'PRICING',
        label: 'AI Dynamic Pricing',
        description: 'Enable AI-driven dynamic price adjustments.',
        defaultEnabled: true,
    },
    {
        key: 'pricing.referral_program',
        group: 'PRICING',
        label: 'Referral Program',
        description: 'Enable referral incentives for users and drivers.',
        defaultEnabled: true,
    },
    {
        key: 'pricing.driver_rewards',
        group: 'PRICING',
        label: 'Driver Rewards',
        description: 'Enable rewards for driver performance.',
        defaultEnabled: true,
    },
    {
        key: 'pricing.rider_rewards_coins',
        group: 'PRICING',
        label: 'Rider Rewards (Coins)',
        description: 'Enable coin-based rider rewards.',
        defaultEnabled: true,
    },
    {
        key: 'pricing.tipping',
        group: 'PRICING',
        label: 'Tipping',
        description: 'Allow riders to tip drivers.',
        defaultEnabled: true,
    },
    {
        key: 'driver.back_to_back_trips',
        group: 'DRIVER',
        label: 'Back-to-Back Trips',
        description: 'Allow drivers to receive back-to-back ride requests.',
        defaultEnabled: true,
    },
    {
        key: 'driver.booking_actions',
        group: 'DRIVER',
        label: 'Driver Booking Actions',
        description: 'Allow drivers to accept and manage booking lifecycle actions.',
        defaultEnabled: true,
    },
    {
        key: 'driver.pause_ride_shop_stop',
        group: 'DRIVER',
        label: 'Pause Ride (Shop/Stop)',
        description: 'Allow drivers to pause a ride for a stop or shop break.',
        defaultEnabled: true,
    },
    {
        key: 'driver.in_app_chat',
        group: 'DRIVER',
        label: 'In-App Chat',
        description: 'Allow driver and rider in-app messaging.',
        defaultEnabled: true,
    },
    {
        key: 'driver.lost_found',
        group: 'DRIVER',
        label: 'Lost & Found',
        description: 'Allow lost-and-found assistance flow.',
        defaultEnabled: true,
    },
    {
        key: 'payment.wallet_payments',
        group: 'PAYMENT',
        label: 'Wallet Payments',
        description: 'Allow wallet-based payments.',
        defaultEnabled: true,
    },
    {
        key: 'payment.online_payments',
        group: 'PAYMENT',
        label: 'Online Payments',
        description: 'Allow generic online payment flow.',
        defaultEnabled: true,
    },
    {
        key: 'payment.cash_payments',
        group: 'PAYMENT',
        label: 'Cash Payments',
        description: 'Allow cash payments for rides.',
        defaultEnabled: true,
    },
    {
        key: 'payment.cash_min_wallet_balance',
        group: 'PAYMENT',
        label: 'Cash Ride Minimum Wallet Balance',
        description: 'Minimum driver wallet balance required to accept cash rides. Store the amount in the setting value, for example { minWalletBalance: 500 }.',
        defaultEnabled: false,
    },
    {
        key: 'payment.card_payments',
        group: 'PAYMENT',
        label: 'Card Payments',
        description: 'Allow card-based payments.',
        defaultEnabled: true,
    },
    {
        key: 'payment.cashfree_payments',
        group: 'PAYMENT',
        label: 'Cashfree Payments',
        description: 'Allow Cashfree gateway payments.',
        defaultEnabled: true,
    },
    {
        key: 'payment.upi_payments',
        group: 'PAYMENT',
        label: 'UPI Payments',
        description: 'Allow UPI payments.',
        defaultEnabled: true,
    },
    {
        key: 'promo.code',
        group: 'PRICING',
        label: 'Promo Codes',
        description: 'Allow promo code apply and remove flows.',
        defaultEnabled: true,
    },
    {
        key: 'reward.redemption',
        group: 'PRICING',
        label: 'Reward Redemption',
        description: 'Allow reward coins apply and remove flows.',
        defaultEnabled: true,
    },
    {
        key: 'notification.push_notifications',
        group: 'NOTIFICATION',
        label: 'Push Notifications',
        description: 'Allow push notifications.',
        defaultEnabled: true,
    },
    {
        key: 'notification.sms_notifications',
        group: 'NOTIFICATION',
        label: 'SMS Notifications',
        description: 'Allow SMS notifications.',
        defaultEnabled: false,
    },
    {
        key: 'notification.email_notifications',
        group: 'NOTIFICATION',
        label: 'Email Notifications',
        description: 'Allow email notifications.',
        defaultEnabled: true,
    },
]);

export const PLATFORM_SETTING_FEATURE_CATALOG = platformSettingFeatureCatalog;

export const platformSettingFeatureMap = Object.freeze(
    Object.fromEntries(platformSettingFeatureCatalog.map((feature) => [feature.key, feature])),
);

export const PLATFORM_SETTING_FEATURE_MAP = platformSettingFeatureMap;

export const platformSettingGroupLabels = Object.freeze({
    BOOKING: 'Booking Features',
    SAFETY: 'Safety & Verification',
    PRICING: 'Pricing & Rewards',
    DRIVER: 'Driver Features',
    SERVICE: 'Service Availability',
    PAYMENT: 'Payment Features',
    NOTIFICATION: 'Notification Features',
    GENERAL: 'General Settings',
});

export const PLATFORM_SETTING_GROUP_LABELS = platformSettingGroupLabels;

export const platformSettingActions = Object.freeze({
    CREATE: 'FEATURE_SETTING_CREATE',
    UPDATE: 'FEATURE_SETTING_UPDATE',
    TOGGLE: 'FEATURE_SETTING_TOGGLE',
    DELETE: 'FEATURE_SETTING_DELETE',
    BULK_UPDATE: 'FEATURE_SETTING_BULK_UPDATE',
    SEED: 'FEATURE_SETTING_SEED',
});

export const PLATFORM_SETTING_ACTIONS = platformSettingActions;

export const normalizePlatformSettingKey = (key) => String(key || '').trim().toLowerCase();

export const normalizePlatformSettingGroup = (group) => String(group || '').trim().toUpperCase();

export const isPlatformSettingGroup = (group) =>
    PLATFORM_SETTING_GROUPS.includes(normalizePlatformSettingGroup(group));

export const getPlatformSettingCatalogItem = (key) =>
    PLATFORM_SETTING_FEATURE_MAP[normalizePlatformSettingKey(key)] || null;
