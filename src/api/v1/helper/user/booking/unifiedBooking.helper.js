import prisma from '../../../config/db.js';
import { Role } from '@prisma/client';
import { returnFormatter } from '../../../formatters/common.formatter.js';
import { sendPushNotification } from '../../../services/pushNotification.service.js';
import {
    unifiedBookingPayloadSchema,
    webBookingPayloadSchema,
    contactDetailsSchema,
    availableCabsSchema,
    nearbyDriversSchema,
    searchRideSchema,
    cancelBookingSchema,
    updateBookingSchema,
    pauseRideSchema,
    bookingHistoryQuerySchema,
    shareTrackingPayloadSchema,
} from '../../../validators/user/booking/unifiedBooking.validator.js';
import {
    generateTrackingToken,
    buildTrackingUrl,
    getAdminTrackingVehicleIcons,
    resolveTrackingVehicleIcon,
} from '../../../utils/tracking.util.js';
export { generateTrackingToken, buildTrackingUrl };

import { bookRideHelper, cancelBookingHelper as cancelLocalRideHelper } from '../ride/rideBooking.helper.js';
import { bookRentalRideHelper, cancelRentalRideHelper } from '../rental/rentalRide.helper.js';
import { bookOutstationRideHelper, cancelOutstationRideHelper, pauseOutstationRideHelper, resumeOutstationRideHelper } from '../outstation/outstationRide.helper.js';
import { bookAirportRideHelper, cancelAirportRideHelper } from '../airport/airportRide.helper.js';
import { bookParcelHelper, cancelParcelHelper } from '../parcel/parcelBooking.helper.js';
import { getAvailableCabHelper } from '../vehicle/userVehicle.helper.js';
import { getReverseGeocode, haversineDistance, getGoogleDrivingDistanceAndDuration } from '../../../utils/geospatial.js';
import { resolveApplicablePricingRule, getUserServiceTypeByCode, resolveVehicleCategoryContext } from '../pricing/userPricingResolver.helper.js';
import { sendBookingCreatedEmails, sendBookingStatusChangedEmail } from '../../common/booking/bookingMail.helper.js';
import { sendRideInvoiceEmailWithPdf } from '../../common/invoice/rideInvoicePdf.helper.js';
import { dispatchBookingToDrivers } from '../../common/dispatch/bookingDispatch.helper.js';
import { calculatePricingBreakdownFromRule, calculateRequiredAdvancePayment } from '../pricing/userPricingCalculator.helper.js';
import {
    DEFAULT_COUNTRY_CODE,
    normalizeDialCode,
    normalizePhoneWithCountryCode,
} from '../../common/contactValidation.helper.js';
import {
    bookingDetailsFormatter,
    bookingResponseFormatter,
    activeBookingFormatter,
    activeBookingListFormatter,
    bookingMinimalResponseFormatter,
} from '../../../formatters/user/ride/rideBooking.formatter.js';
import { isBookingChatEligible, resolveIsCancelable } from '../../../formatters/user/bookingUiRules.formatter.js';
import { bookingDetailFormatter } from '../../../formatters/merchant/bookings/bookings.formatter.js';
import {
    activeBookingFetchedSuccessfullyMessage,
    activeBookingNotFoundMessage,
} from '../../../constants/userMessage.constant.js';
import { validatePromoApplicability, calculatePromoDiscount, promoToNumber, promoDecimalTwo } from '../../../utills/promoCode.js';
import { initiatePayment, verifyPayment } from '../../../services/payment/payment.service.js';
import realtimeService from '../../../services/realtime.service.js';
import { settleBookingCommission } from '../../common/settlement/platformSettlement.helper.js';
import { resolveActivePlatformFeeConfig } from '../../admin/revenue/revenue.helper.js';
import { submitReviewHelper, skipReviewHelper } from '../ride/review.helper.js';
import { toRound2 } from '../../../utils/currency.js';
import { getExpiryLookupThreshold, isExpiryDateExpired, normalizeEndOfDay, normalizeStartOfDay } from '../../../utils/dateRange.util.js';
import {
    getRewardSettings,
    calculateRewardRedemption,
    applyRewardRedemptionToBooking,
} from '../../common/reward/reward.helper.js';

const formatLocalRideMaxKmMessage = (distanceKm, maxKmLimit) =>
    `Local ride booking must be under ${maxKmLimit} km. Your trip distance is ${toRound2(distanceKm)} km.`;

const NEARBY_CATEGORY_RADIUS_KM = 15;
const AVG_CITY_SPEED_KMH = 25;

const loadNearbyEligibleDriversForSearch = async ({ merchantId = null, pickupLat, pickupLng, radiusKm = NEARBY_CATEGORY_RADIUS_KM }) => {
    try {
        const drivers = await prisma.driverProfile.findMany({
            where: {
                isOnline: true,
                isAvailable: true,
                isBlockedByAdmin: false,
                status: 'ACTIVE',
                vehicleId: { not: null },
                locationLat: { not: null },
                locationLong: { not: null },
                ...(merchantId ? { user: { is: { merchantId } } } : {}),
            },
            select: {
                driverId: true,
                isMerchantOwned: true,
                locationLat: true,
                locationLong: true,
                user: {
                    select: {
                        wallet: { select: { balance: true } },
                    },
                },
                vehicle: {
                    select: {
                        vehicleCategoryId: true,
                        vehicleCategory: {
                            select: {
                                id: true,
                                name: true,
                            },
                        },
                    },
                },
            },
        });

        const nearby = [];
        for (const d of drivers) {
            if (!d.isMerchantOwned && Number(d.user?.wallet?.balance ?? 0) < 0) continue;
            const dLat = Number(d.locationLat);
            const dLng = Number(d.locationLong);
            if (!Number.isFinite(dLat) || !Number.isFinite(dLng)) continue;

            const distanceKm = haversineDistance({ latitude: pickupLat, longitude: pickupLng }, { latitude: dLat, longitude: dLng });
            if (distanceKm <= radiusKm) {
                nearby.push({
                    driverId: d.driverId,
                    distanceKm,
                    vehicleCategoryId: d.vehicle?.vehicleCategoryId || d.vehicle?.vehicleCategory?.id || null,
                    categoryName: d.vehicle?.vehicleCategory?.name ? String(d.vehicle.vehicleCategory.name).trim().toLowerCase() : null,
                });
            }
        }
        return nearby;
    } catch {
        return [];
    }
};

export const computeCategoryEtaAndAvailability = (category, vCatCtx, nearbyDrivers = []) => {
    const catId = category?.id || null;
    const ctxId = vCatCtx?.vehicleCategoryId || null;
    const legacyId = vCatCtx?.legacyVehicleCategoryId || null;
    const catName = category?.name ? String(category.name).trim().toLowerCase() : null;
    const ctxName = vCatCtx?.vehicleCategory?.name ? String(vCatCtx.vehicleCategory.name).trim().toLowerCase() : null;

    const matching = nearbyDrivers.filter((d) => {
        if (d.vehicleCategoryId && (d.vehicleCategoryId === catId || d.vehicleCategoryId === ctxId || d.vehicleCategoryId === legacyId)) {
            return true;
        }
        if (d.categoryName && (d.categoryName === catName || d.categoryName === ctxName)) {
            return true;
        }
        return false;
    });

    if (matching.length === 0) {
        return {
            etaMins: null,
            availableDriversCount: 0,
        };
    }

    const nearestDistanceKm = matching.reduce((min, d) => Math.min(min, d.distanceKm), matching[0].distanceKm);
    const etaMins = Math.max(1, Math.round((nearestDistanceKm / AVG_CITY_SPEED_KMH) * 60));

    return {
        etaMins,
        availableDriversCount: matching.length,
    };
};

/**
 * 1. AVAILABLE CABS HELPER
 * Detects location, state, and active merchant services.
 */
export const getAvailableCabsHelper = async (body, merchantId = null) => {
    const validation = availableCabsSchema.safeParse(body);
    if (!validation.success) {
        return returnFormatter(false, validation.error.issues?.[0]?.message || 'Invalid coordinates', validation.error.issues);
    }

    const { latitude, longitude } = validation.data;
    const geoData = await getReverseGeocode(latitude, longitude);

    const availableServices = ['LOCAL_RIDE', 'RENTAL', 'OUTSTATION', 'AIRPORT', 'PARCEL'];

    return returnFormatter(true, `Available booking services fetched for location: ${geoData?.city || 'Default'}, ${geoData?.state || 'Default'}`, {
        pickupCity: geoData?.city || null,
        pickupState: geoData?.state || null,
        searchRadiusKm: 50,
        availableServices,
    });
};

/**
 * 2. NEARBY DRIVERS HELPER
 * Fetches online drivers within 1 km (or custom searchRadiusKm) for map rendering.
 */
export const getNearbyDriversHelper = async (body, merchantId = null) => {
    const validation = nearbyDriversSchema.safeParse(body);
    if (!validation.success) {
        return returnFormatter(false, validation.error.issues?.[0]?.message || 'Invalid coordinates', validation.error.issues);
    }

    const { latitude, longitude, searchRadiusKm = 1 } = validation.data;

    const whereClause = {
        availibility: true,
        status: 'APPROVED',
        locationLat: { not: null },
        locationLong: { not: null },
    };

    if (merchantId) {
        whereClause.merchantId = merchantId;
    }

    const allDrivers = await prisma.driverProfile.findMany({
        where: whereClause,
        select: {
            driverId: true,
            locationLat: true,
            locationLong: true,
            vehicle: {
                select: {
                    vehicleCategoryId: true,
                    vehicleCategory: {
                        select: {
                            superType: true,
                            name: true,
                        },
                    },
                },
            },
        },
    });

    const vehicleIcons = await getAdminTrackingVehicleIcons();

    const nearbyDrivers = allDrivers.filter((driver) => {
        if (!driver.locationLat || !driver.locationLong) return false;
        const driverLat = Number(driver.locationLat);
        const driverLng = Number(driver.locationLong);
        const distKm = haversineDistance({ latitude, longitude }, { latitude: driverLat, longitude: driverLng });
        return distKm <= searchRadiusKm;
    }).map((driver) => {
        const superType = driver.vehicle?.vehicleCategory?.superType || 'CAR';
        return {
            driverId: driver.driverId,
            latitude: Number(driver.locationLat),
            longitude: Number(driver.locationLong),
            heading: 180,
            vehicleCategoryType: superType,
            vehicleCategoryName: driver.vehicle?.vehicleCategory?.name || 'Cab',
            trackingIcon: resolveTrackingVehicleIcon(superType, vehicleIcons),
        };
    });

    return returnFormatter(true, `${nearbyDrivers.length} drivers found within ${searchRadiusKm} km radius`, nearbyDrivers);
};

/**
 * Helper to fetch passenger's outstanding cancellation fees from previous rides
 */
export const getPassengerPendingCancellationFee = async (passengerId) => {
    if (!passengerId) return { totalPendingFee: 0, pendingBookings: [] };

    try {
        const cancelledBookings = await prisma.booking.findMany({
            where: {
                passengerId,
                status: 'CANCELED',
            },
            select: {
                bookingId: true,
                displayId: true,
                fareBreakdownSnapshot: true,
            },
            orderBy: { createdAt: 'desc' },
        });

        let totalPendingFee = 0;
        const pendingBookings = [];

        for (const b of cancelledBookings) {
            const snap = b.fareBreakdownSnapshot;
            const status = snap?.cancellationFeeStatus || snap?.cancellationFeeDetails?.cancellationFeeStatus;
            if (status === 'PENDING') {
                const pendingAmount = Number(
                    snap?.remainingNextRide ??
                    snap?.cancellationFeeDetails?.remainingNextRide ??
                    snap?.cancellationFee ??
                    snap?.cancellationFeeDetails?.cancellationFee ??
                    0
                );
                if (pendingAmount > 0) {
                    totalPendingFee += pendingAmount;
                    pendingBookings.push({
                        bookingId: b.bookingId,
                        displayId: b.displayId,
                        amount: pendingAmount,
                    });
                }
            }
        }

        return {
            totalPendingFee: toRound2(totalPendingFee),
            pendingBookings,
        };
    } catch (err) {
        console.error('getPassengerPendingCancellationFee error:', err);
        return { totalPendingFee: 0, pendingBookings: [] };
    }
};

/**
 * Helper to settle previous pending cancellation fees upon next trip completion
 */
export const settlePassengerPendingCancellationFees = async (passengerId, settledInBookingId, bookingIds = null) => {
    if (!passengerId) return;

    try {
        const whereClause = {
            passengerId,
            status: 'CANCELED',
        };
        if (Array.isArray(bookingIds) && bookingIds.length > 0) {
            whereClause.bookingId = { in: bookingIds };
        }

        const cancelledBookings = await prisma.booking.findMany({
            where: whereClause,
            select: {
                bookingId: true,
                fareBreakdownSnapshot: true,
            },
            orderBy: { createdAt: 'desc' },
        });

        for (const b of cancelledBookings) {
            const snap = b.fareBreakdownSnapshot;
            const status = snap?.cancellationFeeStatus || snap?.cancellationFeeDetails?.cancellationFeeStatus;
            if (status === 'PENDING') {
                const updatedSnap = {
                    ...snap,
                    cancellationFeeStatus: 'PAID_NEXT_RIDE',
                    remainingNextRide: 0,
                    settledInBookingId: settledInBookingId || null,
                    settledAt: new Date().toISOString(),
                    ...(snap?.cancellationFeeDetails ? {
                        cancellationFeeDetails: {
                            ...snap.cancellationFeeDetails,
                            cancellationFeeStatus: 'PAID_NEXT_RIDE',
                            remainingNextRide: 0,
                            settledInBookingId: settledInBookingId || null,
                            settledAt: new Date().toISOString(),
                        },
                    } : {}),
                };
                await prisma.booking.update({
                    where: { bookingId: b.bookingId },
                    data: { fareBreakdownSnapshot: updatedSnap },
                }).catch(() => null);
            }
        }
    } catch (err) {
        console.error('settlePassengerPendingCancellationFees error:', err);
    }
};

/**
 * 3. SEARCH RIDE & FARE ESTIMATE HELPER
 * Calculates driving distance, ETAs, and category-wise fares dynamically from Merchant Pricing Rules.
 */
