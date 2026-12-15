import { resolveTrackingVehicleIcon } from '../../../utils/tracking.util.js';
import { daysLeftForDeletionFormatter } from '../../user/userProfile/profile.formatter.js';

const vehicleTypeToSuperTypeMap = {
    TWO_WHEELER: 'BIKE',
    THREE_WHEELER: 'AUTO',
    FOUR_WHEELER: 'CAR',
};

const formatDriverVehicle = (vehicle, vehicleIcons = null) => {
    if (!vehicle) return null;
    const superType =
        vehicle.superType ||
        vehicle.vehicleCategory?.superType ||
        vehicleTypeToSuperTypeMap[vehicle.vehicleCategory?.vehicleType] ||
        null;

    return {
        vehicleId: vehicle.vehicleId || vehicle.driverVehicleId || null,
        vehicleNumber: vehicle.vehiclePlateNo || vehicle.vehicleNumber || null,
        brand: vehicle.brandName || null,
        model: vehicle.vehicleModel || vehicle.modelName || null,
        color: vehicle.color || null,
        category: vehicle.vehicleCategory?.name || vehicle.category?.name || null,
        superType,
        trackingIcon: resolveTrackingVehicleIcon(superType, vehicleIcons),
        categoryIcon: vehicle.vehicleCategory?.icon || vehicle.vehicleCategory?.vehicleIcon || vehicle.vehicleCategory?.vehicleImage || null,
    };
};

const formatDriverMerchant = (merchant, driverProfile = {}) => {
    if (!merchant) return null;

    const revenueModel = merchant.revenueModel || 'COMMISSION';
    const revenueSetting = merchant.revenueSetting || null;
    const platformSettings = merchant.platformSettings || null;

    return {
        merchantId: merchant.merchantId,
        displayId: merchant.displayId || null,
        code: merchant.code || null,
        name: merchant.name || merchant.legalName || '',
        legalName: merchant.legalName || merchant.name || '',
        contactName: merchant.contactName || null,
        email: merchant.email || null,
        phoneNo: merchant.phoneNo || null,
        logoUrl: merchant.logoUrl || null,
        address: merchant.address || null,
        status: merchant.status || 'ACTIVE',
        gstNo: merchant.gstNo || null,
        panNo: merchant.panNo || null,
        revenueModel,
        revenueModelDetails: {
            model: revenueModel,
            isSubscriptionBased: revenueModel === 'SUBSCRIPTION',
            isCommissionBased: revenueModel === 'COMMISSION',
            commissionRate: revenueSetting?.commissionRate != null
                ? Number(revenueSetting.commissionRate)
                : (driverProfile?.commissionRate != null ? Number(driverProfile.commissionRate) : 0),
            gstOnCommission: revenueSetting?.gstOnCommission != null
                ? Number(revenueSetting.gstOnCommission)
                : 0,
            platformFee: revenueSetting?.platformFee != null
                ? Number(revenueSetting.platformFee)
                : 0,
            gstOnPlatformFee: revenueSetting?.gstOnPlatformFee != null
                ? Number(revenueSetting.gstOnPlatformFee)
                : 0,
            gstOnSubscription: revenueSetting?.gstOnSubscription != null
                ? Number(revenueSetting.gstOnSubscription)
                : (merchant.gstOnSubscription != null ? Number(merchant.gstOnSubscription) : 0),
            taxInvoicePrefix: revenueSetting?.taxInvoicePrefix || 'RS-INV-',
            applyPlatformFeeOnAllRides: Boolean(revenueSetting?.applyPlatformFeeOnAllRides),
            includeGstInFareEstimate: Boolean(revenueSetting?.includeGstInFareEstimate),
        },
        support: {
            email: platformSettings?.supportEmail || merchant.email || null,
            phone: platformSettings?.supportNumber || merchant.phoneNo || null,
        },
        company: {
            name: platformSettings?.companyName || null,
            address: platformSettings?.companyAddress || null,
            pincode: platformSettings?.companyPincode || null,
            icon: platformSettings?.companyIcon || null,
        },
        features: {
            localRides: platformSettings?.localRides ?? true,
            rentalRides: platformSettings?.rentalRides ?? true,
            outstationRides: platformSettings?.outstationRides ?? true,
            airportRides: platformSettings?.airportRides ?? true,
            parcelDelivery: platformSettings?.parcelDelivery ?? true,
            tipping: platformSettings?.tipping ?? true,
            pauseRides: platformSettings?.pauseRides ?? true,
        },
    };
};