export const searchRideHelper = async (user, body, merchantId = null) => {
    let payload = body ? { ...body } : {};
    if (!payload.common && (payload.bookingType || payload.serviceType || payload.pickupLocation)) {
        const rawType = payload.bookingType || payload.serviceType || 'LOCAL_RIDE';
        const resolvedType = rawType === 'LOCAL' ? 'LOCAL_RIDE' : rawType;
        payload.common = {
            bookingType: resolvedType,
            bookingMode: payload.bookingMode,
            tripMode: payload.tripMode,
            isScheduled: payload.isScheduled,
            scheduledAt: payload.scheduledAt,
            pickupLocation: payload.pickupLocation,
            dropLocation: payload.dropLocation,
            stops: payload.stops || [],
            tripSource: payload.tripSource || 'APP',
            promoCode: payload.promoCode,
            promoCodeId: payload.promoCodeId,
            vehicleCategoryId: payload.vehicleCategoryId,
            routeId: payload.routeId,
        };
    }
    const validation = searchRideSchema.safeParse(payload);
    if (!validation.success) {
        return returnFormatter(false, validation.error.issues?.[0]?.message || 'Invalid search payload', validation.error.issues);
    }

    const {
        common,
        serviceDetails = {},
        contactDetails = {},
        bookedFor,
        bookedForName,
        bookedForPhone,
        bookedForEmail,
    } = validation.data;

    const resolvedBookedFor = (common.bookedFor && common.bookedFor !== 'SELF')
        ? common.bookedFor
        : (bookedFor && bookedFor !== 'SELF'
            ? bookedFor
            : (contactDetails.fullName || contactDetails.phone ? 'OTHER' : (common.bookedFor || 'SELF')));

    const resolvedBookedForName = common.bookedForName || bookedForName || contactDetails.fullName || serviceDetails.bookedForName || null;
    const resolvedBookedForPhone = common.bookedForPhone || bookedForPhone || contactDetails.phone || serviceDetails.bookedForPhone || null;
    const resolvedBookedForEmail = common.bookedForEmail || bookedForEmail || contactDetails.email || serviceDetails.bookedForEmail || null;
    const resolvedCompletePickupAddress = common.completePickupAddress || contactDetails.completeAddress || null;

    common.bookedFor = resolvedBookedFor;
    common.bookedForName = resolvedBookedForName;
    common.bookedForPhone = resolvedBookedForPhone;
    common.bookedForEmail = resolvedBookedForEmail;
    if (resolvedCompletePickupAddress) common.completePickupAddress = resolvedCompletePickupAddress;
    const bookingType = String(common.bookingType).toUpperCase();
    const serviceCode = bookingType === 'LOCAL_RIDE' ? 'LOCAL' : bookingType;

    try {
        const userId = user?.uid || user?.userId || user?.id || null;
        const { totalPendingFee } = await getPassengerPendingCancellationFee(userId);

        const allowUseCoins = common.useCoins !== false && validation.data.useCoins !== false && payload.useCoins !== false;
        let userRewardCoins = 0;
        let canRedeemRewards = false;

        if (userId && allowUseCoins) {
            const userRecord = await prisma.user.findUnique({
                where: { uid: userId },
                select: { rewardCoins: true },
            }).catch(() => null);
            userRewardCoins = Number(userRecord?.rewardCoins || 0);

            if (merchantId && userRewardCoins > 0) {
                const rewardSettings = await getRewardSettings(merchantId).catch(() => null);
                canRedeemRewards = Boolean(rewardSettings?.isRedemptionEnabled);
            }
        }

        const pickupLat = common.pickupLocation.latitude;
        const pickupLng = common.pickupLocation.longitude;
        const dropLat = common.dropLocation?.latitude || pickupLat;
        const dropLng = common.dropLocation?.longitude || pickupLng;

        const geoData = await getReverseGeocode(pickupLat, pickupLng);

        let country = null;
        let state = null;
        let city = null;

        const stateName = geoData?.stateName || geoData?.state;
        const cityName = geoData?.cityName || geoData?.city;

        if (stateName) {
            state = await prisma.state.findFirst({
                where: { name: { contains: stateName, mode: 'insensitive' } },
            });
        }
        if (cityName && state) {
            city = await prisma.city.findFirst({
                where: { name: { contains: cityName, mode: 'insensitive' }, stateId: state.id },
            });
        }

        // Fallback: If reverse geocoding failed or city was not matched by string, resolve nearest city by lat/lng
        if (!city && pickupLat && pickupLng) {
            const activeCities = await prisma.city.findMany({
                where: { isActive: true },
                include: { state: true },
            });

            let minDistance = Infinity;
            let closestCity = null;

            for (const c of activeCities) {
                if (c.latitude !== null && c.longitude !== null) {
                    const dist = haversineDistance(
                        { latitude: pickupLat, longitude: pickupLng },
                        { latitude: Number(c.latitude), longitude: Number(c.longitude) }
                    );
                    if (dist < minDistance) {
                        minDistance = dist;
                        closestCity = c;
                    }
                }
            }

            if (closestCity) {
                city = closestCity;
                state = state || closestCity.state || null;
            }
        }

        country = await prisma.countryDirectory.findFirst({ where: { isActive: true } }) || await prisma.countryDirectory.findFirst();

        const serviceTypeRecord = await getUserServiceTypeByCode(serviceCode);
        if (!serviceTypeRecord) {
            return returnFormatter(false, `Service type ${serviceCode} not configured`, null);
        }

        const stops = common.stops || validation.data.stops || body.stops || [];
        const validStops = Array.isArray(stops)
            ? stops.filter((s) => s && s.latitude && s.longitude).slice(0, 3)
            : [];
        const waypoints = validStops.map((s) => ({
            latitude: Number(s.latitude),
            longitude: Number(s.longitude),
        }));

        const formattedStops = validStops.map((s, idx) => ({
            order: s.order || s.stopOrder || idx + 1,
            address: s.address || `Stop ${idx + 1}`,
            latitude: Number(s.latitude),
            longitude: Number(s.longitude),
        }));

        const { distance, duration } = await getGoogleDrivingDistanceAndDuration(
            { latitude: pickupLat, longitude: pickupLng },
            { latitude: dropLat, longitude: dropLng },
            merchantId,
            waypoints
        );

        // Apply tripMode multiplier for OUTSTATION ROUND_TRIP
        const tripMode = common.tripMode || serviceDetails.tripMode || serviceDetails.tripType || validation.data.tripMode || body.tripMode || 'ONE_WAY';
        const isRoundTrip = bookingType === 'OUTSTATION' && String(tripMode).toUpperCase() === 'ROUND_TRIP';
        const effectiveDistance = isRoundTrip ? distance * 2 : distance;
        const effectiveDuration = isRoundTrip ? duration * 2 : duration;

        const resolvedRouteId = common.routeId || serviceDetails.routeId || validation.data?.routeId || body?.routeId || payload?.routeId || null;
        let routeRecord = null;
        if (bookingType === 'OUTSTATION') {
            if (resolvedRouteId) {
                routeRecord = await prisma.intercityRoute.findFirst({
                    where: {
                        id: resolvedRouteId,
                        status: 'ACTIVE',
                        ...(merchantId ? { merchantId } : {}),
                    },
                    include: { fares: true, originCity: true, destinationCity: true },
                });
            } else if (city?.id && common.dropLocation?.latitude && common.dropLocation?.longitude) {
                const dropGeo = await getReverseGeocode(common.dropLocation.latitude, common.dropLocation.longitude).catch(() => null);
                const dropCityName = dropGeo?.cityName || dropGeo?.city;
                let dropCity = null;
                if (dropCityName) {
                    dropCity = await prisma.city.findFirst({
                        where: { name: { contains: dropCityName, mode: 'insensitive' } },
                    });
                }
                if (dropCity?.id) {
                    routeRecord = await prisma.intercityRoute.findFirst({
                        where: {
                            originCityId: city.id,
                            destinationCityId: dropCity.id,
                            status: 'ACTIVE',
                            ...(merchantId ? { merchantId } : {}),
                        },
                        include: { fares: true, originCity: true, destinationCity: true },
                    });
                }
            }
        }

        const categories = await prisma.vehicleCategoryMaster.findMany({
            where: {
                isActive: true,
                status: 'ACTIVE',
                OR: [
                    { merchantId: null },
                    ...(merchantId ? [{ merchantId }] : []),
                ],
            },
            orderBy: { createdAt: 'asc' },
        });

        // De-duplicate by category name (merchant custom category overrides global category)
        const uniqueCategoryMap = new Map();
        for (const cat of categories) {
            const catKey = cat.name.toLowerCase().trim();
            const existing = uniqueCategoryMap.get(catKey);
            if (!existing || cat.merchantId === merchantId) {
                uniqueCategoryMap.set(catKey, cat);
            }
        }

        let activeCategories = Array.from(uniqueCategoryMap.values());

        const requestedCategoryId = validation.data.vehicleCategoryId
            || common.vehicleCategoryId
            || body.vehicleCategoryId
            || serviceDetails.vehicleCategoryId
            || null;

        if (requestedCategoryId) {
            const matchedCategory = activeCategories.find((cat) => cat.id === requestedCategoryId)
                || categories.find((cat) => cat.id === requestedCategoryId);
            activeCategories = matchedCategory ? [matchedCategory] : [];
        }

        let resolvedPromo = null;
        let resolvedCoupon = null;
        const inputPromoCode = common.promoCode || common.promoCodeId || null;

        if (inputPromoCode && merchantId) {
            const promoExpiryThreshold = getExpiryLookupThreshold();
            const rawPromoRecord = await prisma.promoCode.findFirst({
                where: {
                    merchantId,
                    isEnabled: true,
                    expiryDate: { gte: promoExpiryThreshold },
                    OR: [
                        { id: inputPromoCode },
                        { code: { equals: inputPromoCode, mode: 'insensitive' } },
                    ],
                },
                include: {
                    _count: {
                        select: { usages: true },
                    },
                },
            });
            const promoRecord = rawPromoRecord && !isExpiryDateExpired(rawPromoRecord.expiryDate) ? rawPromoRecord : null;

            if (promoRecord) {
                const userId = user?.uid || user?.userId || null;
                const passengerUsageCount = userId
                    ? await prisma.adminPromoUsage.count({
                        where: {
                            promoCodeId: promoRecord.id,
                            passengerId: userId,
                        },
                    })
                    : 0;

                resolvedPromo = {
                    record: promoRecord,
                    passengerUsageCount,
                };
            } else {
                const userId = user?.uid || user?.userId || null;
                const rawCouponRecord = await prisma.coupon.findFirst({
                    where: {
                        merchantId,
                        isUsed: false,
                        expiryDate: { gte: promoExpiryThreshold },
                        OR: [
                            { id: inputPromoCode },
                            { couponCode: { equals: inputPromoCode, mode: 'insensitive' } },
                        ],
                        ...(userId ? { passengerId: userId } : {}),
                    },
                });
                const couponRecord = rawCouponRecord && !isExpiryDateExpired(rawCouponRecord.expiryDate) ? rawCouponRecord : null;

                if (couponRecord) {
                    resolvedCoupon = couponRecord;
                }
            }
        }

        let merchantSetting = null;
        if (merchantId) {
            merchantSetting = await prisma.merchantSetting.findUnique({
                where: { merchantId },
                select: { isGSTApplicable: true, gstPercentage: true },
            }).catch(() => null);
        }
        const isGSTApplicable = Boolean(merchantSetting?.isGSTApplicable);
        const merchantGstPercentage = isGSTApplicable && merchantSetting?.gstPercentage !== null && merchantSetting?.gstPercentage !== undefined
            ? Number(merchantSetting.gstPercentage)
            : 0;

        const platformFeeConfig = await resolveActivePlatformFeeConfig();
        const platformFee = platformFeeConfig.isActive && platformFeeConfig.platformFee > 0
            ? toRound2(platformFeeConfig.platformFee)
            : 0;
        const platformFeeGst = platformFee > 0 && platformFeeConfig.gstOnPlatformFee > 0
            ? toRound2((platformFee * platformFeeConfig.gstOnPlatformFee) / 100)
            : 0;

        const nearbyEligibleDrivers = await loadNearbyEligibleDriversForSearch({
            merchantId,
            pickupLat,
            pickupLng,
        });

        const pricedCategories = await Promise.all(
            activeCategories.map(async (category) => {
                let rule = null;
                let isRouteFareApplied = false;
                let routeFixedFare = 0;
                let pricingResScope = 'ROUTE';
                const vCatCtx = await resolveVehicleCategoryContext(category.id);

                if (routeRecord?.fares?.length > 0) {
                    const isRoundTrip = String(tripMode).toUpperCase() === 'ROUND_TRIP';
                    const matchedFare = routeRecord.fares.find((f) =>
                        f.vehicleCategoryId === category.id ||
                        (vCatCtx?.vehicleCategoryId && f.vehicleCategoryId === vCatCtx.vehicleCategoryId) ||
                        (vCatCtx?.legacyVehicleCategoryId && f.vehicleCategoryId === vCatCtx.legacyVehicleCategoryId) ||
                        f.categoryName.toLowerCase().trim() === String(category.id).toLowerCase().trim() ||
                        f.categoryName.toLowerCase().trim() === String(category.name).toLowerCase().trim() ||
                        (vCatCtx?.vehicleCategory?.name && f.categoryName.toLowerCase().trim() === vCatCtx.vehicleCategory.name.toLowerCase().trim())
                    );

                    if (matchedFare) {
                        isRouteFareApplied = true;
                        routeFixedFare = isRoundTrip ? Number(matchedFare.roundTripPrice) : Number(matchedFare.oneWayPrice);
                        const basePricingRes = await resolveApplicablePricingRule({
                            merchantId,
                            countryId: country?.countryId || country?.id || null,
                            stateId: state?.id || null,
                            cityId: city?.id || null,
                            serviceTypeId: serviceTypeRecord.id,
                            vehicleCategoryId: category.id,
                        }).catch(() => null);
                        const resolvedAdvancePayment = basePricingRes?.status && basePricingRes?.data?.pricingRule?.pricingConfig?.advancePayment
                            ? basePricingRes.data.pricingRule.pricingConfig.advancePayment
                            : { isEnabled: false };

                        rule = {
                            pricingRuleId: `route_${routeRecord.id}_${category.id}`,
                            pricingRuleName: `Route: ${routeRecord.originCity?.name || 'Origin'} to ${routeRecord.destinationCity?.name || 'Destination'}`,
                            pricingKey: 'ROUTE_FIXED_FARE',
                            pricingScope: 'ROUTE',
                            version: 1,
                            pricingConfig: {
                                baseFare: routeFixedFare,
                                advancePayment: resolvedAdvancePayment,
                            },
                            serviceType: { code: 'OUTSTATION' },
                        };
                    }
                }

                if (!rule) {
                    const packageId = bookingType === 'RENTAL' ? (serviceDetails.packageId || serviceDetails.package_id || serviceDetails.pricingRuleId) : null;

                    const pricingRes = await resolveApplicablePricingRule({
                        merchantId,
                        countryId: country?.countryId || country?.id || null,
                        stateId: state?.id || null,
                        cityId: city?.id || null,
                        serviceTypeId: serviceTypeRecord.id,
                        vehicleCategoryId: category.id,
                        pricingRuleId: packageId,
                    });

                    if (!pricingRes.status || !pricingRes.data?.pricingRule) {
                        return null;
                    }

                    rule = pricingRes.data.pricingRule;
                    pricingResScope = pricingRes.data.scope;
                }

                if (serviceCode === 'LOCAL') {
                    const maxKmLimit = rule.pricingConfig?.maxKmLimit !== undefined && rule.pricingConfig?.maxKmLimit !== null
                        ? Number(rule.pricingConfig.maxKmLimit)
                        : null;

                    if (maxKmLimit !== null && !Number.isNaN(maxKmLimit) && maxKmLimit > 0 && effectiveDistance >= maxKmLimit) {
                        return {
                            _isLimitExceeded: true,
                            maxKmLimit,
                            categoryName: category.name,
                            vehicleCategoryId: category.id,
                        };
                    }
                }

                const pricingBreakdown = isRouteFareApplied
                    ? {
                        serviceCode: 'OUTSTATION',
                        subtotal: routeFixedFare,
                        baseFare: routeFixedFare,
                        distanceCharge: routeFixedFare,
                        timeCharge: 0,
                        waitingCharge: 0,
                        driverAllowance: 0,
                        haltCharge: 0,
                        nightCharge: 0,
                        peakHourCharge: 0,
                        weatherCharge: 0,
                        freeTime: 0,
                        fare: routeFixedFare,
                        minimumFare: 0,
                        discount: 0,
                        appliedRewardCoins: 0,
                        rewardDiscount: 0,
                        taxableAmount: routeFixedFare,
                        taxPercentage: 0,
                        taxAmount: 0,
                        platformFee: 0,
                        platformFeeGst: 0,
                        advanceAmount: toRound2(routeFixedFare * 0.5),
                        tripFare: routeFixedFare,
                        previousCancellationFee: 0,
                        estimatedFare: routeFixedFare,
                        finalFare: routeFixedFare,
                        isRouteFare: true,
                    }
                    : calculatePricingBreakdownFromRule({
                        pricingRule: rule,
                        distanceKm: effectiveDistance,
                        durationMin: effectiveDuration,
                        tripMode,
                    });

                const subtotal = toRound2(pricingBreakdown.subtotal || 0);

                let discount = 0;
                let appliedPromo = null;

                if (resolvedPromo) {
                    const applicability = validatePromoApplicability({
                        promoCode: resolvedPromo.record,
                        serviceTypeId: serviceTypeRecord.id,
                        bookingStateId: state?.id || null,
                        bookingCityId: city?.id || null,
                        orderAmount: subtotal,
                        usedCount: resolvedPromo.record._count?.usages || 0,
                        usedByPassengerCount: resolvedPromo.passengerUsageCount,
                    });

                    if (applicability.valid) {
                        discount = calculatePromoDiscount({
                            promoCode: resolvedPromo.record,
                            amount: subtotal,
                        });
                        appliedPromo = {
                            id: resolvedPromo.record.id,
                            code: resolvedPromo.record.code,
                            title: resolvedPromo.record.title || null,
                            discountType: resolvedPromo.record.discountType,
                            discountValue: promoToNumber(resolvedPromo.record.discountValue),
                            maxDiscountAmount: promoToNumber(resolvedPromo.record.maxDiscountAmount),
                            discountAmount: discount,
                            isCoupon: false,
                        };
                    }
                } else if (resolvedCoupon) {
                    discount = toRound2(Math.min(subtotal, promoToNumber(resolvedCoupon.discountValue)));
                    appliedPromo = {
                        id: resolvedCoupon.id,
                        couponId: resolvedCoupon.id,
                        code: resolvedCoupon.couponCode,
                        title: resolvedCoupon.title || null,
                        discountType: 'FIXED',
                        discountValue: promoToNumber(resolvedCoupon.discountValue),
                        maxDiscountAmount: promoToNumber(resolvedCoupon.discountValue),
                        discountAmount: discount,
                        isCoupon: true,
                    };
                }

                let appliedRewardCoins = 0;
                let rewardDiscount = 0;

                if (canRedeemRewards && userRewardCoins > 0 && userId) {
                    const rewardCalc = await calculateRewardRedemption({
                        userId,
                        requestedCoins: userRewardCoins,
                        bookingSubtotal: subtotal,
                        promoDiscount: discount,
                        merchantId,
                    }).catch(() => null);

                    if (rewardCalc?.status && rewardCalc.data?.allowedCoins > 0) {
                        appliedRewardCoins = Number(rewardCalc.data.allowedCoins || 0);
                        rewardDiscount = Number(rewardCalc.data.rewardDiscountAmount || 0);
                    }
                }

                const taxableAmount = Math.max(subtotal - discount - rewardDiscount, 0);
                const taxPercentage = isGSTApplicable && merchantGstPercentage > 0 ? merchantGstPercentage : 0;
                const taxAmount = taxPercentage > 0 ? toRound2((taxableAmount * taxPercentage) / 100) : 0;
                const finalFare = toRound2(Math.max(0, taxableAmount + taxAmount + platformFee + platformFeeGst));

                const isScheduled = resolveIsScheduledBooking({ common, serviceDetails });
                const advanceRequirement = calculateRequiredAdvancePayment({
                    advancePaymentRule: rule.pricingConfig?.advancePayment,
                    finalFare,
                    isScheduled,
                });

                const advanceAmountCalculated = ['RENTAL', 'OUTSTATION', 'AIRPORT'].includes(bookingType) && advanceRequirement.isAdvanceRequired
                    ? advanceRequirement.requiredAdvanceAmount
                    : 0;

                let resolvedVehicleModel = category.vehicleModel || null;
                if (!resolvedVehicleModel) {
                    const modelsFound = new Set();

                    const merchantVehicles = await prisma.vehicle.findMany({
                        where: {
                            isActive: true,
                            ...(merchantId ? { merchantId } : {}),
                            OR: [
                                { vehicleCategoryId: category.id },
                                { vehicleCategory: { name: { equals: category.name, mode: 'insensitive' } } },
                            ],
                            vehicleModel: { not: null },
                        },
                        select: { vehicleModel: true },
                        distinct: ['vehicleModel'],
                        take: 5,
                    }).catch(() => []);

                    for (const v of merchantVehicles) {
                        if (v.vehicleModel && v.vehicleModel.trim()) {
                            modelsFound.add(v.vehicleModel.trim());
                        }
                    }

                    if (modelsFound.size === 0) {
                        const driverVehicles = await prisma.driverVehicle.findMany({
                            where: {
                                vehicleCategoryId: category.id,
                                modelName: { not: null },
                            },
                            select: { modelName: true, brandName: true },
                            distinct: ['modelName'],
                            take: 5,
                        }).catch(() => []);

                        for (const dv of driverVehicles) {
                            const name = [dv.brandName, dv.modelName].filter(Boolean).join(' ').trim();
                            if (name) modelsFound.add(name);
                        }
                    }

                    if (modelsFound.size > 0) {
                        resolvedVehicleModel = Array.from(modelsFound).join(', ');
                    }
                }

                const tripFare = finalFare;
                const finalFareWithPendingFee = toRound2(tripFare + totalPendingFee);
                const { etaMins, availableDriversCount } = computeCategoryEtaAndAvailability(
                    category,
                    vCatCtx,
                    nearbyEligibleDrivers,
                );

                return {
                    vehicleCategoryId: category.id,
                    categoryName: category.name,
                    vehicleModel: resolvedVehicleModel || null,
                    appliedRewardCoins,
                    rewardDiscount: toRound2(rewardDiscount),
                    image: category.vehicleImage || category.vehicleIcon || category.imageUrl || category.iconUrl || category.image || null,
                    vehicleImage: category.vehicleImage || null,
                    vehicleIcon: category.vehicleIcon || null,
                    capacity: category.seatingCapacity || category.capacity || 4,
                    resolvedPricing: {
                        pricingRuleId: rule.pricingRuleId,
                        pricingKey: rule.pricingKey,
                        pricingScope: pricingResScope,
                        pricingRuleName: rule.pricingRuleName || null,
                        pricingVersion: rule.version,
                        pricingConfig: rule.pricingConfig,
                    },
                    fareBreakdown: {
                        ...pricingBreakdown,
                        fare: toRound2(pricingBreakdown.baseFare || 0),
                        baseFare: toRound2(pricingBreakdown.baseFare || 0),
                        distanceCharge: toRound2(pricingBreakdown.distanceCharge || 0),
                        timeCharge: toRound2(pricingBreakdown.timeCharge || 0),
                        waitingCharge: toRound2(pricingBreakdown.waitingCharge || 0),
                        minimumFare: toRound2(pricingBreakdown.minimumFare || 0),
                        subtotal: toRound2(subtotal),
                        discount: toRound2(discount),
                        appliedRewardCoins,
                        rewardDiscount: toRound2(rewardDiscount),
                        taxableAmount: toRound2(taxableAmount),
                        taxPercentage: toRound2(taxPercentage),
                        taxAmount: toRound2(taxAmount),
                        platformFee: toRound2(platformFee),
                        platformFeeGst: toRound2(platformFeeGst),
                        advanceAmount: toRound2(advanceAmountCalculated),
                        tripFare: toRound2(tripFare),
                        previousCancellationFee: toRound2(totalPendingFee),
                        estimatedFare: toRound2(finalFareWithPendingFee),
                        finalFare: toRound2(finalFareWithPendingFee),
                        revenue: {
                            platformFee: toRound2(platformFee),
                            gstOnPlatformFee: platformFeeConfig.gstOnPlatformFee,
                            platformFeeGst: toRound2(platformFeeGst),
                        },
                    },
                    appliedPromo,
                    advancePaymentRequirement: ['RENTAL', 'OUTSTATION', 'AIRPORT'].includes(bookingType) ? {
                        isAdvanceRequired: advanceRequirement.isAdvanceRequired,
                        bookingMode: advanceRequirement.ruleApplied?.mode || (isScheduled ? 'SCHEDULE' : 'BOOK_NOW'),
                        calculationType: advanceRequirement.ruleApplied?.type || 'FIXED',
                        configuredValue: advanceRequirement.ruleApplied?.value || 0,
                        requiredAdvanceAmount: advanceRequirement.requiredAdvanceAmount,
                        remainingAmount: advanceRequirement.remainingAmount,
                    } : null,
                    etaMins,
                    availableDriversCount,
                };
            }),
        );

        const exceededLimits = pricedCategories.filter((c) => c?._isLimitExceeded);
        const availableCategories = pricedCategories.filter((c) => Boolean(c) && !c._isLimitExceeded);

        if (!availableCategories.length) {
            if (exceededLimits.length > 0) {
                if (requestedCategoryId) {
                    const matchedLimit = exceededLimits.find((e) => e.vehicleCategoryId === requestedCategoryId)?.maxKmLimit || exceededLimits[0].maxKmLimit;
                    return returnFormatter(
                        false,
                        formatLocalRideMaxKmMessage(effectiveDistance, matchedLimit),
                        {
                            distance: effectiveDistance,
                            maxKmLimit: matchedLimit,
                            bookingType,
                        }
                    );
                }
                const minLimit = Math.min(...exceededLimits.map((e) => e.maxKmLimit));
                return returnFormatter(
                    false,
                    formatLocalRideMaxKmMessage(effectiveDistance, minLimit),
                    {
                        distance: effectiveDistance,
                        maxKmLimit: minLimit,
                        bookingType,
                    }
                );
            }

            if (requestedCategoryId) {
                return returnFormatter(false, 'No active pricing rules found for the requested vehicle category at this location', []);
            }
            const vehiclePayload = {
                pickupLat,
                pickupLng,
                dropLat,
                dropLng,
                serviceType: serviceCode,
                bookingType: 'NORMAL',
            };
            const estimateResult = await getAvailableCabHelper(vehiclePayload, merchantId);
            if (estimateResult.status) {
                return estimateResult;
            }
            return returnFormatter(false, 'No cabs available with active pricing rules for this location', []);
        }

        return returnFormatter(true, 'Fare estimates and ETAs fetched successfully based on merchant pricing rules', {
            userRewardCoins,
            locationContext: {
                countryId: country?.id || null,
                countryName: country?.name || geoData?.country || 'India',
                currencySymbol: country?.currencySymbol || '₹',
                stateId: state?.id || null,
                stateName: state?.name || geoData?.state || null,
                cityId: city?.id || null,
                cityName: city?.name || geoData?.city || null,
            },
            hasStops: formattedStops.length > 0,
            stopsCount: formattedStops.length,
            stops: formattedStops,
            route: {
                ...(routeRecord ? {
                    routeId: routeRecord.id,
                    routeName: `${routeRecord.originCity?.name || 'Origin'} to ${routeRecord.destinationCity?.name || 'Destination'}`,
                    originCity: routeRecord.originCity?.name || null,
                    destinationCity: routeRecord.destinationCity?.name || null,
                    isRouteFare: true,
                } : {}),
                distanceKm: toRound2(effectiveDistance),
                durationMins: Math.round(effectiveDuration),
                tripMode,
                hasStops: formattedStops.length > 0,
                stopsCount: formattedStops.length,
                stops: formattedStops,
            },
            outstandingCancellationFee: toRound2(totalPendingFee),
            cancellationFeeNote: totalPendingFee > 0 ? `Includes ₹${toRound2(totalPendingFee).toFixed(2)} pending cancellation charges from previous ride` : null,
            categories: availableCategories,
        });
    } catch (error) {
        console.error('searchRideHelper error:', error);
        return returnFormatter(false, 'Failed to fetch search ride estimates', error?.message || error);
    }
};

/**
 * Helper to calculate Local Ride Fare Estimate based on merchant pricing rules
 */
export const calculateLocalRideFareEstimate = async ({
    pickupLocation,
    dropLocation,
    stops = [],
    vehicleCategoryId,
    merchantId = null,
    pricingRuleId = null,
    promoCode = null,
    userId = null,
    tipAmount = 0,
    useCoins = true,
}) => {
    const pickupLat = pickupLocation?.latitude;
    const pickupLng = pickupLocation?.longitude;
    const dropLat = dropLocation?.latitude || pickupLat;
    const dropLng = dropLocation?.longitude || pickupLng;

    const validStops = Array.isArray(stops)
        ? stops
            .filter((s) => s && s.latitude && s.longitude)
            .map((s, idx) => ({
                address: s.address || `Stop ${idx + 1}`,
                latitude: Number(s.latitude),
                longitude: Number(s.longitude),
                stopOrder: s.stopOrder || s.order || idx + 1,
            }))
            .sort((a, b) => a.stopOrder - b.stopOrder)
            .slice(0, 3)
        : [];

    const waypoints = validStops.map((s) => ({
        latitude: s.latitude,
        longitude: s.longitude,
    }));

    let distance = 0;
    let duration = 0;
    if (pickupLat && pickupLng && dropLat && dropLng) {
        try {
            const routeData = await getGoogleDrivingDistanceAndDuration(
                { latitude: pickupLat, longitude: pickupLng },
                { latitude: dropLat, longitude: dropLng },
                merchantId,
                waypoints
            );
            distance = Number(routeData?.distance || 0);
            duration = Number(routeData?.duration || 0);
        } catch {
            const points = [
                { latitude: pickupLat, longitude: pickupLng },
                ...waypoints,
                { latitude: dropLat, longitude: dropLng },
            ];

            let totalHdist = 0;
            for (let i = 0; i < points.length - 1; i++) {
                totalHdist += haversineDistance(points[i], points[i + 1]);
            }
            distance = Math.round(totalHdist * 100) / 100;
            duration = Math.max(15, Math.round(distance * 2) + validStops.length * 3);
        }
    }
    if (!distance) distance = 10;
    if (!duration) duration = 30;

    const geoData = await getReverseGeocode(pickupLat, pickupLng);
    let state = null;
    let city = null;
    const stateName = geoData?.stateName || geoData?.state;
    const cityName = geoData?.cityName || geoData?.city;

    if (stateName) {
        state = await prisma.state.findFirst({
            where: { name: { contains: stateName, mode: 'insensitive' } },
        });
    }
    if (cityName && state) {
        city = await prisma.city.findFirst({
            where: { name: { contains: cityName, mode: 'insensitive' }, stateId: state.id },
        });
    }

    if (!city && pickupLat && pickupLng) {
        const activeCities = await prisma.city.findMany({
            where: { isActive: true },
            include: { state: true },
        });

        let minDistance = Infinity;
        let closestCity = null;

        for (const c of activeCities) {
            if (c.latitude !== null && c.longitude !== null) {
                const dist = haversineDistance(
                    { latitude: pickupLat, longitude: pickupLng },
                    { latitude: Number(c.latitude), longitude: Number(c.longitude) },
                );
                if (dist < minDistance) {
                    minDistance = dist;
                    closestCity = c;
                }
            }
        }

        if (closestCity) {
            city = closestCity;
            state = state || closestCity.state || null;
        }
    }

    const country = (await prisma.countryDirectory.findFirst({ where: { isActive: true } })) || (await prisma.countryDirectory.findFirst());
    const serviceTypeRecord = await getUserServiceTypeByCode('LOCAL');

    let pricingRule = null;
    let pricingScope = null;
    let pricingVersion = null;

    if (serviceTypeRecord && vehicleCategoryId) {
        const pricingRes = await resolveApplicablePricingRule({
            merchantId,
            countryId: country?.countryId || country?.id || null,
            stateId: state?.id || null,
            cityId: city?.id || null,
            serviceTypeId: serviceTypeRecord.id,
            vehicleCategoryId,
            pricingRuleId: pricingRuleId || null,
        });

        if (pricingRes?.status && pricingRes.data?.pricingRule) {
            pricingRule = pricingRes.data.pricingRule;
            pricingScope = pricingRes.data.scope;
            pricingVersion = pricingRule.version;

            const maxKmLimit = pricingRule.pricingConfig?.maxKmLimit !== undefined && pricingRule.pricingConfig?.maxKmLimit !== null
                ? Number(pricingRule.pricingConfig.maxKmLimit)
                : null;

            if (maxKmLimit !== null && !Number.isNaN(maxKmLimit) && maxKmLimit > 0 && distance >= maxKmLimit) {
                return {
                    status: false,
                    isLimitExceeded: true,
                    distance,
                    maxKmLimit,
                    message: formatLocalRideMaxKmMessage(distance, maxKmLimit),
                };
            }
        }
    }

    let pricingBreakdown = null;
    let subtotal = 0;

    if (pricingRule) {
        pricingBreakdown = calculatePricingBreakdownFromRule({
            pricingRule,
            distanceKm: distance,
            durationMin: duration,
            tripDays: 1,
            tripMode: 'ONE_WAY',
        });
        subtotal = Number(pricingBreakdown.subtotal || 0);
    } else {
        subtotal = 100;
    }

    let discount = 0;
    let resolvedPromoId = null;

    if (promoCode && merchantId) {
        const promoExpiryThreshold = getExpiryLookupThreshold();
        const promoRecord = await prisma.promoCode.findFirst({
            where: {
                merchantId,
                isEnabled: true,
                expiryDate: { gte: promoExpiryThreshold },
                OR: [
                    { id: promoCode },
                    { code: { equals: promoCode, mode: 'insensitive' } },
                ],
            },
            include: { _count: { select: { usages: true } } },
        });

        if (promoRecord) {
            const passengerUsageCount = userId
                ? await prisma.adminPromoUsage.count({
                    where: { promoCodeId: promoRecord.id, passengerId: userId },
                })
                : 0;

            const applicability = validatePromoApplicability({
                promoCode: promoRecord,
                serviceTypeId: serviceTypeRecord?.id,
                bookingStateId: state?.id || null,
                bookingCityId: city?.id || null,
                orderAmount: subtotal,
                usedCount: promoRecord._count?.usages || 0,
                usedByPassengerCount: passengerUsageCount,
            });

            if (applicability.valid) {
                discount = calculatePromoDiscount({ promoCode: promoRecord, amount: subtotal });
                resolvedPromoId = promoRecord.id;
            }
        } else {
            const rawCouponRecord = await prisma.coupon.findFirst({
                where: {
                    merchantId,
                    isUsed: false,
                    expiryDate: { gte: promoExpiryThreshold },
                    OR: [
                        { id: promoCode },
                        { couponCode: { equals: promoCode, mode: 'insensitive' } },
                    ],
                    ...(userId ? { passengerId: userId } : {}),
                },
            });
            const couponRecord = rawCouponRecord && !isExpiryDateExpired(rawCouponRecord.expiryDate) ? rawCouponRecord : null;

            if (couponRecord) {
                discount = toRound2(Math.min(subtotal, promoToNumber(couponRecord.discountValue)));
                resolvedPromoId = couponRecord.id;
            }
        }
    }

    let merchantSetting = null;
    if (merchantId) {
        merchantSetting = await prisma.merchantSetting.findUnique({
            where: { merchantId },
            select: { isGSTApplicable: true, gstPercentage: true },
        }).catch(() => null);
    }

    const platformFeeConfig = await resolveActivePlatformFeeConfig();
    const platformFee = platformFeeConfig.isActive && platformFeeConfig.platformFee > 0
        ? toRound2(platformFeeConfig.platformFee)
        : 0;
    const platformFeeGst = platformFee > 0 && platformFeeConfig.gstOnPlatformFee > 0
        ? toRound2((platformFee * platformFeeConfig.gstOnPlatformFee) / 100)
        : 0;

    let appliedRewardCoins = 0;
    let rewardDiscount = 0;

    if (userId && useCoins !== false && merchantId) {
        const userRecord = await prisma.user.findUnique({
            where: { uid: userId },
            select: { rewardCoins: true },
        }).catch(() => null);

        const userCoins = Number(userRecord?.rewardCoins || 0);
        if (userCoins > 0) {
            const rewardCalc = await calculateRewardRedemption({
                userId,
                requestedCoins: userCoins,
                bookingSubtotal: subtotal,
                promoDiscount: discount,
                merchantId,
            }).catch(() => null);

            if (rewardCalc?.status && rewardCalc.data?.allowedCoins > 0) {
                appliedRewardCoins = Number(rewardCalc.data.allowedCoins || 0);
                rewardDiscount = Number(rewardCalc.data.rewardDiscountAmount || 0);
            }
        }
    }

    const isGSTApplicable = Boolean(merchantSetting?.isGSTApplicable);
    const gstRate = isGSTApplicable && Number(merchantSetting?.gstPercentage || 0) > 0 ? Number(merchantSetting.gstPercentage) : 0;
    const taxableAmount = Math.max(subtotal - discount - rewardDiscount, 0);
    const taxAmount = gstRate > 0 ? toRound2((taxableAmount * gstRate) / 100) : 0;
    const tip = Number(tipAmount || 0);
    const finalFare = toRound2(Math.max(0, taxableAmount + taxAmount + tip + platformFee + platformFeeGst));

    const fareBreakdownSnapshot = {
        ...(pricingBreakdown || {}),
        baseFare: toRound2(pricingBreakdown?.baseFare ?? 0),
        distanceCharge: toRound2(pricingBreakdown?.distanceCharge || 0),
        timeCharge: toRound2(pricingBreakdown?.timeCharge || 0),
        waitingCharge: toRound2(pricingBreakdown?.waitingCharge || 0),
        subtotal: toRound2(subtotal),
        discount: toRound2(discount),
        appliedRewardCoins,
        rewardDiscount: toRound2(rewardDiscount),
        taxableAmount: toRound2(taxableAmount),
        taxPercentage: gstRate,
        taxAmount,
        platformFee,
        platformFeeGst,
        tipAmount: tip,
        finalFare,
        distanceKm: toRound2(distance),
        estimatedDistanceKm: toRound2(distance),
        durationMin: Math.round(duration),
        estimatedDuration: Math.round(duration),
        pricingRule: pricingRule ? {
            pricingRuleId: pricingRule.pricingRuleId,
            pricingKey: pricingRule.pricingKey,
            version: pricingRule.version,
            pricingConfig: pricingRule.pricingConfig,
        } : null,
        revenue: {
            platformFee,
            gstOnPlatformFee: platformFeeConfig.gstOnPlatformFee,
            platformFeeGst,
        },
    };

    return {
        distance: toRound2(distance),
        duration: Math.round(duration),
        subtotal: toRound2(subtotal),
        discount: toRound2(discount),
        appliedRewardCoins,
        rewardDiscount: toRound2(rewardDiscount),
        taxAmount: toRound2(taxAmount),
        gstRate: toRound2(gstRate),
        platformFee: toRound2(platformFee),
        platformFeeGst: toRound2(platformFeeGst),
        finalFare: toRound2(finalFare),
        pricingRule,
        pricingScope,
        pricingVersion,
        resolvedPromoId,
        fareBreakdownSnapshot,
    };
};

const resolveIsScheduledBooking = ({ common = {}, serviceDetails = {}, body = {} } = {}) => {
    const modeRaw = common.bookingMode || serviceDetails.bookingMode || body?.bookingMode || null;
    const normalizedMode = modeRaw ? String(modeRaw).trim().toUpperCase() : null;
    if (normalizedMode === 'BOOK_NOW') {
        return false;
    }
    if (normalizedMode === 'SCHEDULE') {
        return true;
    }
    return Boolean(
        common.isScheduled ||
        common.scheduledAt ||
        serviceDetails.departureDate ||
        serviceDetails.scheduledDate
    );
};

/**
 * 4. UNIFIED BOOKING CREATION HELPER
 */
export const createUnifiedBookingHelper = async (user, body, merchantId = null) => {
    const validation = unifiedBookingPayloadSchema.safeParse(body);
    if (!validation.success) {
        return returnFormatter(
            false,
            validation.error.issues?.[0]?.message || 'Invalid booking payload',
            validation.error.issues,
        );
    }

    const {
        common,
        serviceDetails = {},
        contactDetails = {},
        bookedFor,
        bookedForName,
        bookedForPhone,
        bookedForEmail,
    } = validation.data;

    const resolvedBookedFor = (common.bookedFor && common.bookedFor !== 'SELF')
        ? common.bookedFor
        : (bookedFor && bookedFor !== 'SELF'
            ? bookedFor
            : (contactDetails.fullName || contactDetails.phone ? 'OTHER' : (common.bookedFor || 'SELF')));

    const resolvedBookedForName = common.bookedForName || bookedForName || contactDetails.fullName || serviceDetails.bookedForName || null;
    const resolvedBookedForPhone = common.bookedForPhone || bookedForPhone || contactDetails.phone || serviceDetails.bookedForPhone || null;
    const resolvedBookedForEmail = common.bookedForEmail || bookedForEmail || contactDetails.email || serviceDetails.bookedForEmail || null;
    const resolvedCompletePickupAddress = common.completePickupAddress || contactDetails.completeAddress || null;

    common.bookedFor = resolvedBookedFor;
    common.bookedForName = resolvedBookedForName;
    common.bookedForPhone = resolvedBookedForPhone;
    common.bookedForEmail = resolvedBookedForEmail;
    if (resolvedCompletePickupAddress) common.completePickupAddress = resolvedCompletePickupAddress;
    const bookingType = String(common.bookingType).toUpperCase();

    let advanceAmount = Number(common.advanceAmount || 0);
    let advancePaymentInfo = null;
    let isAdvancePaymentPending = false;

    const isScheduledBooking = resolveIsScheduledBooking({ common, serviceDetails, body });

    if (['RENTAL', 'OUTSTATION', 'AIRPORT'].includes(bookingType)) {
        const isScheduled = isScheduledBooking;
        const serviceCode = bookingType;
        const serviceTypeRecord = await getUserServiceTypeByCode(serviceCode);

        if (serviceTypeRecord && common.vehicleCategoryId) {
            let rule = null;
            let isRouteFareApplied = false;
            let routeFixedFare = 0;
            const resolvedRouteId = common.routeId || serviceDetails.routeId || validation.data?.routeId || null;

            if (bookingType === 'OUTSTATION' && resolvedRouteId) {
                const routeRecord = await prisma.intercityRoute.findFirst({
                    where: {
                        id: resolvedRouteId,
                        status: 'ACTIVE',
                        ...(merchantId ? { merchantId } : {}),
                    },
                    include: { fares: true, originCity: true, destinationCity: true },
                });
                if (routeRecord?.fares?.length > 0) {
                    const tripMode = common.tripMode || serviceDetails.tripMode || serviceDetails.tripType || validation.data?.tripMode || body?.tripMode || 'ONE_WAY';
                    const isRoundTrip = String(tripMode).toUpperCase() === 'ROUND_TRIP';
                    const vCatCtx = await resolveVehicleCategoryContext(common.vehicleCategoryId);
                    const matchedFare = routeRecord.fares.find((f) =>
                        f.vehicleCategoryId === common.vehicleCategoryId ||
                        (vCatCtx?.vehicleCategoryId && f.vehicleCategoryId === vCatCtx.vehicleCategoryId) ||
                        (vCatCtx?.legacyVehicleCategoryId && f.vehicleCategoryId === vCatCtx.legacyVehicleCategoryId) ||
                        f.categoryName.toLowerCase().trim() === String(common.vehicleCategoryId).toLowerCase().trim() ||
                        (vCatCtx?.vehicleCategory?.name && f.categoryName.toLowerCase().trim() === vCatCtx.vehicleCategory.name.toLowerCase().trim())
                    );
                    if (matchedFare) {
                        isRouteFareApplied = true;
                        routeFixedFare = isRoundTrip ? Number(matchedFare.roundTripPrice) : Number(matchedFare.oneWayPrice);
                        const basePricingRes = await resolveApplicablePricingRule({
                            merchantId,
                            stateId: serviceDetails.stateId || null,
                            cityId: serviceDetails.cityId || null,
                            serviceTypeId: serviceTypeRecord.id,
                            vehicleCategoryId: common.vehicleCategoryId,
                        }).catch(() => null);
                        const resolvedAdvancePayment = basePricingRes?.status && basePricingRes?.data?.pricingRule?.pricingConfig?.advancePayment
                            ? basePricingRes.data.pricingRule.pricingConfig.advancePayment
                            : { isEnabled: false };

                        rule = {
                            pricingRuleId: `route_${routeRecord.id}_${common.vehicleCategoryId}`,
                            pricingRuleName: `Route: ${routeRecord.originCity?.name} to ${routeRecord.destinationCity?.name}`,
                            pricingKey: 'ROUTE_FIXED_FARE',
                            version: 1,
                            pricingConfig: {
                                baseFare: routeFixedFare,
                                advancePayment: resolvedAdvancePayment,
                            },
                            serviceType: { code: 'OUTSTATION' },
                        };
                    }
                }
            }

            if (!rule) {
                const pricingRes = await resolveApplicablePricingRule({
                    merchantId,
                    stateId: serviceDetails.stateId || null,
                    cityId: serviceDetails.cityId || null,
                    serviceTypeId: serviceTypeRecord.id,
                    vehicleCategoryId: common.vehicleCategoryId,
                    pricingRuleId: serviceDetails.packageId || serviceDetails.package_id || serviceDetails.pricingRuleId || null,
                });

                if (pricingRes.status && pricingRes.data?.pricingRule) {
                    rule = pricingRes.data.pricingRule;
                }
            }

            if (rule) {
                const tripMode = common.tripMode || serviceDetails.tripMode || serviceDetails.tripType || validation.data?.tripMode || body?.tripMode || 'ONE_WAY';
                const isRoundTrip = bookingType === 'OUTSTATION' && String(tripMode).toUpperCase() === 'ROUND_TRIP';

                let pricingBreakdown;
                if (isRouteFareApplied) {
                    pricingBreakdown = {
                        baseFare: routeFixedFare,
                        distanceCharge: routeFixedFare,
                        timeCharge: 0,
                        waitingCharge: 0,
                        driverAllowance: 0,
                        subtotal: routeFixedFare,
                        totalFare: routeFixedFare,
                        isRouteFare: true,
                    };
                } else {
                    let estimatedDistance = Number(serviceDetails.distanceKm || serviceDetails.kms || 0);
                    let estimatedDuration = Number((serviceDetails.hours || 0) * 60);

                    if ((!estimatedDistance || !estimatedDuration) && common.pickupLocation && common.dropLocation) {
                        try {
                            const routeData = await getGoogleDrivingDistanceAndDuration(
                                common.pickupLocation,
                                common.dropLocation,
                                merchantId,
                            );
                            if (!estimatedDistance) estimatedDistance = Number(routeData?.distance || 0);
                            if (!estimatedDuration) estimatedDuration = Number(routeData?.duration || 0);
                        } catch {
                            if (!estimatedDistance) {
                                estimatedDistance = haversineDistance(
                                    { latitude: common.pickupLocation.latitude, longitude: common.pickupLocation.longitude },
                                    { latitude: common.dropLocation.latitude, longitude: common.dropLocation.longitude }
                                );
                            }
                            if (!estimatedDuration) {
                                estimatedDuration = Math.max(15, Math.round(estimatedDistance * 2));
                            }
                        }
                    }

                    if (!estimatedDistance) estimatedDistance = 10;
                    if (!estimatedDuration) estimatedDuration = 60;

                    const calcDistance = isRoundTrip ? estimatedDistance * 2 : estimatedDistance;
                    const calcDuration = isRoundTrip ? estimatedDuration * 2 : estimatedDuration;

                    pricingBreakdown = calculatePricingBreakdownFromRule({
                        pricingRule: rule,
                        distanceKm: calcDistance,
                        durationMin: calcDuration,
                        tripMode,
                    });
                }

                let merchantSetting = null;
                if (merchantId) {
                    merchantSetting = await prisma.merchantSetting.findUnique({
                        where: { merchantId },
                        select: { isGSTApplicable: true, gstPercentage: true },
                    }).catch(() => null);
                }
                const isGSTApplicable = Boolean(merchantSetting?.isGSTApplicable);
                const gstRate = isGSTApplicable && Number(merchantSetting?.gstPercentage || 0) > 0 ? Number(merchantSetting.gstPercentage) : 0;

                const platformFeeConfig = await resolveActivePlatformFeeConfig();
                const platformFee = platformFeeConfig.isActive && platformFeeConfig.platformFee > 0
                    ? toRound2(platformFeeConfig.platformFee)
                    : 0;
                const platformFeeGst = platformFee > 0 && platformFeeConfig.gstOnPlatformFee > 0
                    ? toRound2((platformFee * platformFeeConfig.gstOnPlatformFee) / 100)
                    : 0;

                const subtotal = toRound2(pricingBreakdown.subtotal || 0);
                const taxPercentage = gstRate;
                const taxAmount = gstRate > 0 ? toRound2((subtotal * gstRate) / 100) : 0;
                const finalFare = toRound2(subtotal + taxAmount + platformFee + platformFeeGst);

                const advanceRequirement = calculateRequiredAdvancePayment({
                    advancePaymentRule: rule.pricingConfig?.advancePayment,
                    finalFare,
                    isScheduled,
                });

                if (advanceRequirement.isAdvanceRequired) {
                    if (!advanceAmount || advanceAmount <= 0) {
                        advanceAmount = advanceRequirement.requiredAdvanceAmount;
                    }

                    if (advanceAmount < advanceRequirement.requiredAdvanceAmount) {
                        return returnFormatter(
                            false,
                            `Advance payment of at least ₹${advanceRequirement.requiredAdvanceAmount} is required for this booking. Provided: ₹${advanceAmount}.`,
                            { requiredAdvanceAmount: advanceRequirement.requiredAdvanceAmount, providedAdvanceAmount: advanceAmount },
                        );
                    }

                    const method = String(common.advancePaymentMethod || (common.paymentMethod !== 'CASH' ? common.paymentMethod : 'ONLINE') || 'ONLINE').toUpperCase();
                    const status = String(common.advancePaymentStatus || '').toUpperCase();

                    if (status !== 'PAID') {
                        isAdvancePaymentPending = true;
                    }
                }
            }
        }

        const advancePaymentMethod = common.advancePaymentMethod || (isAdvancePaymentPending ? 'ONLINE' : (common.paymentMethod || 'CASH'));
        const advancePaymentStatus = isAdvancePaymentPending ? 'PENDING' : (common.advancePaymentStatus || 'PAID');

        if (advanceAmount > 0 || isAdvancePaymentPending) {
            advancePaymentInfo = {
                advanceAmount,
                advancePaymentMethod,
                advancePaymentStatus,
            };
        }
    }

    const userWithMerchant = user
        ? { ...user, merchantId: merchantId || user.merchantId || null }
        : (merchantId ? { merchantId } : null);

    let bookingResult = null;
    switch (bookingType) {
        case 'LOCAL_RIDE':
        case 'NORMAL': {
            const stops = common.stops || validation.data.stops || body.stops || [];
            const calculated = await calculateLocalRideFareEstimate({
                pickupLocation: common.pickupLocation,
                dropLocation: common.dropLocation,
                stops,
                vehicleCategoryId: common.vehicleCategoryId,
                merchantId,
                pricingRuleId: common.pricingRuleId || serviceDetails.pricingRuleId,
                promoCode: common.promoCode || common.promoCodeId,
                userId: user?.uid || user?.userId || user?.id,
                tipAmount: common.tipAmount || 0,
                useCoins: false,
            });

            if (calculated && calculated.status === false) {
                return returnFormatter(false, calculated.message, {
                    distance: calculated.distance,
                    maxKmLimit: calculated.maxKmLimit,
                });
            }

            const ridePayload = {
                tripSource: common.tripSource || 'APP',
                pickupAddress: common.pickupLocation.address,
                pickupLat: common.pickupLocation.latitude,
                pickupLng: common.pickupLocation.longitude,
                dropAddress: common.dropLocation?.address || '',
                dropLat: common.dropLocation?.latitude || 0,
                dropLng: common.dropLocation?.longitude || 0,
                stops,
                vehicleCategoryId: common.vehicleCategoryId,
                paymentMethod: common.paymentMethod,
                finalFare: calculated.finalFare,
                subtotal: calculated.subtotal,
                discount: calculated.discount,
                promoCode: common.promoCode || common.promoCodeId || undefined,
                promoCodeId: calculated.resolvedPromoId || common.promoCode || common.promoCodeId || undefined,
                tipAmount: common.tipAmount || 0,
                bookedFor: common.bookedFor || 'SELF',
                bookedForName: common.bookedForName || undefined,
                bookedForPhone: common.bookedForPhone || undefined,
                bookedForEmail: common.bookedForEmail || undefined,
                scheduledAt: common.scheduledAt || serviceDetails.scheduledDate || undefined,
                isScheduled: Boolean(common.isScheduled || common.scheduledAt || serviceDetails.scheduledDate),
                pricingRuleId: calculated.pricingRule?.pricingRuleId || undefined,
                pricingScope: calculated.pricingScope || undefined,
                pricingVersion: calculated.pricingVersion ?? undefined,
                pricingSnapshot: calculated.pricingRule ? {
                    ...calculated.pricingRule,
                    revenue: calculated.fareBreakdownSnapshot?.revenue || undefined,
                } : (calculated.fareBreakdownSnapshot?.revenue ? { revenue: calculated.fareBreakdownSnapshot.revenue } : undefined),
                fareBreakdownSnapshot: calculated.fareBreakdownSnapshot,
                estimatedDistance: calculated.distance,
                bookingDuration: calculated.duration,
                taxPercentage: calculated.gstRate,
                taxAmount: calculated.taxAmount,
                skipDispatch: true,
            };
            bookingResult = await bookRideHelper(userWithMerchant, ridePayload, merchantId);
            break;
        }

        case 'RENTAL': {
            const packageId = serviceDetails.packageId || serviceDetails.package_id || serviceDetails.pricingRuleId;
            let packageHours = serviceDetails.packageHours || serviceDetails.package_hours || serviceDetails.hours || 0;
            let packageKms = serviceDetails.packageKms || serviceDetails.package_kms || serviceDetails.kms || 0;

            if ((!packageHours || !packageKms) && packageId) {
                const ruleRecord = await prisma.pricingRule.findUnique({
                    where: { pricingRuleId: packageId },
                    select: { pricingConfig: true },
                }).catch(() => null);

                if (ruleRecord?.pricingConfig) {
                    const cfg = ruleRecord.pricingConfig;
                    if (!packageHours) packageHours = Number(cfg.fixedHours || cfg.packageHours || cfg.hours || (cfg.baseDurationMin ? cfg.baseDurationMin / 60 : 1));
                    if (!packageKms) packageKms = Number(cfg.fixedKm || cfg.packageKms || cfg.kms || cfg.baseDistanceKm || 10);
                }
            }

            let packageName = serviceDetails.packageName || serviceDetails.package_name || null;
            let packageDescription = serviceDetails.packageDescription || serviceDetails.package_description || null;

            const rentalPayload = {
                vehicleCategoryId: common.vehicleCategoryId,
                pickupLocation: common.pickupLocation,
                packageHours: packageHours || 1,
                packageKms: packageKms || 10,
                packageName: packageName || undefined,
                packageDescription: packageDescription || undefined,
                pricingRuleId: packageId || undefined,
                paymentMethod: common.paymentMethod,
                bookingMode: isScheduledBooking ? 'SCHEDULE' : 'BOOK_NOW',
                isScheduled: isScheduledBooking,
                scheduledDate: isScheduledBooking ? (common.scheduledAt || serviceDetails.scheduledDate || undefined) : undefined,
                promoCode: common.promoCode || common.promoCodeId || undefined,
                promoCodeId: common.promoCode || common.promoCodeId || undefined,
                tipAmount: common.tipAmount || 0,
                advanceAmount: advanceAmount > 0 ? advanceAmount : undefined,
                advancePaymentMethod: advancePaymentInfo?.advancePaymentMethod,
                advancePaymentStatus: advancePaymentInfo?.advancePaymentStatus,
                skipDispatch: true,
                bookedFor: common.bookedFor || 'SELF',
                bookedForName: common.bookedForName || undefined,
                bookedForPhone: common.bookedForPhone || undefined,
                bookedForEmail: common.bookedForEmail || undefined,
                routeId: common.routeId || serviceDetails.routeId || validation.data?.routeId || undefined,
            };
            bookingResult = await bookRentalRideHelper(userWithMerchant, rentalPayload, merchantId);
            break;
        }

        case 'OUTSTATION': {
            const nowIso = new Date().toISOString();
            const outstationDepartureDate = isScheduledBooking
                ? (common.scheduledAt || serviceDetails.departureDate || new Date(Date.now() + 35 * 60 * 1000).toISOString())
                : nowIso;

            const outstationPayload = {
                vehicleCategoryId: common.vehicleCategoryId,
                stateId: common.stateId || serviceDetails.stateId || undefined,
                cityId: common.cityId || serviceDetails.cityId || undefined,
                pickupLocation: common.pickupLocation,
                dropLocation: common.dropLocation,
                tripMode: serviceDetails.tripMode || serviceDetails.tripType || common.tripMode || 'ONE_WAY',
                bookingMode: isScheduledBooking ? 'SCHEDULE' : 'BOOK_NOW',
                isScheduled: isScheduledBooking,
                departureDate: outstationDepartureDate,
                paymentMethod: common.paymentMethod,
                promoCode: common.promoCode || common.promoCodeId || undefined,
                promoCodeId: common.promoCode || common.promoCodeId || undefined,
                tipAmount: common.tipAmount || 0,
                advanceAmount: advanceAmount > 0 ? advanceAmount : undefined,
                advancePaymentMethod: advancePaymentInfo?.advancePaymentMethod,
                advancePaymentStatus: advancePaymentInfo?.advancePaymentStatus,
                skipDispatch: true,
                bookedFor: common.bookedFor || 'SELF',
                bookedForName: common.bookedForName || undefined,
                bookedForPhone: common.bookedForPhone || undefined,
                bookedForEmail: common.bookedForEmail || undefined,
                routeId: common.routeId || serviceDetails.routeId || validation.data?.routeId || undefined,
            };
            bookingResult = await bookOutstationRideHelper(userWithMerchant, outstationPayload, merchantId);
            break;
        }

        case 'AIRPORT': {
            const airportPayload = {
                vehicleCategoryId: common.vehicleCategoryId,
                pickupLocation: common.pickupLocation,
                dropLocation: common.dropLocation,
                tripType: serviceDetails.tripType || 'DROP_TO_AIRPORT',
                airportId: serviceDetails.airportId || 'default-airport',
                terminal: serviceDetails.terminal || serviceDetails.terminalId || undefined,
                terminalId: serviceDetails.terminalId || serviceDetails.terminal || undefined,
                flightNumber: serviceDetails.flightNumber || undefined,
                bookingMode: isScheduledBooking ? 'SCHEDULE' : 'BOOK_NOW',
                isScheduled: isScheduledBooking,
                scheduledDate: isScheduledBooking ? (common.scheduledAt || serviceDetails.scheduledDate || new Date().toISOString()) : new Date().toISOString(),
                paymentMethod: common.paymentMethod,
                promoCode: common.promoCode || common.promoCodeId || undefined,
                promoCodeId: common.promoCode || common.promoCodeId || undefined,
                tipAmount: common.tipAmount || 0,
                advanceAmount: advanceAmount > 0 ? advanceAmount : undefined,
                advancePaymentMethod: advancePaymentInfo?.advancePaymentMethod,
                advancePaymentStatus: advancePaymentInfo?.advancePaymentStatus,
                skipDispatch: true,
                bookedFor: common.bookedFor || 'SELF',
                bookedForName: common.bookedForName || undefined,
                bookedForPhone: common.bookedForPhone || undefined,
                bookedForEmail: common.bookedForEmail || undefined,
            };
            bookingResult = await bookAirportRideHelper(userWithMerchant, airportPayload, merchantId);
            break;
        }

        case 'PARCEL': {
            const parcelPayload = {
                vehicleCategoryId: common.vehicleCategoryId,
                pickupLocation: common.pickupLocation,
                dropLocation: common.dropLocation,
                paymentMethod: common.paymentMethod,
                senderName: serviceDetails.senderName || common.bookedForName || undefined,
                senderPhone: serviceDetails.senderPhone || common.bookedForPhone || undefined,
                receiverName: serviceDetails.receiverName || undefined,
                receiverPhone: serviceDetails.receiverPhone || undefined,
                pickupHouseNo: serviceDetails.pickupHouseNo || undefined,
                dropHouseNo: serviceDetails.dropHouseNo || undefined,
                parcelCategory: serviceDetails.parcelCategory || 'SMALL_PACKAGE',
                parcelWeightText: serviceDetails.parcelWeightText || (serviceDetails.parcelWeightKg ? `${serviceDetails.parcelWeightKg} Kg` : undefined),
                parcelInstruction: serviceDetails.parcelInstruction || undefined,
                parcelValue: serviceDetails.parcelValue || 0,
                isFragile: Boolean(serviceDetails.isFragile),
                payAt: serviceDetails.payAt || 'PICKUP',
                promoCode: common.promoCode || common.promoCodeId || undefined,
                promoCodeId: common.promoCode || common.promoCodeId || undefined,
                tipAmount: common.tipAmount || 0,
                advanceAmount: advanceAmount > 0 ? advanceAmount : undefined,
                advancePaymentMethod: advancePaymentInfo?.advancePaymentMethod,
                advancePaymentStatus: advancePaymentInfo?.advancePaymentStatus,
                pickupDate: common.scheduledAt || serviceDetails.pickupDate || serviceDetails.scheduledDate || undefined,
                skipDispatch: true,
                bookedFor: common.bookedFor || 'SELF',
                bookedForName: common.bookedForName || undefined,
                bookedForPhone: common.bookedForPhone || undefined,
                bookedForEmail: common.bookedForEmail || undefined,
            };
            bookingResult = await bookParcelHelper(userWithMerchant, parcelPayload, merchantId);
            break;
        }

        default:
            return returnFormatter(false, `Unsupported booking type: ${bookingType}`, null);
    }

    // Post-process booking record in DB for Unified Booking extra fields & OTP
    if (bookingResult && bookingResult.status && bookingResult.data?.bookingId) {
        const generatedOtp = Math.floor(1000 + Math.random() * 9000).toString();
        const updateFields = { startOtp: generatedOtp };
        if (isAdvancePaymentPending) {
            updateFields.paymentStatus = 'PENDING';
            updateFields.status = 'PAYMENT_REQUIRED';
        }
        if (common.bookedFor) updateFields.bookedFor = common.bookedFor;
        if (common.bookedForName) updateFields.bookedForName = common.bookedForName;
        if (common.bookedForPhone) updateFields.bookedForPhone = common.bookedForPhone;
        if (common.bookedForEmail) updateFields.bookedForEmail = common.bookedForEmail;
        if (common.completePickupAddress) updateFields.completePickupAddress = common.completePickupAddress;
        if (common.tipAmount !== undefined) updateFields.tipAmount = common.tipAmount;

        if (merchantId) {
            const setting = await prisma.merchantSetting.findUnique({
                where: { merchantId },
                select: { isGSTApplicable: true, gstPercentage: true },
            }).catch(() => null);

            if (setting?.isGSTApplicable && Number(setting?.gstPercentage || 0) > 0) {
                const gstRate = Number(setting.gstPercentage);
                const currentBooking = await prisma.booking.findUnique({
                    where: { bookingId: bookingResult.data.bookingId },
                    select: { subtotal: true, discount: true, fare: true, finalFare: true, tipAmount: true, fareBreakdownSnapshot: true },
                });
                if (currentBooking) {
                    const currentSubtotal = Number(currentBooking.subtotal ?? currentBooking.fare ?? 0);
                    const currentDiscount = Number(currentBooking.discount ?? 0);
                    const taxable = Math.max(currentSubtotal - currentDiscount, 0);
                    const taxAmount = toRound2((taxable * gstRate) / 100);
                    const tip = Number(currentBooking.tipAmount || common.tipAmount || 0);

                    const existingSnap = typeof currentBooking.fareBreakdownSnapshot === 'object' && currentBooking.fareBreakdownSnapshot !== null
                        ? currentBooking.fareBreakdownSnapshot
                        : {};
                    const platformFeeConfig = await resolveActivePlatformFeeConfig();
                    const pFee = Number(existingSnap.platformFee ?? (platformFeeConfig.isActive ? platformFeeConfig.platformFee : 0));
                    const pFeeGst = Number(existingSnap.platformFeeGst ?? (pFee > 0 ? (pFee * platformFeeConfig.gstOnPlatformFee) / 100 : 0));
                    const newFinalFare = toRound2(taxable + taxAmount + tip + pFee + pFeeGst);

                    updateFields.taxPercentage = gstRate;
                    updateFields.taxAmount = taxAmount;
                    updateFields.finalFare = newFinalFare;

                    updateFields.fareBreakdownSnapshot = {
                        ...existingSnap,
                        subtotal: toRound2(currentSubtotal),
                        discount: toRound2(currentDiscount),
                        taxableAmount: toRound2(taxable),
                        taxPercentage: gstRate,
                        taxAmount,
                        platformFee: toRound2(pFee),
                        platformFeeGst: toRound2(pFeeGst),
                        tipAmount: toRound2(tip),
                        finalFare: newFinalFare,
                        revenue: {
                            platformFee: toRound2(pFee),
                            gstOnPlatformFee: platformFeeConfig.gstOnPlatformFee,
                            platformFeeGst: toRound2(pFeeGst),
                        },
                    };

                    if (typeof bookingResult.data === 'object' && bookingResult.data !== null) {
                        bookingResult.data.taxPercentage = gstRate;
                        bookingResult.data.taxAmount = taxAmount;
                        bookingResult.data.finalFare = newFinalFare;
                    }
                }
            }
        }

        // If passenger has pending cancellation fees from previous cancelled rides, include in final fare & settle them
        const passengerId = user?.uid || user?.userId || user?.id || bookingResult.data.passengerId || null;
        if (passengerId) {
            const { totalPendingFee, pendingBookings } = await getPassengerPendingCancellationFee(passengerId);
            if (totalPendingFee > 0) {
                const currentBooking = await prisma.booking.findUnique({
                    where: { bookingId: bookingResult.data.bookingId },
                    select: { fare: true, finalFare: true, fareBreakdownSnapshot: true },
                });
                if (currentBooking) {
                    const currentFinalFare = Number(updateFields.finalFare ?? currentBooking.finalFare ?? currentBooking.fare ?? 0);
                    const newFinalFare = toRound2(currentFinalFare + totalPendingFee);
                    updateFields.finalFare = newFinalFare;

                    const existingSnap = typeof updateFields.fareBreakdownSnapshot === 'object' && updateFields.fareBreakdownSnapshot !== null
                        ? updateFields.fareBreakdownSnapshot
                        : (typeof currentBooking.fareBreakdownSnapshot === 'object' && currentBooking.fareBreakdownSnapshot !== null
                            ? currentBooking.fareBreakdownSnapshot
                            : {});
                    updateFields.fareBreakdownSnapshot = {
                        ...existingSnap,
                        tripFare: currentFinalFare,
                        previousCancellationFee: totalPendingFee,
                        pendingCancellationBookings: pendingBookings,
                        finalFare: newFinalFare,
                    };

                    if (typeof bookingResult.data === 'object' && bookingResult.data !== null) {
                        bookingResult.data.finalFare = newFinalFare;
                        bookingResult.data.previousCancellationFee = totalPendingFee;
                    }
                }

                await settlePassengerPendingCancellationFees(
                    passengerId,
                    bookingResult.data.bookingId,
                    pendingBookings.map((b) => b.bookingId),
                );
            }
        }

        // Auto-redeem passenger reward coins by default (if useCoins !== false and user has reward coins)
        const useCoins = body?.useCoins !== false && common?.useCoins !== false && validation.data?.useCoins !== false;
        if (passengerId && useCoins) {
            const userRecord = await prisma.user.findUnique({
                where: { uid: passengerId },
                select: { rewardCoins: true },
            }).catch(() => null);

            const userCoins = Number(userRecord?.rewardCoins || 0);
            if (userCoins > 0) {
                const currentBooking = await prisma.booking.findUnique({
                    where: { bookingId: bookingResult.data.bookingId },
                    select: { subtotal: true, discount: true, fare: true, finalFare: true, tipAmount: true, fareBreakdownSnapshot: true, appliedRewardCoins: true },
                });

                if (currentBooking && (!currentBooking.appliedRewardCoins || currentBooking.appliedRewardCoins === 0)) {
                    const currentSubtotal = Number(currentBooking.subtotal ?? currentBooking.fare ?? 0);
                    const currentPromoDiscount = Number(currentBooking.discount ?? 0);

                    const rewardResult = await applyRewardRedemptionToBooking({
                        userId: passengerId,
                        bookingId: bookingResult.data.bookingId,
                        requestedCoins: userCoins,
                        bookingSubtotal: currentSubtotal,
                        promoDiscount: currentPromoDiscount,
                        tipAmount: Number(currentBooking.tipAmount || common.tipAmount || 0),
                        merchantId,
                    }).catch((err) => {
                        console.error('Auto reward redemption error on booking creation:', err);
                        return null;
                    });

                    if (rewardResult?.status && rewardResult.data?.allowedCoins > 0) {
                        const allowedCoins = Number(rewardResult.data.allowedCoins || 0);
                        const rewardDiscount = Number(rewardResult.data.rewardDiscountAmount || 0);

                        updateFields.appliedRewardCoins = allowedCoins;
                        updateFields.rewardDiscountAmount = rewardDiscount;

                        const curFinal = Number(updateFields.finalFare ?? currentBooking.finalFare ?? currentBooking.fare ?? 0);
                        const newFinal = toRound2(Math.max(0, curFinal - rewardDiscount));
                        updateFields.finalFare = newFinal;

                        if (newFinal === 0) {
                            updateFields.paymentStatus = 'PAID';
                            updateFields.cashCollectionStatus = 'SETTLED';
                        }

                        const existingSnap = typeof updateFields.fareBreakdownSnapshot === 'object' && updateFields.fareBreakdownSnapshot !== null
                            ? updateFields.fareBreakdownSnapshot
                            : (typeof currentBooking.fareBreakdownSnapshot === 'object' && currentBooking.fareBreakdownSnapshot !== null ? currentBooking.fareBreakdownSnapshot : {});

                        updateFields.fareBreakdownSnapshot = {
                            ...existingSnap,
                            appliedRewardCoins: allowedCoins,
                            rewardDiscount: toRound2(rewardDiscount),
                            finalFare: newFinal,
                        };

                        if (typeof bookingResult.data === 'object' && bookingResult.data !== null) {
                            bookingResult.data.appliedRewardCoins = allowedCoins;
                            bookingResult.data.rewardDiscountAmount = toRound2(rewardDiscount);
                            bookingResult.data.finalFare = newFinal;
                            if (newFinal === 0) {
                                bookingResult.data.paymentStatus = 'PAID';
                                bookingResult.data.cashCollectionStatus = 'SETTLED';
                            }
                        }
                    }
                }
            }
        }

        await prisma.booking.update({
            where: { bookingId: bookingResult.data.bookingId },
            data: updateFields,
        }).catch((err) => console.error('Unified booking post-update error:', err));

        // Dispatch to drivers ONLY after post-processing (GST, pending cancellation fee, reward coins) is persisted
        if (!isAdvancePaymentPending) {
            await dispatchBookingToDrivers(bookingResult.data.bookingId);
        }

        if (typeof bookingResult.data === 'object' && bookingResult.data !== null) {
            bookingResult.data.startOtp = generatedOtp;
            bookingResult.data.rideOtp = generatedOtp;
            if (updateFields.bookedFor !== undefined) bookingResult.data.bookedFor = updateFields.bookedFor;
            if (updateFields.bookedForName !== undefined) bookingResult.data.bookedForName = updateFields.bookedForName;
            if (updateFields.bookedForPhone !== undefined) bookingResult.data.bookedForPhone = updateFields.bookedForPhone;
            if (updateFields.bookedForEmail !== undefined) bookingResult.data.bookedForEmail = updateFields.bookedForEmail;
            if (updateFields.completePickupAddress !== undefined) bookingResult.data.completePickupAddress = updateFields.completePickupAddress;
            if (updateFields.tipAmount !== undefined) bookingResult.data.tipAmount = toRound2(updateFields.tipAmount);
        }

        // Generate Payment Session for Advance Payment
        if (isAdvancePaymentPending && advanceAmount > 0) {
            let savedMethod = null;
            const savedMethodId = common.savedPaymentMethodId || common.paymentMethodId;
            if (savedMethodId && user?.uid) {
                savedMethod = await prisma.savedPaymentMethod.findFirst({
                    where: { id: savedMethodId, userId: user.uid, isActive: true },
                }).catch(() => null);
            }

            const paymentInitiation = await initiatePayment(
                merchantId,
                bookingResult.data.bookingId,
                advanceAmount,
                'INR',
                null,
                {
                    userId: user?.uid,
                    savedPaymentMethod: savedMethod ? {
                        id: savedMethod.id,
                        gatewayTokenId: savedMethod.gatewayTokenId,
                        gatewayCustomerId: savedMethod.gatewayCustomerId,
                        gatewayCode: savedMethod.gatewayCode,
                    } : null,
                }
            );
            if (paymentInitiation.status && paymentInitiation.data) {
                if (typeof bookingResult.data === 'object' && bookingResult.data !== null) {
                    bookingResult.data.payment_session_id = paymentInitiation.data.gatewayResponse?.payment_session_id || paymentInitiation.data.gatewayOrderId || null;
                    bookingResult.data.gatewayOrderId = paymentInitiation.data.gatewayOrderId || null;
                    bookingResult.data.paymentTransactionId = paymentInitiation.data.transactionId || null;
                    bookingResult.data.gatewayCode = paymentInitiation.data.gatewayCode || null;
                    bookingResult.data.gatewayKeyId = paymentInitiation.data.gatewayKeyId || null;
                    bookingResult.data.gatewayConfig = paymentInitiation.data.gatewayConfig || null;
                    if (savedMethod) {
                        bookingResult.data.savedPaymentMethod = {
                            id: savedMethod.id,
                            cardBrand: savedMethod.cardBrand,
                            cardLast4: savedMethod.cardLast4,
                            gatewayTokenId: savedMethod.gatewayTokenId,
                            gatewayCustomerId: savedMethod.gatewayCustomerId,
                            gatewayCode: savedMethod.gatewayCode,
                        };
                    }
                }
            } else {
                console.error('Payment Initiation Failed in App:', paymentInitiation.message);
                if (typeof bookingResult.data === 'object' && bookingResult.data !== null) {
                    bookingResult.data.paymentError = paymentInitiation.message;
                }
            }
        }

        if (typeof bookingResult.data === 'object' && bookingResult.data !== null) {
            bookingResult.data.startOtp = generatedOtp;
            bookingResult.data.rideOtp = generatedOtp;
            if (isAdvancePaymentPending) {
                bookingResult.data.paymentStatus = 'PENDING';
                bookingResult.data.status = 'PAYMENT_REQUIRED';
                bookingResult.message = 'Advance payment is required to confirm this booking';
            }
        }

        // Asynchronously notify Merchant, Passenger, and Driver (if assigned)
        sendBookingCreatedEmails({ bookingId: bookingResult.data.bookingId, merchantId }).catch((err) => console.error('[UnifiedBooking] Mail dispatch error:', err?.message));
    }

    return bookingResult;
};