export const driverAuthResponseFormatter = ({
    token,
    user,
    merchant,
    vehicleIcons = null,
    stats = null,
    wallet = null,
    activeSubscription = null,
    onboarding = null,
    driverVehicle = null,
}) => {
    const driverProfile = user.driverProfile || {};
    const vehicle = driverProfile.vehicle || driverVehicle || null;

    return {
        token,
        driver: {
            driverId: user.uid,
            displayId: user.displayId || null,
            firstName: driverProfile.firstName || '',
            lastName: driverProfile.lastName || '',
            fullName: [driverProfile.firstName, driverProfile.lastName].filter(Boolean).join(' ').trim() || user.fullName || '',
            email: user.email || null,
            phoneNo: user.phoneNo || null,
            countryCode: user.countryCode || null,
            profilePic: driverProfile.profilePic || user.profileImage || null,
            gender: driverProfile.gender || 'OTHER',
            dateOfBirth: driverProfile.dateOfBirth || null,
            cityId: driverProfile.cityId || null,
            userRole: user.userRole || 'DRIVER',
            merchantId: user.merchantId || null,
            status: driverProfile.status || 'INACTIVE',
            onboardingStatus: driverProfile.onboardingStatus || 'PERSONAL',
            isOnline: Boolean(driverProfile.isOnline),
            isAvailable: Boolean(driverProfile.isAvailable),
            isBlockedByAdmin: Boolean(driverProfile.isBlockedByAdmin),
            blockReason: driverProfile.blockReason || null,
            isMerchantOwned: Boolean(driverProfile.isMerchantOwned),
            isDeleted: Boolean(user.isDeleted),
            deletedAt: user.deletedAt || null,
            remainingRecoveryDays: daysLeftForDeletionFormatter(user),
            isPhoneVerified: Boolean(user.isPhoneVerified),
            isEmailVerified: Boolean(user.isEmailVerified),
            referralCode: user.referralCode || null,
            rewardCoins: Number(user.rewardCoins || 0),
            createdAt: user.createdAt || driverProfile.createdAt || null,
            updatedAt: driverProfile.updatedAt || user.updatedAt || null,
            rating: stats?.rating ?? 0,
            ratingLabel: `${(stats?.rating ?? 0).toFixed(1)} / 5`,
            totalRatings: stats?.totalRatings ?? 0,
            orderCount: stats?.orderCount ?? 0,
            completedOrderCount: stats?.completedOrderCount ?? 0,
            canceledOrderCount: stats?.canceledOrderCount ?? 0,
            activeOrderCount: stats?.activeOrderCount ?? 0,
            walletBalance: wallet?.balance != null ? Number(wallet.balance) : 0,
            subscription: {
                hasActiveSubscription: Boolean(activeSubscription),
                expiresAt: activeSubscription?.endDate || driverProfile.subscriptionExpiresAt || null,
                activePlan: activeSubscription ? {
                    purchaseId: activeSubscription.id,
                    planId: activeSubscription.subscriptionPlanId,
                    type: activeSubscription.type,
                    pricePaid: Number(activeSubscription.pricePaid || 0),
                    gstPaid: Number(activeSubscription.gstPaid || 0),
                    startDate: activeSubscription.startDate,
                    endDate: activeSubscription.endDate,
                    status: activeSubscription.status,
                    planName: activeSubscription.plan?.vehicleCategory?.name ? `${activeSubscription.plan.vehicleCategory.name} Subscription` : 'Subscription Plan',
                    cityName: activeSubscription.plan?.city?.name || null,
                } : null,
            },
            vehicle: formatDriverVehicle(vehicle, vehicleIcons),
            onboarding: onboarding || null,
        },
        merchant: formatDriverMerchant(merchant, driverProfile),
        onboarding: onboarding || null,
        isMerchantOwned: Boolean(driverProfile.isMerchantOwned),
        isDeleted: Boolean(user.isDeleted),
        deletedAt: user.deletedAt || null,
        remainingRecoveryDays: daysLeftForDeletionFormatter(user),
    };
};