/**
 * 5. UNIFIED BOOKING DETAILS HELPER
 */
export const getBookingDetailsHelper = async (user, bookingId, merchantId = null) => {
    const whereClause = { bookingId };

    if (user && user.userRole !== 'SUPER_ADMIN') {
        const role = String(user.userRole || '').toUpperCase();
        const effectiveMerchantId = merchantId || (role.startsWith('MERCHANT_') ? user.merchantId : null);

        if (role === 'PASSENGER' || role === 'USER') {
            whereClause.passengerId = user.uid;
            if (effectiveMerchantId) {
                whereClause.merchantId = effectiveMerchantId;
            }
        } else if (role === 'DRIVER') {
            whereClause.driverId = user.uid;
            if (effectiveMerchantId) {
                whereClause.merchantId = effectiveMerchantId;
            }
        } else if (effectiveMerchantId) {
            whereClause.merchantId = effectiveMerchantId;
        } else if (user.uid) {
            whereClause.OR = [
                { passengerId: user.uid },
                { driverId: user.uid },
            ];
        }
    }

    const booking = await prisma.booking.findFirst({
        where: whereClause,
        include: {
            passenger: {
                select: {
                    passengerId: true,
                    firstName: true,
                    lastName: true,
                    profilePic: true,
                    user: {
                        select: {
                            uid: true,
                            displayId: true,
                            fullName: true,
                            email: true,
                            phoneNo: true,
                            countryCode: true,
                            profileImage: true,
                        },
                    },
                },
            },
            driver: {
                select: {
                    driverId: true,
                    firstName: true,
                    lastName: true,
                    profilePic: true,
                    status: true,
                    isOnline: true,
                    isAvailable: true,
                    vehicleId: true,
                    user: {
                        select: {
                            uid: true,
                            displayId: true,
                            fullName: true,
                            email: true,
                            phoneNo: true,
                            countryCode: true,
                            profileImage: true,
                        },
                    },
                    vehicle: {
                        select: {
                            vehicleId: true,
                            rcNo: true,
                            vehiclePlateNo: true,
                            vehicleCategory: {
                                select: {
                                    id: true,
                                    name: true,
                                    superType: true,
                                },
                            },
                        },
                    },
                },
            },
            vehicle: {
                select: {
                    vehicleId: true,
                    rcNo: true,
                    vehiclePlateNo: true,
                    vehicleCategory: {
                        select: {
                            id: true,
                            name: true,
                            superType: true,
                        },
                    },
                },
            },
            vehicleCategory: {
                select: {
                    id: true,
                    name: true,
                    superType: true,
                },
            },
            promoCode: {
                select: {
                    id: true,
                    code: true,
                    title: true,
                    discountType: true,
                    discountValue: true,
                    maxDiscountAmount: true,
                },
            },
            pickupCity: {
                select: {
                    id: true,
                    name: true,
                },
            },
            dropCity: {
                select: {
                    id: true,
                    name: true,
                },
            },
            airportRideDetail: true,
            rentalRideDetail: true,
            outstationRideDetail: true,
            parcelDetail: true,
            stops: {
                orderBy: {
                    stopOrder: 'asc',
                },
            },
            statusLogs: {
                orderBy: {
                    createdAt: 'desc',
                },
            },
        },
    });

    if (!booking) {
        return returnFormatter(false, 'Booking not found', null);
    }

    if (booking.driverId && booking.driver) {
        const tripStats = await prisma.booking.aggregate({
            where: { driverId: booking.driverId, status: 'COMPLETED' },
            _avg: { ratingByPassenger: true },
            _count: { bookingId: true },
        });
        booking.driver.rating = Number((tripStats._avg.ratingByPassenger || 0).toFixed(1));
        booking.driver.totalTrips = tripStats._count.bookingId;
    }

    const formatted = bookingDetailFormatter(booking);
    return returnFormatter(true, 'Booking details fetched successfully', formatted);
};

/**
 * 6. UNIFIED BOOKING HISTORY HELPER
 */
export const getBookingHistoryHelper = async (user, queryParams = {}, merchantId = null) => {
    const passengerId = user?.uid;
    const validation = bookingHistoryQuerySchema.safeParse(queryParams);
    const parsedQuery = validation.success ? validation.data : (queryParams || {});

    const {
        tripSource,
        isScheduled,
        bookingMode,
        bookingType,
        status,
        paymentStatus,
        startDate,
        endDate,
        page,
        limit,
    } = parsedQuery || {};

    const whereClause = { passengerId };

    if (merchantId) {
        whereClause.merchantId = merchantId;
    }

    if (tripSource && String(tripSource).toUpperCase() !== 'ALL') {
        whereClause.tripSource = String(tripSource).toUpperCase();
    }

    let isScheduleQuery = false;
    if (isScheduled !== undefined && isScheduled !== null && isScheduled !== '') {
        const val = String(isScheduled).toLowerCase() === 'true';
        whereClause.isScheduled = val;
        if (val) isScheduleQuery = true;
    } else if (bookingMode && String(bookingMode).toUpperCase() !== 'ALL') {
        const mode = String(bookingMode).toUpperCase();
        if (mode === 'SCHEDULE') {
            whereClause.isScheduled = true;
            isScheduleQuery = true;
        } else if (mode === 'BOOK_NOW') {
            whereClause.isScheduled = false;
        }
    }

    if (bookingType && String(bookingType).toUpperCase() !== 'ALL') {
        whereClause.bookingType = String(bookingType).toUpperCase();
    }

    if (status && String(status).toUpperCase() !== 'ALL') {
        if (typeof status === 'string' && status.includes(',')) {
            const rawStatuses = status.split(',').map((s) => s.trim().toUpperCase());
            const expanded = [];
            for (const s of rawStatuses) {
                if (s === 'SCHEDULED' || s === 'SCHEDULE') {
                    expanded.push('SCHEDULED', 'SCHEDULED_CONFIRMED');
                    isScheduleQuery = true;
                } else {
                    expanded.push(s);
                }
            }
            whereClause.status = { in: [...new Set(expanded)] };
        } else {
            const upper = String(status).trim().toUpperCase();
            if (upper === 'SCHEDULED' || upper === 'SCHEDULE') {
                whereClause.status = { in: ['SCHEDULED', 'SCHEDULED_CONFIRMED'] };
                isScheduleQuery = true;
            } else {
                whereClause.status = upper;
            }
        }
    }

    if (paymentStatus && String(paymentStatus).toUpperCase() !== 'ALL') {
        whereClause.paymentStatus = String(paymentStatus).toUpperCase();
    }

    if (startDate || endDate) {
        whereClause.createdAt = {};
        if (startDate) whereClause.createdAt.gte = normalizeStartOfDay(startDate) || new Date(startDate);
        if (endDate) whereClause.createdAt.lte = normalizeEndOfDay(endDate) || new Date(endDate);
    }

    const takeCount = limit ? parseInt(limit, 10) : 10;
    const pageNum = page ? parseInt(page, 10) : 1;
    const skipCount = (pageNum - 1) * takeCount;

    const orderBy = isScheduleQuery
        ? [{ scheduledAt: 'asc' }, { createdAt: 'desc' }]
        : { createdAt: 'desc' };

    const [totalRows, bookings] = await Promise.all([
        prisma.booking.count({ where: whereClause }),
        prisma.booking.findMany({
            where: whereClause,
            orderBy,
            take: takeCount,
            skip: skipCount,
            include: {
                vehicleCategory: { select: { name: true } },
                driver: {
                    select: {
                        driverId: true,
                        firstName: true,
                        lastName: true,
                        profilePic: true,
                        user: { select: { phoneNo: true } },
                        vehicle: { select: { vehiclePlateNo: true } },
                    },
                },
                airportRideDetail: { select: { currentStage: true } },
                parcelDetail: { select: { currentStage: true } },
                rentalRideDetail: { select: { currentStage: true } },
                outstationRideDetail: { select: { currentStage: true, isPaused: true } },
            },
        }),
    ]);

    const now = Date.now();
    const thirtyMinutesInMs = 30 * 60 * 1000;
    const sixtyMinutesInMs = 60 * 60 * 1000;

    const formattedBookings = bookings.map((b) => {
        let isTrackable = false;
        const upperStatus = String(b.status || '').toUpperCase();

        if (['COMPLETED', 'CANCELED', 'CANCELLED', 'NO_DRIVER_FOUND', 'EXPIRED'].includes(upperStatus)) {
            isTrackable = false;
        } else if (['ACCEPTED', 'ARRIVED', 'IN_PROGRESS'].includes(upperStatus)) {
            isTrackable = true;
        } else if (b.isScheduled || ['SCHEDULED', 'SCHEDULED_CONFIRMED'].includes(upperStatus)) {
            if (b.scheduledAt) {
                const scheduledTime = new Date(b.scheduledAt).getTime();
                const isWithinWindow = now >= (scheduledTime - thirtyMinutesInMs) && now <= (scheduledTime + sixtyMinutesInMs);
                const hasDriver = Boolean(b.driverId || b.driver);
                isTrackable = isWithinWindow && hasDriver;
            } else {
                isTrackable = false;
            }
        } else {
            isTrackable = false;
        }

        const isCancelable = resolveIsCancelable(b);

        return {
            bookingId: b.bookingId,
            displayId: b.displayId || null,
            bookingType: b.bookingType,
            status: b.status,
            paymentStatus: b.paymentStatus || 'PENDING',
            paymentMethod: b.paymentMethod || 'CASH',
            createdAt: b.createdAt,
            scheduledAt: b.scheduledAt || null,
            isScheduled: b.isScheduled || false,
            isTrackable,
            isCancelable,
            pickupAddress: b.pickupAddress || null,
            dropAddress: b.dropAddress || null,
            finalFare: String(toRound2(b.finalFare ?? b.fare ?? 0)),
            currencySymbol: b.pricingSnapshot?.country?.currencySymbol || '₹',
            vehicleCategoryName: b.vehicleCategory?.name || null,
            driver: b.driver
                ? {
                    driverId: b.driver.driverId,
                    name: [b.driver.firstName, b.driver.lastName].filter(Boolean).join(' ') || null,
                    phoneNo: b.driver.user?.phoneNo || null,
                    profilePic: b.driver.profilePic || null,
                    vehiclePlateNo: b.driver.vehicle?.vehiclePlateNo || null,
                }
                : null,
        };
    });

    return returnFormatter(true, 'Booking history fetched successfully', {
        items: formattedBookings,
        summary: {
            totalRows,
            page: pageNum,
            limit: takeCount,
            totalPages: Math.max(Math.ceil(totalRows / takeCount), 1),
        },
    });
};

/**
 * 6.1 UNIFIED RECENT RIDES HELPER
 * Fetches 5 recent trips of the authenticated passenger with coordinates for re-booking.
 */
export const getRecentRidesHelper = async (user, queryParams = {}, merchantId = null) => {
    const passengerId = user?.uid;
    if (!passengerId) {
        return returnFormatter(false, 'Unauthorized passenger access', []);
    }

    const { limit, status } = queryParams || {};
    const takeCount = limit ? Math.min(Math.max(parseInt(limit, 10) || 5, 1), 20) : 5;

    const whereClause = { passengerId };

    if (merchantId) {
        whereClause.merchantId = merchantId;
    }

    if (status && String(status).toUpperCase() !== 'ALL') {
        const upper = String(status).trim().toUpperCase();
        if (upper === 'SCHEDULED') {
            whereClause.status = { in: ['SCHEDULED', 'SCHEDULED_CONFIRMED'] };
        } else {
            whereClause.status = upper;
        }
    }

    const bookings = await prisma.booking.findMany({
        where: whereClause,
        orderBy: { createdAt: 'desc' },
        take: takeCount,
        include: {
            vehicleCategory: { select: { name: true } },
            driver: {
                select: {
                    driverId: true,
                    firstName: true,
                    lastName: true,
                    profilePic: true,
                    user: { select: { phoneNo: true } },
                    vehicle: { select: { vehiclePlateNo: true } },
                },
            },
        },
    });

    const formattedRides = bookings.map((b) => ({
        bookingId: b.bookingId,
        displayId: b.displayId || null,
        bookingType: b.bookingType,
        status: b.status,
        paymentStatus: b.paymentStatus || 'PENDING',
        paymentMethod: b.paymentMethod || 'CASH',
        createdAt: b.createdAt,
        scheduledAt: b.scheduledAt || null,
        isScheduled: b.isScheduled || false,
        pickupAddress: b.pickupAddress || null,
        pickupLat: b.pickupLat ?? null,
        pickupLng: b.pickupLng ?? null,
        dropAddress: b.dropAddress || null,
        dropLat: b.dropLat ?? null,
        dropLng: b.dropLng ?? null,
        finalFare: String(toRound2(b.finalFare ?? b.fare ?? 0)),
        currencySymbol: b.pricingSnapshot?.country?.currencySymbol || '₹',
        vehicleCategoryName: b.vehicleCategory?.name || null,
        driver: b.driver
            ? {
                driverId: b.driver.driverId,
                name: [b.driver.firstName, b.driver.lastName].filter(Boolean).join(' ') || null,
                phoneNo: b.driver.user?.phoneNo || null,
                profilePic: b.driver.profilePic || null,
                vehiclePlateNo: b.driver.vehicle?.vehiclePlateNo || null,
            }
            : null,
    }));

    return returnFormatter(true, 'Recent rides fetched successfully', formattedRides);
};

/**
 * 7. UNIFIED BOOKING CANCELLATION HELPER
 */
export const cancelUnifiedBookingHelper = async (user, body, merchantId = null) => {
    const validation = cancelBookingSchema.safeParse(body);
    if (!validation.success) {
        return returnFormatter(false, validation.error.issues?.[0]?.message || 'Invalid cancel payload', validation.error.issues);
    }

    const { bookingId } = validation.data;
    const cancelReason = validation.data.cancelReason
        || validation.data.cancellationReason
        || validation.data.reason
        || body?.cancelReason
        || body?.cancellationReason
        || body?.reason
        || body?.cancelNote
        || 'Cancelled by passenger';
    const booking = await prisma.booking.findUnique({ where: { bookingId } });

    if (!booking) {
        return returnFormatter(false, 'Booking not found', null);
    }

    if (String(booking.status || '').toUpperCase() === 'CANCELED') {
        return returnFormatter(false, 'Booking is already cancelled', null);
    }

    // 1. Calculate Cancellation Fee and Grace Period based on Merchant Pricing Config
    const isDriverAssigned = Boolean(booking.driverId) || ['ACCEPTED', 'ARRIVED'].includes(String(booking.status).toUpperCase());
    const pricingConfig = booking.pricingSnapshot?.pricingConfig || booking.fareBreakdownSnapshot?.pricingRule?.pricingConfig || {};
    const configuredFee = Number(pricingConfig.cancellationFee || pricingConfig.cancellation_charge || 0);
    const freeWindowMin = Number(pricingConfig.cancellationFeeAfterMin || pricingConfig.cancellation_fee_after_min || pricingConfig.cancellationWindowMin || pricingConfig.freeTime || 0);

    const driverAssignedTime = booking.acceptedAt || booking.updatedAt || booking.createdAt;
    const elapsedMinutes = Math.max(0, (Date.now() - new Date(driverAssignedTime).getTime()) / (60 * 1000));

    // Fee applies only if driver was assigned AND (status is ARRIVED or elapsed time exceeds free window)
    const isFeeApplicable = isDriverAssigned && configuredFee > 0 && (String(booking.status).toUpperCase() === 'ARRIVED' || elapsedMinutes > freeWindowMin);
    const feeAmount = isFeeApplicable ? toRound2(configuredFee) : 0;

    // If an unpaid previous cancellation fee was rolled onto this booking, preserve it unless already paid
    const carriedPendingFee = booking.paymentStatus !== 'PAID'
        ? toRound2(Math.max(0, Number(booking.fareBreakdownSnapshot?.previousCancellationFee || 0)))
        : 0;

    // 2. Execute underlying booking cancellation FIRST before debiting wallet or updating snapshot
    const bookingType = String(booking.bookingType || 'RIDE').toUpperCase();
    let cancelResult = null;

    const cancelPayload = {
        bookingId,
        cancelReason,
        cancellationReason: cancelReason,
        reason: cancelReason,
    };

    switch (bookingType) {
        case 'RENTAL':
            cancelResult = await cancelRentalRideHelper(user, cancelPayload, merchantId);
            break;
        case 'OUTSTATION':
            cancelResult = await cancelOutstationRideHelper(user, cancelPayload, merchantId);
            break;
        case 'AIRPORT':
            cancelResult = await cancelAirportRideHelper(user, cancelPayload, merchantId);
            break;
        case 'PARCEL':
            cancelResult = await cancelParcelHelper(user, cancelPayload, merchantId);
            break;
        default:
            cancelResult = await cancelLocalRideHelper(user, bookingId, cancelReason, merchantId);
            break;
    }

    if (!cancelResult?.status) {
        return cancelResult;
    }

    let feeRecord = null;
    const userId = user?.uid || user?.userId || booking.passengerId;
    const resolvedMerchantId = booking.merchantId || merchantId || null;

    const creditMerchantWalletCancellationFee = async (tx, amount, description) => {
        if (!resolvedMerchantId || !(amount > 0)) return;
        const mWallet = await tx.merchantWallet.upsert({
            where: { merchantId: resolvedMerchantId },
            create: { merchantId: resolvedMerchantId, balance: amount },
            update: { balance: { increment: amount } },
            select: { id: true },
        });
        await tx.merchantWalletTransaction.create({
            data: {
                merchantWalletId: mWallet.id,
                amount,
                type: 'CREDIT_RECHARGE',
                status: 'COMPLETED',
                description,
                referenceId: booking.bookingId,
            },
        });
    };

    if (feeAmount > 0 && userId) {
        try {
            const wallet = await prisma.wallet.findUnique({ where: { userId } });
            const walletBalance = Number(wallet?.balance || 0);

            if (wallet && walletBalance >= feeAmount) {
                await prisma.$transaction(async (tx) => {
                    await tx.wallet.update({
                        where: { id: wallet.id },
                        data: { balance: { decrement: feeAmount } },
                    });
                    await tx.walletTransaction.create({
                        data: {
                            walletId: wallet.id,
                            amount: feeAmount,
                            type: 'DEBIT',
                            status: 'COMPLETED',
                            description: `Cancellation fee for ride ${booking.displayId || booking.bookingId}`,
                            referenceType: 'BOOKING',
                            referenceId: booking.bookingId,
                        },
                    });
                    await creditMerchantWalletCancellationFee(
                        tx,
                        feeAmount,
                        `Cancellation fee collected from passenger wallet for ride: ${booking.displayId || booking.bookingId}`,
                    );
                });

                feeRecord = {
                    cancellationFee: feeAmount,
                    cancellationFeeStatus: carriedPendingFee > 0 ? 'PENDING' : 'PAID_WALLET',
                    paidViaWallet: feeAmount,
                    remainingNextRide: carriedPendingFee,
                    elapsedMinutes: Number(elapsedMinutes.toFixed(1)),
                    freeWindowMin,
                    paymentMode: 'WALLET',
                    message: carriedPendingFee > 0
                        ? `Cancellation fee of ₹${feeAmount} was deducted from your wallet. Unpaid previous cancellation fee of ₹${carriedPendingFee} will carry to your next ride.`
                        : `Cancellation fee of ₹${feeAmount} was deducted directly from your wallet.`,
                };
            } else if (wallet && walletBalance > 0) {
                const remaining = toRound2((feeAmount - walletBalance) + carriedPendingFee);
                await prisma.$transaction(async (tx) => {
                    await tx.wallet.update({
                        where: { id: wallet.id },
                        data: { balance: 0 },
                    });
                    await tx.walletTransaction.create({
                        data: {
                            walletId: wallet.id,
                            amount: walletBalance,
                            type: 'DEBIT',
                            status: 'COMPLETED',
                            description: `Partial cancellation fee for ride ${booking.displayId || booking.bookingId}`,
                            referenceType: 'BOOKING',
                            referenceId: booking.bookingId,
                        },
                    });
                    await creditMerchantWalletCancellationFee(
                        tx,
                        walletBalance,
                        `Partial cancellation fee collected from passenger wallet for ride: ${booking.displayId || booking.bookingId}`,
                    );
                });

                feeRecord = {
                    cancellationFee: feeAmount,
                    cancellationFeeStatus: 'PENDING',
                    paidViaWallet: walletBalance,
                    remainingNextRide: remaining,
                    elapsedMinutes: Number(elapsedMinutes.toFixed(1)),
                    freeWindowMin,
                    paymentMode: 'PARTIAL_WALLET',
                    message: `₹${walletBalance} deducted from wallet. Remaining ₹${remaining} will be added to your next ride.`,
                };
            } else {
                const totalNextRide = toRound2(feeAmount + carriedPendingFee);
                feeRecord = {
                    cancellationFee: feeAmount,
                    cancellationFeeStatus: 'PENDING',
                    paidViaWallet: 0,
                    remainingNextRide: totalNextRide,
                    elapsedMinutes: Number(elapsedMinutes.toFixed(1)),
                    freeWindowMin,
                    paymentMode: 'NEXT_RIDE',
                    message: `Cancellation fee of ₹${totalNextRide} will be added to your next ride.`,
                };
            }
        } catch (walletErr) {
            console.error('Wallet cancellation fee deduction error:', walletErr);
            const totalNextRide = toRound2(feeAmount + carriedPendingFee);
            feeRecord = {
                cancellationFee: feeAmount,
                cancellationFeeStatus: 'PENDING',
                paidViaWallet: 0,
                remainingNextRide: totalNextRide,
                elapsedMinutes: Number(elapsedMinutes.toFixed(1)),
                freeWindowMin,
                paymentMode: 'NEXT_RIDE',
                message: `Cancellation fee of ₹${totalNextRide} will be added to your next ride.`,
            };
        }
    } else if (carriedPendingFee > 0) {
        feeRecord = {
            cancellationFee: 0,
            cancellationFeeStatus: 'PENDING',
            paidViaWallet: 0,
            remainingNextRide: carriedPendingFee,
            elapsedMinutes: Number(elapsedMinutes.toFixed(1)),
            freeWindowMin,
            paymentMode: 'NEXT_RIDE',
            message: `Unpaid previous cancellation fee of ₹${carriedPendingFee} will carry to your next ride.`,
        };
    } else {
        feeRecord = {
            cancellationFee: 0,
            cancellationFeeStatus: 'NONE',
            paidViaWallet: 0,
            remainingNextRide: 0,
            elapsedMinutes: Number(elapsedMinutes.toFixed(1)),
            freeWindowMin,
            paymentMode: 'FREE',
            message: 'Cancelled within free cancellation window. No cancellation fee charged.',
        };
    }

    sendBookingStatusChangedEmail({
        bookingId,
        newStatus: 'CANCELED',
        reason: cancelReason,
    }).catch((err) => console.error('[UnifiedBooking] Cancel mail dispatch error:', err?.message));

    const assignedDriverId = booking.driverId || cancelResult?.data?.driverId || cancelResult?.data?.driver?.driverId;
    if (assignedDriverId) {
        console.log(`[NotificationTrigger: RideCancelledByPassenger] Notifying driver ${assignedDriverId} for cancelled ride ${booking.displayId || booking.bookingId}`);
        sendPushNotification(
            assignedDriverId,
            Role.DRIVER,
            'Ride Cancelled by Passenger',
            `Passenger has cancelled ride ${booking.displayId || booking.bookingId}.`,
            {
                type: 'RIDE_CANCELLED_BY_PASSENGER',
                bookingId: booking.bookingId,
                displayId: booking.displayId || booking.bookingId,
                cancellationReason: cancelReason || 'Cancelled by passenger',
            }
        ).then((res) => {
            console.log(`[NotificationTrigger: RideCancelledByPassenger] Push dispatch for driver ${assignedDriverId}:`, res?.sent ? 'SENT' : `NOT_SENT (${res?.reason || res?.error})`);
        }).catch((err) => {
            console.error(`[NotificationTrigger: RideCancelledByPassenger] Error sending to driver ${assignedDriverId}:`, err?.message);
        });
    }

    // Persist feeRecord in booking's fareBreakdownSnapshot
    if (feeRecord) {
        const existingSnap = typeof booking.fareBreakdownSnapshot === 'object' && booking.fareBreakdownSnapshot !== null
            ? booking.fareBreakdownSnapshot
            : {};
        await prisma.booking.update({
            where: { bookingId },
            data: {
                fareBreakdownSnapshot: {
                    ...existingSnap,
                    cancellationFeeDetails: feeRecord,
                    cancellationFee: feeRecord.cancellationFee,
                    cancellationFeeStatus: feeRecord.cancellationFeeStatus,
                    paidViaWallet: feeRecord.paidViaWallet,
                    remainingNextRide: feeRecord.remainingNextRide,
                },
            },
        }).catch((err) => console.error('Booking cancellation snapshot update error:', err));

        if (cancelResult && cancelResult.data && typeof cancelResult.data === 'object') {
            cancelResult.data.cancellationFeeDetails = feeRecord;
            cancelResult.data.cancellationFee = feeRecord.cancellationFee;
            cancelResult.data.cancellationFeeStatus = feeRecord.cancellationFeeStatus;
            cancelResult.data.cancellationMessage = feeRecord.message;
        }
    }

    return cancelResult;
};

/**
 * 8. UNIFIED LIVE TRACKING HELPER
 */
export const getLiveTrackingHelper = async (user, bookingId, merchantId = null) => {
    const booking = await prisma.booking.findUnique({
        where: { bookingId },
        include: {
            driver: {
                select: {
                    driverId: true,
                    name: true,
                    phone: true,
                    locationLat: true,
                    locationLong: true,
                },
            },
        },
    });

    if (!booking) {
        return returnFormatter(false, 'Booking not found', null);
    }

    if (user && user.userRole !== 'SUPER_ADMIN') {
        const isParticipant = booking.passengerId === user.uid || booking.driverId === user.uid;
        if (!isParticipant) {
            return returnFormatter(false, 'Booking not found', null);
        }
    }

    if (merchantId && booking.merchantId && booking.merchantId !== merchantId) {
        return returnFormatter(false, 'Booking not found', null);
    }

    return returnFormatter(true, 'Live driver location fetched successfully', {
        bookingId: booking.bookingId,
        status: booking.status,
        driverLocation: booking.driver ? {
            latitude: Number(booking.driver.locationLat),
            longitude: Number(booking.driver.locationLong),
            heading: 180,
        } : null,
    });
};

/**
 * 8.1 UNIFIED ACTIVE BOOKING HELPER
 */
export const getActiveUnifiedBookingListHelper = async (user, merchantId = null) => {
    try {
        const userId = user?.uid;
        if (!userId) {
            return returnFormatter(false, 'User ID is required', null);
        }

        const effectiveMerchantId = merchantId || user?.merchantId || null;

        const bookings = await prisma.booking.findMany(
            activeBookingListFormatter(userId, effectiveMerchantId),
        );

        if (!bookings || bookings.length === 0) {
            return returnFormatter(true, 'No active bookings found', []);
        }

        const formattedBookings = bookings.map(b => bookingMinimalResponseFormatter(b));

        return returnFormatter(true, 'Active bookings fetched successfully', formattedBookings);
    } catch (error) {
        console.error('getActiveUnifiedBookingListHelper error:', error);
        return returnFormatter(false, 'Failed to fetch active bookings', error.message || error);
    }
};

export const getActiveUnifiedBookingHelper = async (user, merchantId = null, bookingId = null) => {
    try {
        const userId = user?.uid;
        if (!userId) {
            return returnFormatter(false, 'User ID is required', null);
        }

        const effectiveMerchantId = merchantId || user?.merchantId || null;

        const booking = await prisma.booking.findFirst(
            activeBookingFormatter(userId, effectiveMerchantId, bookingId),
        );

        if (!booking) {
            return returnFormatter(false, activeBookingNotFoundMessage, null);
        }

        // Heal active booking on-the-fly if finalFare or fareBreakdownSnapshot or estimatedDistance is missing
        if ((!booking.finalFare || Number(booking.finalFare) === 0 || !booking.fareBreakdownSnapshot || !booking.estimatedDistance) && booking.pickupLat && booking.pickupLong) {
            try {
                const est = await calculateLocalRideFareEstimate({
                    pickupLocation: { latitude: Number(booking.pickupLat), longitude: Number(booking.pickupLong), address: booking.pickupAddress },
                    dropLocation: booking.dropLat && booking.dropLong ? { latitude: Number(booking.dropLat), longitude: Number(booking.dropLong), address: booking.dropAddress } : null,
                    vehicleCategoryId: booking.vehicleCategoryId,
                    merchantId: effectiveMerchantId,
                    userId,
                    tipAmount: Number(booking.tipAmount || 0),
                    stops: booking.stops?.map(s => ({
                        address: s.address,
                        latitude: Number(s.latitude),
                        longitude: Number(s.longitude),
                        order: s.stopOrder,
                    })) || [],
                });
                if (!booking.finalFare || Number(booking.finalFare) === 0) {
                    booking.finalFare = est.finalFare;
                    booking.subtotal = est.subtotal;
                    booking.discount = est.discount;
                }
                if (!booking.fareBreakdownSnapshot) {
                    booking.fareBreakdownSnapshot = est.fareBreakdownSnapshot;
                }
                if (!booking.estimatedDistance) {
                    booking.estimatedDistance = est.distance;
                    booking.bookingDuration = est.duration;
                }
                prisma.booking.update({
                    where: { bookingId: booking.bookingId },
                    data: {
                        finalFare: booking.finalFare,
                        subtotal: booking.subtotal,
                        fareBreakdownSnapshot: booking.fareBreakdownSnapshot,
                        estimatedDistance: booking.estimatedDistance,
                        bookingDuration: booking.bookingDuration,
                    },
                }).catch(() => {});
            } catch (err) {
                console.warn('Fallback estimation for active booking skipped:', err?.message);
            }
        }

        if (booking.driverId && booking.driver) {
            const tripStats = await prisma.booking.aggregate({
                where: { driverId: booking.driverId, status: 'COMPLETED' },
                _avg: { ratingByPassenger: true },
                _count: { bookingId: true },
            });
            booking.driver.rating = Number((tripStats._avg.ratingByPassenger || 0).toFixed(1));
            booking.driver.totalTrips = tripStats._count.bookingId;
        }

        if (!booking.trackingToken) {
            booking.trackingToken = generateTrackingToken();
            prisma.booking.update({
                where: { bookingId: booking.bookingId },
                data: { trackingToken: booking.trackingToken },
            }).catch((err) => console.error('Failed to set trackingToken on active booking fetch:', err?.message));
        }

        const vehicleIcons = await getAdminTrackingVehicleIcons();
        booking.vehicleIcons = vehicleIcons;
        if (booking.vehicleCategory) {
            booking.vehicleCategory.trackingIcon = resolveTrackingVehicleIcon(booking.vehicleCategory.superType, vehicleIcons);
        }

        return returnFormatter(true, activeBookingFetchedSuccessfullyMessage, bookingResponseFormatter(booking));
    } catch (error) {
        console.error('getActiveUnifiedBookingHelper error:', error);
        return returnFormatter(false, 'Failed to fetch active booking', error.message || error);
    }
};

/**
 * 9. UNIFIED RIDE PAUSE & RESUME HELPER
 */
export const pauseRideHelper = async (user, body) => {
    const validation = pauseRideSchema.safeParse(body);
    if (!validation.success) {
        return returnFormatter(false, validation.error.issues?.[0]?.message || 'Invalid pause payload', validation.error.issues);
    }
    return await pauseOutstationRideHelper(user, validation.data);
};

export const resumeRideHelper = async (user, body) => {
    const validation = pauseRideSchema.safeParse(body);
    if (!validation.success) {
        return returnFormatter(false, validation.error.issues?.[0]?.message || 'Invalid resume payload', validation.error.issues);
    }
    return await resumeOutstationRideHelper(user, validation.data);
};

export { getRentalPackagesUserHelper } from '../rental/rentalRide.helper.js';

const ensurePassengerProfile = async (userId, userProfile) => {
    if (!userId) return null;
    let passenger = await prisma.passengerProfile.findFirst({
        where: { passengerId: userId },
    });
    if (!passenger) {
        const rawName = (userProfile?.fullName || '').trim();
        const nameParts = rawName ? rawName.split(/\s+/) : ['Passenger'];
        const firstName = nameParts[0] || 'Passenger';
        const lastName = nameParts.slice(1).join(' ') || null;
        const nameForCode = firstName.substring(0, 4).toUpperCase();
        const referralCode = `${nameForCode}${Math.floor(100 + Math.random() * 900)}${Date.now().toString().slice(-4)}`;
        const rideOtp = Math.floor(1000 + Math.random() * 9000).toString();

        try {
            passenger = await prisma.passengerProfile.create({
                data: {
                    user: { connect: { uid: userId } },
                    firstName,
                    lastName,
                    gender: null,
                    dateOfBirth: null,
                    rideOtp,
                    referralCode,
                    status: 'ACTIVE',
                    onboardingStatus: true,
                },
            });
        } catch (err) {
            console.error('ensurePassengerProfile auto-create error:', err?.message);
            passenger = await prisma.passengerProfile.findFirst({
                where: { passengerId: userId },
            });
        }
    }
    return passenger;
};

/**
 * 10. CREATE WEB BOOKING HELPER
 * Restricts allowed bookingTypes strictly to RENTAL, OUTSTATION, AIRPORT.
 * Supports contactDetails (fullName, phone, email, completeAddress) with auto-fill fallback from User profile.
 */