export const driverMeResponseFormatter = ({
    user,
    merchant,
    vehicleIcons = null,
    stats = null,
    wallet = null,
    activeSubscription = null,
    onboarding = null,
    driverVehicle = null,
}) => {
    const driverProfile = user.driverProfile || {};
    const vehicle = driverProfile.vehicle || driverVehicle || null;

    return {
        driver: {
            driverId: user.uid,
            displayId: user.displayId || null,
            firstName: driverProfile.firstName || '',
            lastName: driverProfile.lastName || '',
            fullName: [driverProfile.firstName, driverProfile.lastName].filter(Boolean).join(' ').trim() || user.fullName || '',
            email: user.email || null,
            phoneNo: user.phoneNo || null,
            countryCode: user.countryCode || null,
            profilePic: driverProfile.profilePic || user.profileImage || null,
            gender: driverProfile.gender || 'OTHER',
            dateOfBirth: driverProfile.dateOfBirth || null,
            cityId: driverProfile.cityId || null,
            userRole: user.userRole || 'DRIVER',
            merchantId: user.merchantId || null,
            status: driverProfile.status || 'INACTIVE',
            onboardingStatus: driverProfile.onboardingStatus || 'PERSONAL',
            isOnline: Boolean(driverProfile.isOnline),
            isAvailable: Boolean(driverProfile.isAvailable),
            isBlockedByAdmin: Boolean(driverProfile.isBlockedByAdmin),
            blockReason: driverProfile.blockReason || null,
            isMerchantOwned: Boolean(driverProfile.isMerchantOwned),
            isDeleted: Boolean(user.isDeleted),
            deletedAt: user.deletedAt || null,
            remainingRecoveryDays: daysLeftForDeletionFormatter(user),
            isPhoneVerified: Boolean(user.isPhoneVerified),
            isEmailVerified: Boolean(user.isEmailVerified),
            referralCode: user.referralCode || null,
            rewardCoins: Number(user.rewardCoins || 0),
            createdAt: user.createdAt || driverProfile.createdAt || null,
            updatedAt: driverProfile.updatedAt || user.updatedAt || null,
            rating: stats?.rating ?? 0,
            ratingLabel: `${(stats?.rating ?? 0).toFixed(1)} / 5`,
            totalRatings: stats?.totalRatings ?? 0,
            orderCount: stats?.orderCount ?? 0,
            completedOrderCount: stats?.completedOrderCount ?? 0,
            canceledOrderCount: stats?.canceledOrderCount ?? 0,
            activeOrderCount: stats?.activeOrderCount ?? 0,
            walletBalance: wallet?.balance != null ? Number(wallet.balance) : 0,
            subscription: {
                hasActiveSubscription: Boolean(activeSubscription),
                expiresAt: activeSubscription?.endDate || driverProfile.subscriptionExpiresAt || null,
                activePlan: activeSubscription ? {
                    purchaseId: activeSubscription.id,
                    planId: activeSubscription.subscriptionPlanId,
                    type: activeSubscription.type,
                    pricePaid: Number(activeSubscription.pricePaid || 0),
                    gstPaid: Number(activeSubscription.gstPaid || 0),
                    startDate: activeSubscription.startDate,
                    endDate: activeSubscription.endDate,
                    status: activeSubscription.status,
                    planName: activeSubscription.plan?.vehicleCategory?.name ? `${activeSubscription.plan.vehicleCategory.name} Subscription` : 'Subscription Plan',
                    cityName: activeSubscription.plan?.city?.name || null,
                } : null,
            },
            vehicle: formatDriverVehicle(vehicle, vehicleIcons),
            onboarding: onboarding || null,
        },
        merchant: formatDriverMerchant(merchant, driverProfile),
        onboarding: onboarding || null,
        isMerchantOwned: Boolean(driverProfile.isMerchantOwned),
        isDeleted: Boolean(user.isDeleted),
        deletedAt: user.deletedAt || null,
        remainingRecoveryDays: daysLeftForDeletionFormatter(user),
    };
};