export const createWebBookingHelper = async (user, body, merchantId = null) => {
    const validation = webBookingPayloadSchema.safeParse(body);
    if (!validation.success) {
        return returnFormatter(
            false,
            validation.error.issues?.[0]?.message || 'Invalid web booking payload',
            validation.error.issues,
        );
    }

    const { common, contactDetails = {}, serviceDetails = {} } = validation.data;
    const bookingType = String(common.bookingType).toUpperCase();

    if (!['RENTAL', 'OUTSTATION', 'AIRPORT'].includes(bookingType)) {
        return returnFormatter(false, `Web booking only supports RENTAL, OUTSTATION, and AIRPORT. ${bookingType} is not supported on web.`, null);
    }

    // Contact Details Resolution & Defaulting from User profile
    const userId = user ? (user.uid || user.userId) : null;
    const userProfile = userId ? await prisma.user.findUnique({
        where: { uid: userId },
        select: { fullName: true, phoneNo: true, email: true },
    }) : null;

    if (userId) {
        await ensurePassengerProfile(userId, userProfile);
    }

    const hasCustomContact = Boolean(
        (contactDetails.fullName && contactDetails.fullName.trim() !== '') ||
        (contactDetails.phone && contactDetails.phone.trim() !== '')
    );

    const fullName = contactDetails.fullName || userProfile?.fullName || null;
    const phone = contactDetails.phone || userProfile?.phoneNo || null;
    const email = contactDetails.email || userProfile?.email || null;
    const userEnteredCompleteAddress = (contactDetails.completeAddress && String(contactDetails.completeAddress).trim() !== '') ? String(contactDetails.completeAddress).trim() : null;
    const completeAddress = userEnteredCompleteAddress || common.pickupLocation.address;
    const bookedFor = (common.bookedFor && common.bookedFor !== 'SELF') ? common.bookedFor : (hasCustomContact ? 'OTHER' : 'SELF');
    common.bookedFor = bookedFor;
    common.bookedForName = fullName || null;
    common.bookedForPhone = phone || null;
    common.bookedForEmail = email || null;

    let advanceAmount = Number(common.advanceAmount || 0);
    let advancePaymentInfo = null;
    let isAdvancePaymentPending = false;
    const resolvedRouteId = common.routeId || serviceDetails.routeId || validation.data?.routeId || null;

    console.log('--- START WEB BOOKING HELPER LOGS ---');
    console.log('isAdvancePaymentPending starts as:', isAdvancePaymentPending);

    const isScheduled = Boolean(common.isScheduled || common.scheduledAt || serviceDetails.departureDate || serviceDetails.scheduledDate);
    const serviceTypeRecord = await getUserServiceTypeByCode(bookingType);
    console.log('serviceTypeRecord found:', !!serviceTypeRecord);
    console.log('--- INCOMING PAYLOAD DEBUG ---');
    console.log('serviceDetails:', JSON.stringify(serviceDetails, null, 2));
    console.log('------------------------------');

    const resolvedMerchantId = merchantId || user?.merchantId || null;
    console.log('resolvedMerchantId:', resolvedMerchantId);
    console.log('common.vehicleCategoryId:', common.vehicleCategoryId);

    if (serviceTypeRecord && common.vehicleCategoryId) {
        let rule = null;
        let isRouteFareApplied = false;
        let routeFixedFare = 0;

        if (bookingType === 'OUTSTATION' && resolvedRouteId) {
            const routeRecord = await prisma.intercityRoute.findFirst({
                where: {
                    id: resolvedRouteId,
                    status: 'ACTIVE',
                    ...(resolvedMerchantId ? { merchantId: resolvedMerchantId } : {}),
                },
                include: { fares: true, originCity: true, destinationCity: true },
            });
            if (routeRecord?.fares?.length > 0) {
                const tripMode = common.tripMode || serviceDetails.tripMode || serviceDetails.tripType || validation.data?.tripMode || body?.tripMode || 'ONE_WAY';
                const isRoundTrip = String(tripMode).toUpperCase() === 'ROUND_TRIP';
                const vCatCtx = await resolveVehicleCategoryContext(common.vehicleCategoryId);
                const matchedFare = routeRecord.fares.find((f) =>
                    f.vehicleCategoryId === common.vehicleCategoryId ||
                    (vCatCtx?.vehicleCategoryId && f.vehicleCategoryId === vCatCtx.vehicleCategoryId) ||
                    (vCatCtx?.legacyVehicleCategoryId && f.vehicleCategoryId === vCatCtx.legacyVehicleCategoryId) ||
                    f.categoryName.toLowerCase().trim() === String(common.vehicleCategoryId).toLowerCase().trim() ||
                    (vCatCtx?.vehicleCategory?.name && f.categoryName.toLowerCase().trim() === vCatCtx.vehicleCategory.name.toLowerCase().trim())
                );
                if (matchedFare) {
                    isRouteFareApplied = true;
                    routeFixedFare = isRoundTrip ? Number(matchedFare.roundTripPrice) : Number(matchedFare.oneWayPrice);
                    rule = {
                        pricingRuleId: `route_${routeRecord.id}_${common.vehicleCategoryId}`,
                        pricingRuleName: `Route: ${routeRecord.originCity?.name} to ${routeRecord.destinationCity?.name}`,
                        pricingKey: 'ROUTE_FIXED_FARE',
                        version: 1,
                        pricingConfig: {
                            baseFare: routeFixedFare,
                            advancePayment: {
                                isEnabled: true,
                                schedule: { type: 'PERCENTAGE', value: 50 },
                                bookNow: { type: 'FIXED', value: 50 },
                            },
                        },
                        serviceType: { code: 'OUTSTATION' },
                    };
                }
            }
        }

        if (!rule) {
            console.log('\n--- PRICING RESOLUTION DEBUG ---');
            const resolveArgs = {
                merchantId: resolvedMerchantId,
                stateId: serviceDetails.stateId || null,
                cityId: serviceDetails.cityId || null,
                serviceTypeId: serviceTypeRecord.id,
                vehicleCategoryId: common.vehicleCategoryId,
                pricingRuleId: serviceDetails.packageId || serviceDetails.package_id || serviceDetails.pricingRuleId || null,
            };
            console.log('Calling resolveApplicablePricingRule with args:', resolveArgs);

            const pricingRes = await resolveApplicablePricingRule(resolveArgs);

            console.log('pricingRes Status:', pricingRes.status);
            console.log('pricingRes Data Rule found:', !!pricingRes.data?.pricingRule);
            console.log('--------------------------------\n');

            if (pricingRes.status && pricingRes.data?.pricingRule) {
                rule = pricingRes.data.pricingRule;
            }
        }

        if (rule) {
            let pricingBreakdown;
            if (isRouteFareApplied) {
                pricingBreakdown = {
                    baseFare: routeFixedFare,
                    distanceCharge: routeFixedFare,
                    timeCharge: 0,
                    waitingCharge: 0,
                    driverAllowance: 0,
                    subtotal: routeFixedFare,
                    totalFare: routeFixedFare,
                    isRouteFare: true,
                };
            } else {
                let estimatedDistance = Number(serviceDetails.distanceKm || serviceDetails.kms || 0);
                let estimatedDuration = Number((serviceDetails.hours || 0) * 60);

                if ((!estimatedDistance || !estimatedDuration) && common.pickupLocation && common.dropLocation) {
                    try {
                        const routeData = await getGoogleDrivingDistanceAndDuration(
                            common.pickupLocation,
                            common.dropLocation,
                            resolvedMerchantId,
                        );
                        if (!estimatedDistance) estimatedDistance = Number(routeData?.distance || 0);
                        if (!estimatedDuration) estimatedDuration = Number(routeData?.duration || 0);
                    } catch {
                        if (!estimatedDistance) {
                            estimatedDistance = haversineDistance(
                                { latitude: common.pickupLocation.latitude, longitude: common.pickupLocation.longitude },
                                { latitude: common.dropLocation.latitude, longitude: common.dropLocation.longitude }
                            );
                        }
                        if (!estimatedDuration) {
                            estimatedDuration = Math.max(15, Math.round(estimatedDistance * 2));
                        }
                    }
                }

                if (!estimatedDistance) estimatedDistance = 10;
                if (!estimatedDuration) estimatedDuration = 60;

                const tripMode = common.tripMode || serviceDetails.tripMode || serviceDetails.tripType || validation.data?.tripMode || body?.tripMode || 'ONE_WAY';
                const isRoundTrip = bookingType === 'OUTSTATION' && String(tripMode).toUpperCase() === 'ROUND_TRIP';

                const calcDistance = isRoundTrip ? estimatedDistance * 2 : estimatedDistance;
                const calcDuration = isRoundTrip ? estimatedDuration * 2 : estimatedDuration;

                pricingBreakdown = calculatePricingBreakdownFromRule({
                    pricingRule: rule,
                    distanceKm: calcDistance,
                    durationMin: calcDuration,
                    tripMode,
                });
            }

            let merchantSetting = null;
            if (resolvedMerchantId) {
                merchantSetting = await prisma.merchantSetting.findUnique({
                    where: { merchantId: resolvedMerchantId },
                    select: { isGSTApplicable: true, gstPercentage: true },
                }).catch(() => null);
            }
            const isGSTApplicable = Boolean(merchantSetting?.isGSTApplicable);
            const gstRate = isGSTApplicable && Number(merchantSetting?.gstPercentage || 0) > 0 ? Number(merchantSetting.gstPercentage) : 0;

            const platformFeeConfig = await resolveActivePlatformFeeConfig();
            const platformFee = platformFeeConfig.isActive && platformFeeConfig.platformFee > 0
                ? toRound2(platformFeeConfig.platformFee)
                : 0;
            const platformFeeGst = platformFee > 0 && platformFeeConfig.gstOnPlatformFee > 0
                ? toRound2((platformFee * platformFeeConfig.gstOnPlatformFee) / 100)
                : 0;

            const subtotal = Number(pricingBreakdown.subtotal || 0);
            const taxPercentage = gstRate;
            const taxAmount = gstRate > 0 ? toRound2((subtotal * gstRate) / 100) : 0;
            const finalFare = toRound2(subtotal + taxAmount + platformFee + platformFeeGst);

            const advanceRequirement = calculateRequiredAdvancePayment({
                advancePaymentRule: rule.pricingConfig?.advancePayment,
                finalFare,
                isScheduled,
            });

            console.log('\n--- ADVANCE PAYMENT DEBUG ---');
            console.log('1. Rule Advance Config:', JSON.stringify(rule.pricingConfig?.advancePayment, null, 2));
            console.log('2. Final Fare:', finalFare, '| Is Scheduled:', isScheduled);
            console.log('3. Advance Requirement Result:', advanceRequirement);

            if (advanceRequirement.isAdvanceRequired) {
                if (!advanceAmount || advanceAmount <= 0) {
                    advanceAmount = advanceRequirement.requiredAdvanceAmount;
                }

                if (advanceAmount < advanceRequirement.requiredAdvanceAmount) {
                    return returnFormatter(
                        false,
                        `Advance payment of at least ₹${advanceRequirement.requiredAdvanceAmount} is required for this booking. Provided: ₹${advanceAmount}.`,
                        { requiredAdvanceAmount: advanceRequirement.requiredAdvanceAmount, providedAdvanceAmount: advanceAmount },
                    );
                }

                const method = String(common.advancePaymentMethod || (common.paymentMethod !== 'CASH' ? common.paymentMethod : 'ONLINE') || 'ONLINE').toUpperCase();
                const status = String(common.advancePaymentStatus || '').toUpperCase();

                console.log('4. Payment Method:', method, '| Status:', status);

                if (status !== 'PAID') {
                    isAdvancePaymentPending = true;
                    console.log('5. isAdvancePaymentPending set to TRUE');
                } else {
                    console.log('5. isAdvancePaymentPending set to FALSE (already paid)');
                }
            } else {
                console.log('4. Advance Payment NOT Required by Rule');
            }
            console.log('-----------------------------\n');
        }
    }

    const advancePaymentMethod = common.advancePaymentMethod || (isAdvancePaymentPending ? 'ONLINE' : (common.paymentMethod || 'CASH'));
    const advancePaymentStatus = isAdvancePaymentPending ? 'PENDING' : (common.advancePaymentStatus || 'PAID');

    if (advanceAmount > 0 || isAdvancePaymentPending) {
        advancePaymentInfo = {
            advanceAmount,
            advancePaymentMethod,
            advancePaymentStatus,
        };
    }

    const userWithMerchant = user
        ? { ...user, merchantId: merchantId || user.merchantId || null }
        : (merchantId ? { merchantId } : null);

    let bookingResult = null;
    switch (bookingType) {
        case 'RENTAL': {
            const packageId = serviceDetails.packageId || serviceDetails.package_id || serviceDetails.pricingRuleId;
            let packageHours = serviceDetails.packageHours || serviceDetails.package_hours || serviceDetails.hours || 0;
            let packageKms = serviceDetails.packageKms || serviceDetails.package_kms || serviceDetails.kms || 0;

            if ((!packageHours || !packageKms) && packageId) {
                const ruleRecord = await prisma.pricingRule.findUnique({
                    where: { pricingRuleId: packageId },
                    select: { pricingConfig: true },
                }).catch(() => null);

                if (ruleRecord?.pricingConfig) {
                    const cfg = ruleRecord.pricingConfig;
                    if (!packageHours) packageHours = Number(cfg.fixedHours || cfg.packageHours || cfg.hours || (cfg.baseDurationMin ? cfg.baseDurationMin / 60 : 1));
                    if (!packageKms) packageKms = Number(cfg.fixedKm || cfg.packageKms || cfg.kms || cfg.baseDistanceKm || 10);
                }
            }

            let packageName = serviceDetails.packageName || serviceDetails.package_name || null;
            let packageDescription = serviceDetails.packageDescription || serviceDetails.package_description || null;

            const rentalPayload = {
                vehicleCategoryId: common.vehicleCategoryId,
                pickupLocation: {
                    ...common.pickupLocation,
                    address: completeAddress,
                },
                packageHours: packageHours || 1,
                packageKms: packageKms || 10,
                packageName: packageName || undefined,
                packageDescription: packageDescription || undefined,
                pricingRuleId: packageId || undefined,
                paymentMethod: common.paymentMethod,
                scheduledDate: common.scheduledAt || serviceDetails.scheduledDate || undefined,
                promoCode: common.promoCode || common.promoCodeId || undefined,
                promoCodeId: common.promoCode || common.promoCodeId || undefined,
                tipAmount: common.tipAmount || 0,
                advanceAmount: advanceAmount > 0 ? advanceAmount : undefined,
                advancePaymentMethod: advancePaymentInfo?.advancePaymentMethod,
                advancePaymentStatus: advancePaymentInfo?.advancePaymentStatus,
                skipDispatch: true,
                bookedFor: common.bookedFor || 'SELF',
                bookedForName: common.bookedForName || undefined,
                bookedForPhone: common.bookedForPhone || undefined,
                bookedForEmail: common.bookedForEmail || undefined,
            };
            bookingResult = await bookRentalRideHelper(userWithMerchant, rentalPayload, merchantId);
            break;
        }

        case 'OUTSTATION': {
            const defaultOutstationDeparture = new Date(Date.now() + 35 * 60 * 1000).toISOString();
            let outstationDepartureDate = common.scheduledAt || serviceDetails.departureDate;
            if (!outstationDepartureDate) {
                outstationDepartureDate = defaultOutstationDeparture;
            } else {
                const parsed = new Date(outstationDepartureDate);
                if (isNaN(parsed.getTime()) || parsed.getTime() < Date.now() + 30 * 60 * 1000) {
                    if (common.bookingMode === 'BOOK_NOW') {
                        outstationDepartureDate = defaultOutstationDeparture;
                    }
                }
            }

            const outstationPayload = {
                vehicleCategoryId: common.vehicleCategoryId,
                stateId: common.stateId || serviceDetails.stateId || undefined,
                cityId: common.cityId || serviceDetails.cityId || undefined,
                pickupLocation: {
                    ...common.pickupLocation,
                    address: completeAddress,
                },
                dropLocation: common.dropLocation,
                tripMode: serviceDetails.tripMode || serviceDetails.tripType || common.tripMode || 'ONE_WAY',
                departureDate: outstationDepartureDate,
                paymentMethod: common.paymentMethod,
                promoCode: common.promoCode || common.promoCodeId || undefined,
                promoCodeId: common.promoCode || common.promoCodeId || undefined,
                tipAmount: common.tipAmount || 0,
                advanceAmount: advanceAmount > 0 ? advanceAmount : undefined,
                advancePaymentMethod: advancePaymentInfo?.advancePaymentMethod,
                advancePaymentStatus: advancePaymentInfo?.advancePaymentStatus,
                skipDispatch: true,
                bookedFor: common.bookedFor || 'SELF',
                bookedForName: common.bookedForName || undefined,
                bookedForPhone: common.bookedForPhone || undefined,
                bookedForEmail: common.bookedForEmail || undefined,
                routeId: resolvedRouteId || undefined,
            };
            bookingResult = await bookOutstationRideHelper(userWithMerchant, outstationPayload, merchantId);
            break;
        }

        case 'AIRPORT': {
            const airportPayload = {
                vehicleCategoryId: common.vehicleCategoryId,
                pickupLocation: common.pickupLocation,
                dropLocation: common.dropLocation,
                tripType: serviceDetails.tripType || 'DROP_TO_AIRPORT',
                airportId: serviceDetails.airportId || 'default-airport',
                terminal: serviceDetails.terminal || serviceDetails.terminalId || undefined,
                terminalId: serviceDetails.terminalId || serviceDetails.terminal || undefined,
                flightNumber: serviceDetails.flightNumber || undefined,
                bookingMode: common.bookingMode,
                scheduledDate: common.scheduledAt || serviceDetails.scheduledDate || new Date().toISOString(),
                paymentMethod: common.paymentMethod,
                promoCode: common.promoCode || common.promoCodeId || undefined,
                promoCodeId: common.promoCode || common.promoCodeId || undefined,
                tipAmount: common.tipAmount || 0,
                advanceAmount: advanceAmount > 0 ? advanceAmount : undefined,
                advancePaymentMethod: advancePaymentInfo?.advancePaymentMethod,
                advancePaymentStatus: advancePaymentInfo?.advancePaymentStatus,
                skipDispatch: true,
                bookedFor: common.bookedFor || 'SELF',
                bookedForName: common.bookedForName || undefined,
                bookedForPhone: common.bookedForPhone || undefined,
                bookedForEmail: common.bookedForEmail || undefined,
            };
            bookingResult = await bookAirportRideHelper(userWithMerchant, airportPayload, merchantId);
            break;
        }

        default:
            return returnFormatter(false, `Unsupported web booking type: ${bookingType}`, null);
    }

    if (bookingResult && !bookingResult.status) {
        console.error('--- WEB BOOKING FAILED ---', JSON.stringify(bookingResult, null, 2));
    }

    if (bookingResult && bookingResult.status && bookingResult.data?.bookingId) {
        let isWebOnlyMerchant = false;
        if (merchantId) {
            const mRecord = await prisma.merchant.findUnique({
                where: { merchantId },
                include: {
                    currentPlan: true,
                    featureAccesses: true,
                },
            }).catch(() => null);

            if (mRecord) {
                const hasWebAccess = Boolean(
                    mRecord.currentPlan?.webAccess ||
                    mRecord.featureAccesses?.some((f) => f.featureKey === 'WEB_ACCESS' && f.enabled)
                );
                const hasAppAccess = Boolean(
                    mRecord.currentPlan?.appAccess ||
                    mRecord.featureAccesses?.some((f) => f.featureKey === 'APP_ACCESS' && f.enabled)
                );
                isWebOnlyMerchant = Boolean(hasWebAccess && !hasAppAccess);
            }
        }

        const generatedOtp = isWebOnlyMerchant ? null : Math.floor(1000 + Math.random() * 9000).toString();
        const updateFields = {
            tripSource: 'WEB',
            startOtp: generatedOtp,
            bookedFor,
            bookedForName: fullName || null,
            bookedForPhone: phone || null,
            bookedForEmail: email || null,
            completePickupAddress: completeAddress,
            ...(resolvedRouteId ? { routeId: resolvedRouteId } : {}),
        };

        if (resolvedMerchantId) {
            const setting = await prisma.merchantSetting.findUnique({
                where: { merchantId: resolvedMerchantId },
                select: { isGSTApplicable: true, gstPercentage: true },
            }).catch(() => null);

            if (setting?.isGSTApplicable && Number(setting?.gstPercentage || 0) > 0) {
                const gstRate = Number(setting.gstPercentage);
                const currentBooking = await prisma.booking.findUnique({
                    where: { bookingId: bookingResult.data.bookingId },
                    select: { subtotal: true, discount: true, fare: true, finalFare: true, fareBreakdownSnapshot: true },
                });
                if (currentBooking) {
                    const currentSubtotal = Number(currentBooking.subtotal ?? currentBooking.fare ?? 0);
                    const currentDiscount = Number(currentBooking.discount ?? 0);
                    const taxable = Math.max(currentSubtotal - currentDiscount, 0);
                    const taxAmount = toRound2((taxable * gstRate) / 100);

                    const existingSnap = typeof currentBooking.fareBreakdownSnapshot === 'object' && currentBooking.fareBreakdownSnapshot !== null
                        ? currentBooking.fareBreakdownSnapshot
                        : {};
                    const platformFeeConfig = await resolveActivePlatformFeeConfig();
                    const pFee = Number(existingSnap.platformFee ?? (platformFeeConfig.isActive ? platformFeeConfig.platformFee : 0));
                    const pFeeGst = Number(existingSnap.platformFeeGst ?? (pFee > 0 ? (pFee * platformFeeConfig.gstOnPlatformFee) / 100 : 0));
                    const newFinalFare = toRound2(taxable + taxAmount + pFee + pFeeGst);

                    updateFields.taxPercentage = gstRate;
                    updateFields.taxAmount = taxAmount;
                    updateFields.finalFare = newFinalFare;

                    updateFields.fareBreakdownSnapshot = {
                        ...existingSnap,
                        subtotal: toRound2(currentSubtotal),
                        discount: toRound2(currentDiscount),
                        taxableAmount: toRound2(taxable),
                        taxPercentage: gstRate,
                        taxAmount,
                        platformFee: toRound2(pFee),
                        platformFeeGst: toRound2(pFeeGst),
                        finalFare: newFinalFare,
                        revenue: {
                            platformFee: toRound2(pFee),
                            gstOnPlatformFee: platformFeeConfig.gstOnPlatformFee,
                            platformFeeGst: toRound2(pFeeGst),
                        },
                    };

                    if (typeof bookingResult.data === 'object' && bookingResult.data !== null) {
                        bookingResult.data.taxPercentage = gstRate;
                        bookingResult.data.taxAmount = taxAmount;
                        bookingResult.data.finalFare = newFinalFare;
                    }
                }
            }
        }
        if (isAdvancePaymentPending) {
            updateFields.paymentStatus = 'PENDING';
            updateFields.status = 'PAYMENT_REQUIRED';
        }
        await prisma.booking.update({
            where: { bookingId: bookingResult.data.bookingId },
            data: updateFields,
        }).catch((err) => console.error('Web booking post-update error:', err));

        if (!isAdvancePaymentPending) {
            await dispatchBookingToDrivers(bookingResult.data.bookingId);
        }

        if (typeof bookingResult.data === 'object' && bookingResult.data !== null) {
            bookingResult.data.startOtp = generatedOtp;
            bookingResult.data.rideOtp = generatedOtp;
            bookingResult.data.bookedFor = bookedFor;
            if (resolvedRouteId) {
                bookingResult.data.routeId = resolvedRouteId;
            }
            bookingResult.data.contactDetails = {
                fullName: fullName || null,
                phone: phone || null,
                email: email || null,
                completeAddress: userEnteredCompleteAddress || '',
            };
            if (isAdvancePaymentPending) {
                bookingResult.data.paymentStatus = 'PENDING';
                bookingResult.data.status = 'PAYMENT_REQUIRED';
                bookingResult.message = 'Advance payment is required to confirm this booking';
            }
        }

        // Generate Payment Session for Advance Payment
        console.log('\n--- PAYMENT INITIATION DEBUG ---');
        console.log('isAdvancePaymentPending:', isAdvancePaymentPending, '| advanceAmount:', advanceAmount);

        if (isAdvancePaymentPending && advanceAmount > 0) {
            console.log('Calling initiatePayment...');
            const paymentInitiation = await initiatePayment(
                merchantId,
                bookingResult.data.bookingId,
                advanceAmount,
                'INR'
            );

            console.log('Payment Service Response:', paymentInitiation);

            if (paymentInitiation.status && paymentInitiation.data) {
                if (typeof bookingResult.data === 'object' && bookingResult.data !== null) {
                    bookingResult.data.payment_session_id = paymentInitiation.data.gatewayResponse?.payment_session_id || paymentInitiation.data.gatewayOrderId || null;
                    bookingResult.data.gatewayOrderId = paymentInitiation.data.gatewayOrderId || null;
                    bookingResult.data.paymentTransactionId = paymentInitiation.data.transactionId || null;
                    bookingResult.data.gatewayCode = paymentInitiation.data.gatewayCode || null;
                    bookingResult.data.gatewayKeyId = paymentInitiation.data.gatewayKeyId || null;
                    bookingResult.data.gatewayConfig = paymentInitiation.data.gatewayConfig || null;
                    console.log('Successfully injected payment_session_id into response');
                }
            } else {
                console.error('Payment Initiation Failed in Web:', paymentInitiation.message);
                if (typeof bookingResult.data === 'object' && bookingResult.data !== null) {
                    bookingResult.data.paymentError = paymentInitiation.message;
                }
            }
        } else {
            console.log('Skipping payment initiation because isAdvancePaymentPending is false or advanceAmount is 0');
        }
        console.log('--------------------------------\n');
    }

    return bookingResult;
};

/**
 * 11. GET WEB CONTACT DETAILS HELPER
 * Returns user's saved/default contact details for pre-filling web booking form.
 */
export const getWebContactDetailsHelper = async (user) => {
    if (!user) {
        return returnFormatter(false, 'User authentication token is required', null);
    }

    const userId = user.uid || user.userId;
    const userRecord = await prisma.user.findUnique({
        where: { uid: userId },
        select: {
            fullName: true,
            phoneNo: true,
            email: true,
        },
    });

    if (!userRecord) {
        return returnFormatter(false, 'User profile not found', null);
    }

    // Fetch latest booking for default pickup address
    const latestBooking = await prisma.booking.findFirst({
        where: { passengerId: userId },
        orderBy: { createdAt: 'desc' },
        select: { completePickupAddress: true, pickupAddress: true },
    });

    return returnFormatter(true, 'Web contact details fetched successfully', {
        fullName: userRecord.fullName || null,
        phone: userRecord.phoneNo || null,
        email: userRecord.email || null,
        completeAddress: latestBooking?.completePickupAddress || latestBooking?.pickupAddress || null,
    });
};

/**
 * 12. UPDATE WEB CONTACT DETAILS HELPER
 * Updates user profile contact info from web form.
 */
export const updateWebContactDetailsHelper = async (user, body) => {
    if (!user) {
        return returnFormatter(false, 'User authentication token is required', null);
    }

    const validation = contactDetailsSchema.safeParse(body);
    if (!validation.success) {
        return returnFormatter(false, validation.error.issues?.[0]?.message || 'Invalid contact details', validation.error.issues);
    }

    const userId = user.uid || user.userId;
    const { fullName, phone, email } = validation.data;

    const updateData = {};
    if (fullName !== undefined && fullName !== null) updateData.fullName = fullName;
    if (phone !== undefined && phone !== null) {
        const requestedDialCode = body?.countryCode || body?.dialCode || user?.countryCode || DEFAULT_COUNTRY_CODE;
        const phoneValidation = normalizePhoneWithCountryCode(phone, requestedDialCode, DEFAULT_COUNTRY_CODE);
        if (!phoneValidation.ok) {
            return returnFormatter(false, phoneValidation.message, null);
        }
        updateData.phoneNo = phoneValidation.phoneNo;
        updateData.countryCode = phoneValidation.countryCode;
    } else if (body?.countryCode !== undefined || body?.dialCode !== undefined) {
        updateData.countryCode = normalizeDialCode(body?.countryCode || body?.dialCode, DEFAULT_COUNTRY_CODE);
    }
    if (email !== undefined && email !== null) updateData.email = email;

    const updatedUser = await prisma.user.update({
        where: { uid: userId },
        data: updateData,
        select: {
            fullName: true,
            phoneNo: true,
            email: true,
        },
    });

    return returnFormatter(true, 'Web contact details updated successfully', {
        fullName: updatedUser.fullName || null,
        phone: updatedUser.phoneNo || null,
        email: updatedUser.email || null,
    });
};

/**
 * 13. VALIDATE PROMO CODE HELPER
 * Evaluates merchant promo code applicability and discount for user.
 */
export const validatePromoCodeHelper = async (user, body, merchantId = null) => {
    const inputPromoCode = body.promoCode || body.promoCodeId || body.code;
    if (!inputPromoCode) {
        return returnFormatter(false, 'Promo code is required.', null);
    }

    const effectiveMerchantId = merchantId || user?.merchantId || body.merchantId || null;
    const bookingType = String(body.bookingType || 'NORMAL').toUpperCase();
    const serviceTypeRecord = await getUserServiceTypeByCode(bookingType);
    const userId = user?.uid || user?.userId || null;
    const orderAmount = Number(body.subtotal || body.orderAmount || body.fare || 0);

    // 1. Try matching PromoCode
    const promoExpiryThreshold = getExpiryLookupThreshold();
    const promoRecord = await prisma.promoCode.findFirst({
        where: {
            ...(effectiveMerchantId ? { merchantId: effectiveMerchantId } : {}),
            isEnabled: true,
            expiryDate: { gte: promoExpiryThreshold },
            OR: [
                { id: inputPromoCode },
                { code: { equals: inputPromoCode, mode: 'insensitive' } },
            ],
        },
        include: {
            serviceType: true,
            _count: { select: { usages: true } },
        },
    });

    if (promoRecord) {
        const passengerUsageCount = userId
            ? await prisma.adminPromoUsage.count({
                where: { promoCodeId: promoRecord.id, passengerId: userId },
            })
            : 0;

        const applicability = validatePromoApplicability({
            promoCode: promoRecord,
            serviceTypeId: serviceTypeRecord?.id || promoRecord.serviceTypeId,
            bookingStateId: body.stateId || null,
            bookingCityId: body.cityId || null,
            orderAmount,
            usedCount: promoRecord._count?.usages || 0,
            usedByPassengerCount: passengerUsageCount,
        });

        if (!applicability.valid) {
            return returnFormatter(false, applicability.message || 'Promo code is not applicable.', null);
        }

        const discountAmount = calculatePromoDiscount({ promoCode: promoRecord, amount: orderAmount });
        const finalFare = Math.max(0, promoDecimalTwo(orderAmount - discountAmount));

        return returnFormatter(true, 'Promo code applied successfully.', {
            promoCodeId: promoRecord.id,
            code: promoRecord.code,
            title: promoRecord.title || null,
            discountType: promoRecord.discountType,
            discountValue: promoToNumber(promoRecord.discountValue),
            maxDiscountAmount: promoToNumber(promoRecord.maxDiscountAmount),
            minOrderValue: promoToNumber(promoRecord.minOrderValue),
            discountAmount,
            subtotal: orderAmount,
            finalFare,
            isCoupon: false,
        });
    }

    // 2. Fallback to matching Coupon (serviceCode-agnostic, tenant-scoped, passenger-specific)
    const couponRecord = await prisma.coupon.findFirst({
        where: {
            ...(effectiveMerchantId ? { merchantId: effectiveMerchantId } : {}),
            OR: [
                { id: inputPromoCode },
                { couponCode: { equals: inputPromoCode, mode: 'insensitive' } },
            ],
        },
    });

    if (couponRecord) {
        if (userId && couponRecord.passengerId !== userId) {
            return returnFormatter(false, 'This coupon code belongs to another passenger.', null);
        }

        if (couponRecord.isUsed) {
            return returnFormatter(false, 'This coupon code has already been used.', null);
        }

        if (couponRecord.expiryDate && isExpiryDateExpired(couponRecord.expiryDate)) {
            return returnFormatter(false, 'This coupon code has expired.', null);
        }

        const discountAmount = Math.min(orderAmount, promoToNumber(couponRecord.discountValue));
        const finalFare = Math.max(0, promoDecimalTwo(orderAmount - discountAmount));

        return returnFormatter(true, 'Coupon code applied successfully.', {
            couponId: couponRecord.id,
            promoCodeId: couponRecord.id,
            code: couponRecord.couponCode,
            title: couponRecord.title || null,
            discountType: 'FIXED',
            discountValue: promoToNumber(couponRecord.discountValue),
            maxDiscountAmount: promoToNumber(couponRecord.discountValue),
            minOrderValue: 0,
            discountAmount,
            subtotal: orderAmount,
            finalFare,
            isCoupon: true,
        });
    }

    return returnFormatter(false, 'Invalid or expired promo code.', null);
};

/**
 * 14. SHARE BOOKING TRACKING HELPER
 */
export const shareBookingTrackingHelper = async (user, body, merchantId = null) => {
    try {
        const validation = shareTrackingPayloadSchema.safeParse(body);
        if (!validation.success) {
            return returnFormatter(
                false,
                validation.error.issues?.[0]?.message || 'Invalid share payload',
                validation.error.issues,
            );
        }

        const { bookingId, shareType = 'LINK', sharedTo = null } = validation.data;
        const userId = user?.uid || user?.id || user?.passengerId;

        const booking = await prisma.booking.findFirst({
            where: {
                bookingId,
                ...(userId ? { passengerId: userId } : {}),
                ...(merchantId ? { merchantId } : {}),
            },
            include: {
                merchant: {
                    select: {
                        name: true,
                        platformSettings: {
                            select: {
                                trackingDomain: true,
                                supportNumber: true,
                            },
                        },
                    },
                },
                vehicleCategory: {
                    select: {
                        name: true,
                    },
                },
                vehicle: {
                    select: {
                        vehiclePlateNo: true,
                        vehicleModel: true,
                    },
                },
            },
        });

        if (!booking) {
            return returnFormatter(false, 'Booking not found or unauthorized to share.', null);
        }

        // Ensure token exists on booking
        let token = booking.trackingToken;
        if (!token) {
            token = generateTrackingToken();
            await prisma.booking.update({
                where: { bookingId: booking.bookingId },
                data: { trackingToken: token },
            }).catch((err) => console.error('Failed to set trackingToken on share:', err));
        }

        const trackingDomain = booking.merchant?.platformSettings?.trackingDomain || null;
        const trackingUrl = buildTrackingUrl(token, trackingDomain);

        const merchantName = booking.merchant?.name || 'RideSwift';
        const pickupLoc = booking.pickupAddress ? booking.pickupAddress.split(',')[0].trim() : 'Pickup';
        const dropLoc = booking.dropAddress ? booking.dropAddress.split(',')[0].trim() : 'Destination';

        const shareMessage = `Track my ${merchantName} ride from ${pickupLoc} to ${dropLoc}: ${trackingUrl}`;

        // Create record in ride_share_table (ShareRideType enum: SMS, WHATSAPP, LINK)
        const rideShare = await prisma.rideShare.create({
            data: {
                bookingId: booking.bookingId,
                userId: userId || booking.passengerId,
                shareType: shareType.toUpperCase(),
                sharedTo: sharedTo ? String(sharedTo).trim() : null,
                trackingLink: trackingUrl,
            },
        });

        return returnFormatter(true, 'Ride tracking shared successfully.', {
            shareId: rideShare.id,
            bookingId: booking.bookingId,
            shareType: rideShare.shareType,
            sharedTo: rideShare.sharedTo,
            trackingToken: token,
            trackingUrl,
            shareMessage,
            createdAt: rideShare.createdAt,
        });
    } catch (error) {
        console.error('shareBookingTrackingHelper error:', error);
        return returnFormatter(false, 'Failed to share ride tracking.', error.message || error);
    }
};

/**
 * 15. PUBLIC OPEN LIVE TRACKING HELPER (Zero Authentication Required)
 */
export const getPublicLiveTrackingHelper = async (token) => {
    try {
        if (!token || typeof token !== 'string' || token.trim().length === 0) {
            return {
                ...returnFormatter(false, 'Tracking token is required.', null),
                code: 400,
            };
        }

        const cleanToken = token.trim();

        const booking = await prisma.booking.findUnique({
            where: { trackingToken: cleanToken },
            include: {
                merchant: {
                    select: {
                        merchantId: true,
                        name: true,
                        logoUrl: true,
                        platformSettings: {
                            select: {
                                supportNumber: true,
                                supportEmail: true,
                                companyName: true,
                                companyIcon: true,
                            },
                        },
                    },
                },
                driver: {
                    select: {
                        driverId: true,
                        firstName: true,
                        lastName: true,
                        profilePic: true,
                        locationLat: true,
                        locationLong: true,
                        updatedAt: true,
                        user: {
                            select: {
                                fullName: true,
                                phoneNo: true,
                            },
                        },
                        vehicle: {
                            select: {
                                vehiclePlateNo: true,
                                vehicleModel: true,
                            },
                        },
                    },
                },
                vehicleCategory: {
                    select: {
                        name: true,
                        superType: true,
                        icon: true,
                    },
                },
                vehicle: {
                    select: {
                        vehiclePlateNo: true,
                        vehicleModel: true,
                    },
                },
            },
        });

        if (!booking) {
            return {
                ...returnFormatter(false, 'Invalid tracking link or ride not found.', null),
                code: 404,
            };
        }

        const terminalStatuses = ['COMPLETED', 'CANCELED', 'NO_DRIVER_FOUND'];
        const isExpired = terminalStatuses.includes(booking.status) ||
            (booking.trackingTokenExpiresAt && new Date() > new Date(booking.trackingTokenExpiresAt));

        if (isExpired) {
            let message = 'This tracking link has expired because the trip has ended.';
            if (booking.status === 'CANCELED') {
                message = 'This tracking link has expired because the booking was cancelled.';
            } else if (booking.status === 'NO_DRIVER_FOUND') {
                message = 'This tracking link has expired because no driver was found.';
            }

            return {
                ...returnFormatter(false, message, {
                    bookingId: booking.bookingId,
                    status: booking.status,
                    bookingType: booking.bookingType,
                    isExpired: true,
                    completedAt: booking.completedAt || booking.cancelledAt || null,
                    pickupAddress: booking.pickupAddress,
                    dropAddress: booking.dropAddress,
                    canceledBy: booking.canceledBy !== 'NOT_CANCELED' ? booking.canceledBy : null,
                }),
                code: 410,
            };
        }

        // Active ride: return safe public tracking data
        const driverName = (booking.driver?.firstName || booking.driver?.lastName)
            ? `${booking.driver.firstName || ''} ${booking.driver.lastName || ''}`.trim()
            : (booking.driver?.user?.fullName || null);

        const rawDriverPhone = booking.driver?.user?.phoneNo || null;
        const driverPhone = rawDriverPhone
            ? String(rawDriverPhone).replace(/^(\+?\d{2,4})\d+(\d{4})$/, '$1******$2')
            : null;

        const assignedVehicle = booking.vehicle || booking.driver?.vehicle || null;
        const vehicleIcons = await getAdminTrackingVehicleIcons();
        const superType = booking.vehicleCategory?.superType || null;
        const trackingIcon = resolveTrackingVehicleIcon(superType, vehicleIcons);

        let driverRating = 0;
        if (booking.driverId) {
            const tripStats = await prisma.booking.aggregate({
                where: { driverId: booking.driverId, status: 'COMPLETED' },
                _avg: { ratingByPassenger: true },
            }).catch(() => null);
            driverRating = Number((tripStats?._avg?.ratingByPassenger || 0).toFixed(1));
        }

        const liveData = {
            bookingId: booking.bookingId,
            trackingToken: booking.trackingToken,
            status: booking.status,
            bookingType: booking.bookingType,
            isExpired: false,
            merchant: {
                merchantId: booking.merchant?.merchantId || null,
                name: booking.merchant?.platformSettings?.companyName || booking.merchant?.name || 'RideSwift',
                supportNumber: booking.merchant?.platformSettings?.supportNumber || null,
                supportEmail: booking.merchant?.platformSettings?.supportEmail || null,
                logoUrl: booking.merchant?.platformSettings?.companyIcon || booking.merchant?.logoUrl || null,
            },
            tripDetails: {
                pickupAddress: booking.pickupAddress,
                pickupLat: Number(booking.pickupLat),
                pickupLong: Number(booking.pickupLong),
                dropAddress: booking.dropAddress,
                dropLat: booking.dropLat ? Number(booking.dropLat) : null,
                dropLong: booking.dropLong ? Number(booking.dropLong) : null,
                estimatedDistanceKm: booking.estimatedDistance ? Number(booking.estimatedDistance) : null,
                estimatedDurationMin: booking.bookingDuration ? Number(booking.bookingDuration) : null,
                startedAt: booking.startedAt || booking.acceptedAt || booking.createdAt,
            },
            driver: booking.driver ? {
                name: driverName,
                rating: driverRating,
                phone: driverPhone,
                profileImage: booking.driver.profilePic || null,
            } : null,
            vehicle: {
                category: booking.vehicleCategory?.name || null,
                model: assignedVehicle?.vehicleModel || null,
                plateNo: assignedVehicle?.vehiclePlateNo || null,
                superType,
                icon: booking.vehicleCategory?.icon || null,
                trackingIcon,
            },
            vehicleIcons,
            liveLocation: (booking.driver && booking.driver.locationLat && booking.driver.locationLong) ? {
                latitude: Number(booking.driver.locationLat),
                longitude: Number(booking.driver.locationLong),
                heading: 0,
                lastUpdated: booking.driver.updatedAt || new Date(),
            } : null,
        };

        return returnFormatter(true, 'Live ride tracking data fetched successfully.', liveData);
    } catch (error) {
        console.error('getPublicLiveTrackingHelper error:', error);
        return returnFormatter(false, 'Failed to fetch public live tracking.', error.message || error);
    }
};

export const getBookingChatHistoryHelper = async (userId, userRole, bookingId, merchantId = null) => {
    try {
        if (!bookingId) {
            return returnFormatter(false, 'bookingId is required.', null);
        }

        const booking = await prisma.booking.findUnique({
            where: { bookingId },
            include: {
                driver: {
                    select: {
                        driverId: true,
                        firstName: true,
                        lastName: true,
                        profilePic: true,
                    },
                },
                passenger: {
                    select: {
                        passengerId: true,
                        firstName: true,
                        lastName: true,
                        profilePic: true,
                    },
                },
            },
        });

        if (!booking) {
            return returnFormatter(false, 'Booking not found.', null);
        }

        const isPassenger = booking.passengerId === userId;
        const isDriver = booking.driverId === userId;

        if (!isPassenger && !isDriver) {
            return returnFormatter(false, 'Unauthorized: You are not a participant in this ride.', null);
        }

        if (merchantId && booking.merchantId && booking.merchantId !== merchantId) {
            return returnFormatter(false, 'Unauthorized: Merchant mismatch.', null);
        }

        const canChat = isBookingChatEligible(booking);
        const messages = Array.isArray(booking.chatHistory) ? booking.chatHistory : [];

        const driverName = booking.driver
            ? [booking.driver.firstName, booking.driver.lastName].filter(Boolean).join(' ').trim() || 'Driver'
            : null;

        const passengerName = booking.passenger
            ? [booking.passenger.firstName, booking.passenger.lastName].filter(Boolean).join(' ').trim() || 'Passenger'
            : null;

        const chatData = {
            bookingId: booking.bookingId,
            displayId: booking.displayId,
            status: booking.status,
            canChat,
            totalMessages: messages.length,
            unreadCount: messages.filter((m) => m.senderId !== userId && m.status !== 'READ').length,
            driver: booking.driver ? {
                driverId: booking.driver.driverId,
                name: driverName,
                profilePic: booking.driver.profilePic,
            } : null,
            passenger: booking.passenger ? {
                passengerId: booking.passenger.passengerId,
                name: passengerName,
                profilePic: booking.passenger.profilePic,
            } : null,
            messages,
        };

        return returnFormatter(true, 'Booking chat history fetched successfully.', chatData);
    } catch (error) {
        console.error('getBookingChatHistoryHelper error:', error);
        return returnFormatter(false, 'Failed to fetch chat history.', error.message || error);
    }
};

/**
 * 20. GET RIDE PAYMENT SUMMARY HELPER
 * Fetches payable amount, wallet balance, deductible amounts, and payment options for completed rides.
 */
export const getRidePaymentSummaryHelper = async (user, bookingId) => {
    try {
        if (!bookingId) {
            return returnFormatter(false, 'bookingId is required.', null);
        }

        const userId = user?.uid || user?.userId || user?.id;
        const booking = await prisma.booking.findFirst({
            where: {
                bookingId,
                passengerId: userId,
                ...(user?.merchantId ? { merchantId: user.merchantId } : {}),
            },
            include: {
                driver: {
                    include: {
                        vehicle: true,
                        user: {
                            select: {
                                fullName: true,
                                phoneNo: true,
                                email: true,
                                profileImage: true,
                            },
                        },
                    },
                },
                vehicle: true,
                vehicleCategory: true,
            },
        });

        if (!booking) {
            return returnFormatter(false, 'Booking not found.', null);
        }

        const finalFare = toRound2(Number(booking.finalFare ?? booking.fare ?? 0));
        const advancePaid = (String(booking.advancePaymentStatus || '').toUpperCase() === 'PAID')
            ? toRound2(Number(booking.advanceAmount || 0))
            : 0;
        const payableAmount = toRound2(Math.max(0, finalFare - advancePaid));

        // Fetch Passenger Wallet
        const wallet = await prisma.wallet.findUnique({
            where: { userId },
        });
        const walletBalance = toRound2(Number(wallet?.balance || 0));
        const maxWalletDeductible = Math.min(walletBalance, payableAmount);
        const remainingAfterWallet = toRound2(Math.max(0, payableAmount - maxWalletDeductible));

        // Fetch Saved Payment Methods (Cards / UPI)
        const savedMethods = await prisma.savedPaymentMethod.findMany({
            where: {
                userId,
                isActive: true,
            },
            select: {
                id: true,
                cardBrand: true,
                cardLast4: true,
                type: true,
                upiId: true,
                gatewayCode: true,
                gatewayTokenId: true,
                gatewayCustomerId: true,
                isDefault: true,
            },
        });

        const driverName = booking.driver?.user?.fullName || `${booking.driver?.firstName || ''} ${booking.driver?.lastName || ''}`.trim() || 'Driver';
        const driverPhone = booking.driver?.user?.phoneNo || booking.driver?.phoneNo || null;
        const driverPhoto = booking.driver?.user?.profileImage || booking.driver?.profilePic || null;

        const summaryData = {
            bookingId: booking.bookingId,
            displayId: booking.displayId,
            status: booking.status,
            paymentStatus: booking.paymentStatus,
            currentPaymentMethod: booking.paymentMethod,
            finalFare,
            advancePaid,
            payableAmount,
            wallet: {
                walletId: wallet?.id || null,
                balance: walletBalance,
                canPayFullWithWallet: walletBalance >= payableAmount && payableAmount > 0,
                canPaySplitWithWallet: walletBalance > 0 && walletBalance < payableAmount,
                maxWalletDeductible,
                remainingAfterWallet,
            },
            driver: {
                driverId: booking.driverId || null,
                fullName: driverName,
                phoneNo: driverPhone,
                profilePhoto: driverPhoto,
                vehicleNumber: booking.vehicle?.vehicleNumber || booking.driver?.vehicle?.vehicleNumber || null,
                vehicleModel: booking.vehicle?.model || booking.vehicleCategory?.name || null,
            },
            savedPaymentMethods: savedMethods,
            allowedPaymentMethods: ['CASH', 'WALLET', 'ONLINE', 'SPLIT'],
            isAlreadyPaid: booking.paymentStatus === 'PAID' && payableAmount === 0,
        };

        return returnFormatter(true, 'Payment summary fetched successfully.', summaryData);
    } catch (error) {
        console.error('getRidePaymentSummaryHelper error:', error);
        return returnFormatter(false, 'Failed to fetch payment summary.', error.message || error);
    }
};

/**
 * 21. PAY RIDE HELPER
 * Completes ride payment via CASH, WALLET, ONLINE, or SPLIT (Wallet + Cash / Online).
 */
export const payRideHelper = async (user, body, merchantId = null) => {
    try {
        const {
            bookingId,
            paymentMethod,
            walletAmount,
            remainingMethod,
            savedPaymentMethodId,
            cvv: bodyCvv,
            cardCvv,
        } = body;
        const cvv = bodyCvv || cardCvv || null;

        if (!bookingId) {
            return returnFormatter(false, 'bookingId is required.', null);
        }

        const validMethods = ['CASH', 'WALLET', 'ONLINE', 'SPLIT'];
        if (!paymentMethod || !validMethods.includes(paymentMethod)) {
            return returnFormatter(false, `Invalid paymentMethod. Allowed: ${validMethods.join(', ')}`, null);
        }

        const userId = user?.uid || user?.userId || user?.id;
        const activeMerchantId = merchantId || user?.merchantId || null;

        const booking = await prisma.booking.findFirst({
            where: {
                bookingId,
                passengerId: userId,
                ...(activeMerchantId ? { merchantId: activeMerchantId } : {}),
            },
            include: {
                driver: true,
                vehicle: true,
                vehicleCategory: true,
            },
        });

        if (!booking) {
            return returnFormatter(false, 'Booking not found.', null);
        }

        const finalFare = toRound2(Number(booking.finalFare ?? booking.fare ?? 0));
        const advancePaid = (String(booking.advancePaymentStatus || '').toUpperCase() === 'PAID')
            ? toRound2(Number(booking.advanceAmount || 0))
            : 0;
        const payableAmount = toRound2(Math.max(0, finalFare - advancePaid));

        if (booking.paymentStatus === 'PAID' && payableAmount === 0) {
            return returnFormatter(true, 'This ride has already been paid for.', {
                bookingId: booking.bookingId,
                paymentStatus: 'PAID',
                paymentMethod: booking.paymentMethod,
                isCompleted: true,
                canReview: true,
            });
        }

        // If payable amount is 0 (covered completely by advance/promo)
        if (payableAmount <= 0) {
            const updated = await prisma.$transaction(async (tx) => {
                const resolvedMethod = (finalFare === 0 || booking.paymentMethod !== 'CASH') ? 'WALLET' : booking.paymentMethod;
                await settleBookingCommission(tx, { ...booking, paymentMethod: resolvedMethod }, booking.pricingSnapshot?.revenue || null);
                return tx.booking.update({
                    where: { bookingId },
                    data: {
                        paymentStatus: 'PAID',
                        paymentMethod: resolvedMethod,
                        cashCollectionStatus: null,
                    },
                });
            }, {
                maxWait: 10000,
                timeout: 30000,
            });

            if (booking.driverId) {
                realtimeService.emitToDriver(booking.driverId, 'driver.booking.updated', {
                    bookingId,
                    status: booking.status,
                    paymentStatus: 'PAID',
                });
            }
            realtimeService.emitToPassenger(userId, 'booking.payment_completed', {
                bookingId,
                paymentStatus: 'PAID',
            });

            return returnFormatter(true, 'Payment completed (zero balance due).', {
                bookingId: updated.bookingId,
                paymentStatus: 'PAID',
                isCompleted: true,
                canReview: true,
            });
        }

        // --- 1. FULL CASH PAYMENT ---
        if (paymentMethod === 'CASH') {
            const updated = await prisma.booking.update({
                where: { bookingId },
                data: {
                    paymentMethod: 'CASH',
                    cashCollectionStatus: 'PENDING',
                },
            });

            if (booking.driverId) {
                realtimeService.emitToDriver(booking.driverId, 'driver.booking.payment_requested', {
                    bookingId,
                    paymentMethod: 'CASH',
                    paymentStatus: 'PENDING',
                    totalFare: finalFare,
                    walletDeducted: 0,
                    cashToCollect: payableAmount,
                    amountToCollect: payableAmount,
                });

                realtimeService.emitToDriver(booking.driverId, 'driver.booking.collect_cash', {
                    bookingId,
                    paymentMethod: 'CASH',
                    paymentStatus: 'PENDING',
                    cashCollectionStatus: 'PENDING',
                    totalFare: finalFare,
                    finalFare: finalFare,
                    walletDeducted: 0,
                    cashToCollect: payableAmount,
                    amountToCollect: payableAmount,
                    amount: payableAmount,
                    allowedActions: ['COLLECT_CASH'],
                });

                realtimeService.emitToDriver(booking.driverId, 'driver.booking.updated', {
                    bookingId,
                    status: booking.status,
                    paymentMethod: 'CASH',
                    paymentStatus: 'PENDING',
                    cashCollectionStatus: 'PENDING',
                    cashToCollect: payableAmount,
                    amountToCollect: payableAmount,
                    allowedActions: ['COLLECT_CASH'],
                });
            }

            realtimeService.emitToPassenger(userId, 'booking.payment_updated', {
                bookingId,
                paymentMethod: 'CASH',
                paymentStatus: 'PENDING',
                cashToCollect: payableAmount,
                amountToCollect: payableAmount,
            });

            return returnFormatter(true, `Cash payment requested. Please hand over ₹${payableAmount} to the driver.`, {
                bookingId: updated.bookingId,
                paymentStatus: 'PENDING',
                paymentMethod: 'CASH',
                cashCollectionStatus: 'PENDING',
                amountPaid: 0,
                cashToCollect: payableAmount,
                isCompleted: false,
                waitingForDriverConfirmation: true,
            });
        }

        // --- 2. FULL WALLET PAYMENT ---
        if (paymentMethod === 'WALLET') {
            const wallet = await prisma.wallet.findUnique({ where: { userId } });
            const walletBalance = toRound2(Number(wallet?.balance || 0));

            if (!wallet || walletBalance < payableAmount) {
                return returnFormatter(
                    false,
                    `Insufficient wallet balance. Available: ₹${walletBalance}. Required: ₹${payableAmount}.`,
                    { availableBalance: walletBalance, requiredAmount: payableAmount },
                );
            }

            const result = await prisma.$transaction(async (tx) => {
                await tx.wallet.update({
                    where: { id: wallet.id },
                    data: { balance: { decrement: payableAmount } },
                });

                const walletTx = await tx.walletTransaction.create({
                    data: {
                        walletId: wallet.id,
                        amount: payableAmount,
                        type: 'DEBIT',
                        status: 'COMPLETED',
                        description: `Payment for ride ${booking.displayId || booking.bookingId}`,
                        referenceType: 'BOOKING',
                        referenceId: booking.bookingId,
                        bookingId: booking.bookingId,
                    },
                });

                await settleBookingCommission(tx, { ...booking, paymentMethod: 'WALLET' }, booking.pricingSnapshot?.revenue || null);

                const settledBooking = await tx.booking.update({
                    where: { bookingId },
                    data: {
                        paymentStatus: 'PAID',
                        paymentMethod: 'WALLET',
                        cashCollectionStatus: null,
                        paymentTransactionId: walletTx.id,
                    },
                });

                return { settledBooking, walletTx, remainingBalance: toRound2(walletBalance - payableAmount) };
            }, {
                maxWait: 10000,
                timeout: 30000,
            });

            if (booking.driverId) {
                realtimeService.emitToDriver(booking.driverId, 'driver.booking.updated', {
                    bookingId,
                    status: 'COMPLETED',
                    paymentStatus: 'PAID',
                    paymentMethod: 'WALLET',
                    amount: payableAmount,
                });
            }

            realtimeService.emitToPassenger(userId, 'booking.payment_completed', {
                bookingId,
                status: 'COMPLETED',
                paymentStatus: 'PAID',
                paymentMethod: 'WALLET',
                amount: payableAmount,
            });
            realtimeService.emitToBooking(bookingId, 'booking.payment_completed', {
                bookingId,
                paymentStatus: 'PAID',
                paymentMethod: 'WALLET',
            });

            return returnFormatter(true, `Payment of ₹${payableAmount} completed successfully from wallet.`, {
                bookingId: result.settledBooking.bookingId,
                paymentStatus: 'PAID',
                paymentMethod: 'WALLET',
                amountPaid: payableAmount,
                walletDeducted: payableAmount,
                remainingWalletBalance: result.remainingBalance,
                isCompleted: true,
                canReview: true,
            });
        }

        // --- 3. FULL ONLINE GATEWAY PAYMENT ---
        if (paymentMethod === 'ONLINE') {
            let savedMethod = null;
            if (savedPaymentMethodId) {
                savedMethod = await prisma.savedPaymentMethod.findFirst({
                    where: { id: savedPaymentMethodId, userId, isActive: true },
                }).catch(() => null);
            }

            const paymentInitiation = await initiatePayment(
                activeMerchantId || booking.merchantId,
                booking.bookingId,
                payableAmount,
                'INR',
                null,
                {
                    userId,
                    cvv,
                    savedPaymentMethod: savedMethod ? {
                        id: savedMethod.id,
                        type: savedMethod.type,
                        cardBrand: savedMethod.cardBrand,
                        cardLast4: savedMethod.cardLast4,
                        upiId: savedMethod.upiId,
                        gatewayTokenId: savedMethod.gatewayTokenId,
                        gatewayCustomerId: savedMethod.gatewayCustomerId,
                        gatewayCode: savedMethod.gatewayCode,
                    } : null,
                },
            );

            if (!paymentInitiation.status) {
                return paymentInitiation;
            }

            const gatewayResponse = paymentInitiation.data?.gatewayResponse || {};
            const paymentSessionId = gatewayResponse.payment_session_id || gatewayResponse.paymentSessionId || paymentInitiation.data?.gatewayOrderId;
            const s2s = paymentInitiation.data?.s2s || null;

            let message = 'Online payment initiated successfully.';
            if (s2s?.action === 'custom_redirect') {
                message = 'Online payment initiated successfully. Redirect to 3DS OTP verification.';
            } else if (s2s?.action === 'collect') {
                message = 'UPI Collect request sent. Please approve the payment in your UPI app.';
            }

            return returnFormatter(true, message, {
                bookingId: booking.bookingId,
                paymentStatus: 'PENDING',
                paymentMethod: 'ONLINE',
                payableAmount,
                isS2S: Boolean(s2s?.isS2S),
                action: s2s?.action || null,
                paymentUrl: s2s?.paymentUrl || null,
                customerId: paymentInitiation.data?.customerId || savedMethod?.gatewayCustomerId || null,
                customer_id: paymentInitiation.data?.customer_id || savedMethod?.gatewayCustomerId || null,
                payment_session_id: paymentSessionId,
                gatewayOrderId: paymentInitiation.data.gatewayOrderId,
                gatewayCode: paymentInitiation.data.gatewayCode,
                gatewayKeyId: paymentInitiation.data.gatewayKeyId || null,
                environment: paymentInitiation.data.environment || 'sandbox',
                gatewayResponse: gatewayResponse,
                savedPaymentMethod: savedMethod ? {
                    id: savedMethod.id,
                    cardBrand: savedMethod.cardBrand,
                    cardLast4: savedMethod.cardLast4,
                    type: savedMethod.type,
                    upiId: savedMethod.upiId,
                    gatewayTokenId: savedMethod.gatewayTokenId,
                    gatewayCustomerId: savedMethod.gatewayCustomerId,
                    gatewayCode: savedMethod.gatewayCode,
                } : null,
            });
        }

        // --- 4. SPLIT PAYMENT (Wallet + Cash OR Wallet + Online) ---
        if (paymentMethod === 'SPLIT') {
            const splitAmount = toRound2(Number(walletAmount || 0));
            if (splitAmount <= 0 || splitAmount >= payableAmount) {
                return returnFormatter(
                    false,
                    `walletAmount must be between 1 and ${payableAmount - 1} for a split payment.`,
                    null,
                );
            }

            if (!remainingMethod || !['CASH', 'ONLINE'].includes(remainingMethod)) {
                return returnFormatter(false, 'remainingMethod must be either CASH or ONLINE.', null);
            }

            const wallet = await prisma.wallet.findUnique({ where: { userId } });
            const walletBalance = toRound2(Number(wallet?.balance || 0));

            if (!wallet || walletBalance < splitAmount) {
                return returnFormatter(
                    false,
                    `Insufficient wallet balance. Available: ₹${walletBalance}. Requested deduction: ₹${splitAmount}.`,
                    { availableBalance: walletBalance, requestedAmount: splitAmount },
                );
            }

            const remainingDue = toRound2(payableAmount - splitAmount);

            // Deduct wallet portion atomically
            await prisma.$transaction(async (tx) => {
                await tx.wallet.update({
                    where: { id: wallet.id },
                    data: { balance: { decrement: splitAmount } },
                });

                await tx.walletTransaction.create({
                    data: {
                        walletId: wallet.id,
                        amount: splitAmount,
                        type: 'DEBIT',
                        status: 'COMPLETED',
                        description: `Partial wallet payment (₹${splitAmount}) for ride ${booking.displayId || booking.bookingId}`,
                        referenceType: 'BOOKING',
                        referenceId: booking.bookingId,
                        bookingId: booking.bookingId,
                    },
                });
            }, {
                maxWait: 10000,
                timeout: 30000,
            });

            // Sub-variant 4A: SPLIT WITH REMAINING CASH
            if (remainingMethod === 'CASH') {
                const updated = await prisma.booking.update({
                    where: { bookingId },
                    data: {
                        paymentMethod: 'CASH',
                        cashCollectionStatus: 'PENDING',
                    },
                });

                if (booking.driverId) {
                    realtimeService.emitToDriver(booking.driverId, 'driver.booking.payment_requested', {
                        bookingId,
                        paymentMethod: 'CASH',
                        paymentStatus: 'PENDING',
                        totalFare: finalFare,
                        walletDeducted: splitAmount,
                        cashToCollect: remainingDue,
                        amountToCollect: remainingDue,
                    });

                    realtimeService.emitToDriver(booking.driverId, 'driver.booking.collect_cash', {
                        bookingId,
                        paymentMethod: 'CASH',
                        paymentStatus: 'PENDING',
                        cashCollectionStatus: 'PENDING',
                        totalFare: finalFare,
                        finalFare: finalFare,
                        walletDeducted: splitAmount,
                        cashToCollect: remainingDue,
                        amountToCollect: remainingDue,
                        amount: remainingDue,
                        allowedActions: ['COLLECT_CASH'],
                    });

                    realtimeService.emitToDriver(booking.driverId, 'driver.booking.updated', {
                        bookingId,
                        status: booking.status,
                        paymentMethod: 'CASH',
                        paymentStatus: 'PENDING',
                        cashCollectionStatus: 'PENDING',
                        cashToCollect: remainingDue,
                        amountToCollect: remainingDue,
                        allowedActions: ['COLLECT_CASH'],
                    });
                }

                realtimeService.emitToPassenger(userId, 'booking.payment_updated', {
                    bookingId,
                    paymentMethod: 'CASH',
                    paymentStatus: 'PENDING',
                    cashToCollect: remainingDue,
                    amountToCollect: remainingDue,
                    walletDeducted: splitAmount,
                });

                return returnFormatter(true, `₹${splitAmount} deducted from wallet. Please hand over the remaining ₹${remainingDue} in cash to the driver.`, {
                    bookingId: updated.bookingId,
                    paymentStatus: 'PENDING',
                    paymentMethod: 'CASH',
                    cashCollectionStatus: 'PENDING',
                    splitDetails: {
                        totalFare: finalFare,
                        walletDeducted: splitAmount,
                        cashToCollect: remainingDue,
                    },
                    remainingWalletBalance: toRound2(walletBalance - splitAmount),
                    isCompleted: false,
                    waitingForDriverConfirmation: true,
                });
            }

            // Sub-variant 4B: SPLIT WITH REMAINING ONLINE GATEWAY
            if (remainingMethod === 'ONLINE') {
                let savedMethod = null;
                if (savedPaymentMethodId) {
                    savedMethod = await prisma.savedPaymentMethod.findFirst({
                        where: { id: savedPaymentMethodId, userId, isActive: true },
                    }).catch(() => null);
                }

                const paymentInitiation = await initiatePayment(
                    activeMerchantId || booking.merchantId,
                    booking.bookingId,
                    remainingDue,
                    'INR',
                    null,
                    {
                        userId,
                        cvv,
                        isSplit: true,
                        walletDeducted: splitAmount,
                        savedPaymentMethod: savedMethod ? {
                            id: savedMethod.id,
                            type: savedMethod.type,
                            cardBrand: savedMethod.cardBrand,
                            cardLast4: savedMethod.cardLast4,
                            upiId: savedMethod.upiId,
                            gatewayTokenId: savedMethod.gatewayTokenId,
                            gatewayCustomerId: savedMethod.gatewayCustomerId,
                            gatewayCode: savedMethod.gatewayCode,
                        } : null,
                    },
                );

                if (!paymentInitiation.status) {
                    return paymentInitiation;
                }

                const gatewayResponse = paymentInitiation.data?.gatewayResponse || {};
                const paymentSessionId = gatewayResponse.payment_session_id || gatewayResponse.paymentSessionId || paymentInitiation.data?.gatewayOrderId;
                const s2s = paymentInitiation.data?.s2s || null;

                let message = `₹${splitAmount} deducted from wallet. Please complete the remaining ₹${remainingDue} payment online.`;
                if (s2s?.action === 'custom_redirect') {
                    message = `₹${splitAmount} deducted from wallet. Please complete remaining ₹${remainingDue} payment via 3DS OTP.`;
                } else if (s2s?.action === 'collect') {
                    message = `₹${splitAmount} deducted from wallet. UPI Collect request for ₹${remainingDue} sent. Please approve in your UPI app.`;
                }

                return returnFormatter(true, message, {
                    bookingId: booking.bookingId,
                    paymentStatus: 'PENDING',
                    paymentMethod: 'ONLINE',
                    isS2S: Boolean(s2s?.isS2S),
                    action: s2s?.action || null,
                    paymentUrl: s2s?.paymentUrl || null,
                    cfPaymentId: s2s?.cfPaymentId || null,
                    splitDetails: {
                        totalFare: finalFare,
                        walletDeducted: splitAmount,
                        onlinePayable: remainingDue,
                    },
                    payment_session_id: paymentSessionId,
                    gatewayOrderId: paymentInitiation.data.gatewayOrderId,
                    gatewayCode: paymentInitiation.data.gatewayCode,
                    gatewayKeyId: paymentInitiation.data.gatewayKeyId || null,
                    environment: paymentInitiation.data.environment || 'sandbox',
                    savedPaymentMethod: savedMethod ? {
                        id: savedMethod.id,
                        cardBrand: savedMethod.cardBrand,
                        cardLast4: savedMethod.cardLast4,
                        type: savedMethod.type,
                        upiId: savedMethod.upiId,
                        gatewayTokenId: savedMethod.gatewayTokenId,
                        gatewayCustomerId: savedMethod.gatewayCustomerId,
                        gatewayCode: savedMethod.gatewayCode,
                    } : null,
                });
            }
        }

        return returnFormatter(false, 'Unsupported payment combination.', null);
    } catch (error) {
        console.error('payRideHelper error:', error);
        return returnFormatter(false, 'Payment failed.', error.message || error);
    }
};

/**
 * 22. VERIFY RIDE PAYMENT HELPER
 * Verifies online gateway payment for ride completion and marks booking PAID.
 */
export const verifyRidePaymentHelper = async (user, body, merchantId = null) => {
    try {
        const { bookingId, gatewayPayload, orderId, razorpay_order_id, razorpay_payment_id } = body;
        if (!bookingId) {
            return returnFormatter(false, 'bookingId is required.', null);
        }

        const userId = user?.uid || user?.userId || user?.id;
        const activeMerchantId = merchantId || user?.merchantId || null;

        const booking = await prisma.booking.findFirst({
            where: {
                bookingId,
                passengerId: userId,
                ...(activeMerchantId ? { merchantId: activeMerchantId } : {}),
            },
        });

        if (!booking) {
            return returnFormatter(false, 'Booking not found.', null);
        }

        if (booking.paymentStatus === 'PAID') {
            if (booking.status === 'COMPLETED' && booking.driverId) {
                const onlineMethod = booking.paymentMethod === 'CASH' ? 'ONLINE' : (booking.paymentMethod || 'ONLINE');
                await prisma.$transaction(async (tx) => {
                    if (booking.paymentMethod === 'CASH') {
                        await tx.booking.update({
                            where: { bookingId: booking.bookingId },
                            data: { paymentMethod: 'ONLINE', cashCollectionStatus: null },
                        });
                    }
                    await settleBookingCommission(tx, { ...booking, paymentMethod: onlineMethod }, booking.pricingSnapshot?.revenue || null);
                }, {
                    maxWait: 10000,
                    timeout: 30000,
                });
            }
            return returnFormatter(true, 'Ride payment is already verified and marked as PAID.', {
                bookingId: booking.bookingId,
                paymentStatus: 'PAID',
                isCompleted: true,
                canReview: true,
            });
        }

        let targetOrderId = orderId || razorpay_order_id || gatewayPayload?.orderId || gatewayPayload?.order_id;
        if (!targetOrderId) {
            const latestTx = await prisma.paymentTransaction.findFirst({
                where: { bookingId: booking.bookingId },
                orderBy: { createdAt: 'desc' },
            });
            targetOrderId = latestTx?.gatewayOrderId || booking.bookingId;
        }

        const payloadToVerify = gatewayPayload || {
            orderId: targetOrderId,
            order_id: targetOrderId,
            razorpay_order_id: targetOrderId,
            razorpay_payment_id,
            ...body,
        };

        const verification = await verifyPayment(activeMerchantId || booking.merchantId, booking.bookingId, payloadToVerify);
        if (!verification.status) {
            return verification;
        }

        const resolvedTxId = verification.data?.transactionId || `ONLINE-${booking.bookingId}`;

        await prisma.$transaction(async (tx) => {
            await settleBookingCommission(tx, { ...booking, paymentMethod: 'ONLINE' }, booking.pricingSnapshot?.revenue || null);
            await tx.booking.update({
                where: { bookingId },
                data: {
                    paymentStatus: 'PAID',
                    paymentMethod: 'ONLINE',
                    cashCollectionStatus: null,
                    paymentTransactionId: resolvedTxId,
                },
            });
        }, {
            maxWait: 10000,
            timeout: 30000,
        });

        if (booking.driverId) {
            realtimeService.emitToDriver(booking.driverId, 'driver.booking.updated', {
                bookingId,
                status: 'COMPLETED',
                paymentStatus: 'PAID',
                paymentMethod: 'ONLINE',
            });
        }

        realtimeService.emitToPassenger(userId, 'booking.payment_completed', {
            bookingId,
            status: 'COMPLETED',
            paymentStatus: 'PAID',
            paymentMethod: 'ONLINE',
        });
        realtimeService.emitToBooking(bookingId, 'booking.payment_completed', {
            bookingId,
            status: 'COMPLETED',
            paymentStatus: 'PAID',
        });

        return returnFormatter(true, 'Ride payment verified successfully.', {
            bookingId: booking.bookingId,
            paymentStatus: 'PAID',
            paymentMethod: 'ONLINE',
            transactionId: resolvedTxId,
            isCompleted: true,
            canReview: true,
        });
    } catch (error) {
        console.error('verifyRidePaymentHelper error:', error);
        return returnFormatter(false, 'Payment verification failed.', error.message || error);
    }
};

/**
 * 23. SUBMIT BOOKING REVIEW HELPER
 * Unified alias for submitting post-trip rating and reviews.
 */
export const submitBookingReviewHelper = async (user, body) => {
    return submitReviewHelper(user, body);
};

export const skipBookingReviewHelper = async (user, body) => {
    return skipReviewHelper(user, body);
};

export { getBookingCallsHelper } from '../../common/webrtc/webrtc.helper.js';

const INVOICE_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * 24. SEND BOOKING INVOICE EMAIL HELPER
 * Generates an itemized PDF invoice and emails it with full trip & fare details to the passenger.
 */
export const sendBookingInvoiceEmailHelper = async (user, payload = {}, merchantId = null) => {
    try {
        const passengerId = user?.uid;
        if (!passengerId) {
            return returnFormatter(false, 'Unauthorized passenger access.', null);
        }

        const rawBookingId = String(payload?.bookingId || '').trim();
        if (!rawBookingId) {
            return returnFormatter(false, 'bookingId is required.', null);
        }

        const requestedEmail = payload?.email !== undefined && payload?.email !== null
            ? String(payload.email).trim()
            : null;
        if (requestedEmail !== null && requestedEmail !== '' && !INVOICE_EMAIL_REGEX.test(requestedEmail)) {
            return returnFormatter(false, 'Please provide a valid email address.', null);
        }

        const booking = await prisma.booking.findFirst({
            where: {
                passengerId,
                ...(merchantId ? { merchantId } : {}),
                OR: [
                    { bookingId: rawBookingId },
                    { displayId: rawBookingId },
                ],
            },
            include: {
                passenger: {
                    include: {
                        user: {
                            select: {
                                uid: true,
                                fullName: true,
                                email: true,
                                phoneNo: true,
                            },
                        },
                    },
                },
                driver: {
                    include: {
                        user: {
                            select: {
                                uid: true,
                                fullName: true,
                                email: true,
                                phoneNo: true,
                            },
                        },
                        vehicle: {
                            select: {
                                vehicleId: true,
                                vehiclePlateNo: true,
                                rcNo: true,
                                vehicleCategory: {
                                    select: { id: true, name: true, superType: true },
                                },
                            },
                        },
                    },
                },
                vehicle: {
                    select: {
                        vehicleId: true,
                        vehiclePlateNo: true,
                        rcNo: true,
                        vehicleCategory: {
                            select: { id: true, name: true, superType: true },
                        },
                    },
                },
                vehicleCategory: {
                    select: { id: true, name: true, superType: true },
                },
                merchant: {
                    select: {
                        merchantId: true,
                        name: true,
                        legalName: true,
                        email: true,
                        phoneNo: true,
                        address: true,
                        gstNo: true,
                        logoUrl: true,
                    },
                },
                promoCode: {
                    select: {
                        id: true,
                        code: true,
                        title: true,
                        discountType: true,
                        discountValue: true,
                    },
                },
                stops: {
                    orderBy: { stopOrder: 'asc' },
                },
                invoice: true,
                airportRideDetail: true,
                rentalRideDetail: true,
                outstationRideDetail: true,
                parcelDetail: true,
            },
        });

        if (!booking) {
            return returnFormatter(false, 'Booking not found.', null);
        }

        if (String(booking.status || '').toUpperCase() !== 'COMPLETED') {
            return returnFormatter(false, 'Invoice email can only be sent for completed bookings.', null);
        }

        const resolvedEmail = requestedEmail || booking.passenger?.user?.email || booking.bookedForEmail || '';
        if (!resolvedEmail || !INVOICE_EMAIL_REGEX.test(resolvedEmail)) {
            return returnFormatter(
                false,
                'No valid email address found on your profile. Please provide an email address in the request body.',
                null,
            );
        }

        const resultData = await sendRideInvoiceEmailWithPdf({
            booking,
            targetEmail: resolvedEmail,
            merchantId: merchantId || booking.merchantId || null,
        });

        return returnFormatter(true, 'Invoice email sent successfully with PDF attachment', resultData);
    } catch (error) {
        console.error('sendBookingInvoiceEmailHelper error:', error);
        return returnFormatter(false, error.message || 'Failed to send invoice email.', null);
    }
};



