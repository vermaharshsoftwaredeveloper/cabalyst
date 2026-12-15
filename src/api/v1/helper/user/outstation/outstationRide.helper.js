import { randomUUID } from 'crypto';
import { z } from 'zod';

import prisma from '../../../config/db.js';
import { returnFormatter } from '../../../formatters/common.formatter.js';
import { getReverseGeocode, haversineDistance, getGoogleDrivingDistanceAndDuration } from '../../../utils/geospatial.js';
import { toRound2 } from '../../../utils/currency.js';
import { generateUniqueBookingDisplayId } from '../../../utils/displayId.util.js';
import { calculatePromoDiscount, promoDecimalTwo, promoToNumber, validatePromoApplicability } from '../../../utils/promoCode.js';
import { getExpiryLookupThreshold, isExpiryDateExpired } from '../../../utils/dateRange.util.js';
import {
    applyRewardRedemptionToBooking,
    releaseRewardRedemptionForBooking,
} from '../../common/reward/reward.helper.js';
import {
    buildPricingRuleSnapshot,
    getUserServiceTypeByCode,
    resolveApplicablePricingRule,
    resolveVehicleCategoryContext,
} from '../pricing/userPricingResolver.helper.js';
import { calculatePricingBreakdownFromRule } from '../pricing/userPricingCalculator.helper.js';
import {
    outstationRideFareEstimateFormatter,
    createOutstationRideBookingFormatter,
    createOutstationRideDetailFormatter,
    updateOutstationRideBookingFormatter,
    updateOutstationRideDetailFormatter,
    outstationRideStatusLogFormatter,
    cancelOutstationRideFormatter,
    outstationRideResponseFormatter,
    outstationRideListResponseFormatter,
} from '../../../formatters/user/outstation/outstationRide.formatter.js';
import { bookingUiRulesFormatter } from '../../../formatters/user/bookingUiRules.formatter.js';
import { dispatchBookingToDrivers } from '../../common/dispatch/bookingDispatch.helper.js';
import { syncDriverAvailability } from '../../common/dispatch/driverMatcher.helper.js';
import { closeOpenBookingRequests } from '../../common/dispatch/bookingRequestState.helper.js';
import { buildBookingCancellationPayload } from '../../common/bookingCancellation.helper.js';
import realtimeService from '../../../services/realtime.service.js';
import { sendPushNotification } from '../../../services/pushNotification.service.js';
import { Role as roleEnum } from '@prisma/client';
import { assertPaymentMethodEnabled, isPlatformFeatureEnabled } from '../../common/platformFeature.helper.js';
import { resolveActivePlatformFeeConfig } from '../../admin/revenue/revenue.helper.js';
import {
    outstationRideFareEstimatedSuccessfullyMessage,
    outstationRideBookedSuccessfullyMessage,
    outstationRideFetchedSuccessfullyMessage,
    outstationRideHistoryFetchedSuccessfullyMessage,
    outstationRideCancelledSuccessfullyMessage,
    outstationRideUpdatedSuccessfullyMessage,
    outstationRideStatusFetchedSuccessfullyMessage,
    outstationRideTrackingFetchedSuccessfullyMessage,
    outstationRidePauseSuccessfullyMessage,
    outstationRideResumeSuccessfullyMessage,
    outstationRideCreationFailedMessage,
    outstationRideFetchFailedMessage,
    outstationRideHistoryFetchFailedMessage,
    outstationRideCancellationFailedMessage,
    outstationRideUpdateFailedMessage,
    outstationRideStatusFetchFailedMessage,
    outstationRideTrackingFetchFailedMessage,
    outstationRidePauseFailedMessage,
    outstationRideResumeFailedMessage,
    outstationRideNotFoundMessage,
    invalidOutstationRideStatusMessage,
    outstationRideUpdateNotAllowedMessage,
    outstationRidePauseNotAllowedMessage,
    outstationRideResumeNotAllowedMessage,
    outstationRideBookingIdRequiredMessage,
    outstationRideVehicleCategoryRequiredMessage,
    outstationRidePickupRequiredMessage,
    outstationRideDropRequiredMessage,
    outstationRidePaymentMethodRequiredMessage,
    outstationTripModeRequiredMessage,
    outstationRidePauseReasonRequiredMessage,
    invalidOutstationScheduleMessage,
    validationFailedMessage,
    passengerProfileNotFoundMessage,
    promoAppliedSuccessfullyMessage,
    promoApplyFailedMessage,
    promoRemovedSuccessfullyMessage,
    promoRemoveFailedMessage,
    invalidPromoCodeMessage,
    promoCodeLocationMismatchMessage,
    rewardAppliedSuccessfullyMessage,
    rewardApplyFailedMessage,
    rewardRemovedSuccessfullyMessage,
    rewardRemoveFailedMessage,
    serviceCurrentlyDisabledMessage,
    promoCodeDisabledMessage,
    paymentMethodDisabledMessage,
    driverPauseRideDisabledMessage,
} from '../../../constants/userMessage.constant.js';

const resolveUserId = (user) => user?.uid ?? null;

const paymentMethodEnum = ['CASH', 'ONLINE', 'CASHFREE', 'WALLET', 'CARD', 'UPI'];
const tripModeEnum = ['ONE_WAY', 'ROUND_TRIP'];

const locationSchema = z.object({
    latitude: z.coerce.number(),
    longitude: z.coerce.number(),
    address: z.string().min(1),
});

const estimateSchema = z.object({
    vehicleCategoryId: z.string().min(1, outstationRideVehicleCategoryRequiredMessage),
    stateId: z.string().optional(),
    cityId: z.string().optional(),
    routeId: z.string().optional(),
    pickupLocation: locationSchema,
    dropLocation: locationSchema,
    tripMode: z.enum(tripModeEnum),
    bookingMode: z.enum(['BOOK_NOW', 'SCHEDULE']).optional(),
    isScheduled: z.boolean().optional(),
    departureDate: z.string().datetime().optional(),
    promoCode: z.string().optional(),
    promoCodeId: z.string().optional(),
    tipAmount: z.coerce.number().optional().default(0),
});

const createSchema = estimateSchema.extend({
    paymentMethod: z.enum(paymentMethodEnum),
    advanceAmount: z.coerce.number().optional(),
    advancePaymentMethod: z.enum(paymentMethodEnum).optional(),
    advancePaymentStatus: z.enum(['PAID', 'PENDING', 'FAILED']).optional(),
    skipDispatch: z.boolean().optional(),
    bookedFor: z.enum(['SELF', 'OTHER']).optional().default('SELF'),
    bookedForName: z.string().optional().nullable(),
    bookedForPhone: z.string().optional().nullable(),
    bookedForEmail: z.string().optional().nullable(),
});

const updateSchema = z.object({
    bookingId: z.string().min(1, outstationRideBookingIdRequiredMessage),
    stateId: z.string().optional(),
    cityId: z.string().optional(),
    pickupLocation: locationSchema.optional(),
    dropLocation: locationSchema.optional(),
    tripMode: z.enum(tripModeEnum).optional(),
    departureDate: z.string().datetime().optional(),
    paymentMethod: z.enum(paymentMethodEnum).optional(),
    promoCode: z.string().nullable().optional(),
    promoCodeId: z.string().nullable().optional(),
    tipAmount: z.coerce.number().optional(),
});

const bookingIdSchema = z.object({
    bookingId: z.string().min(1, outstationRideBookingIdRequiredMessage),
});

const cancelSchema = bookingIdSchema.extend({
    cancellationReason: z.string().optional(),
    cancelReason: z.string().optional(),
    reason: z.string().optional(),
});

const pauseSchema = z.object({
    bookingId: z.string().min(1, outstationRideBookingIdRequiredMessage),
    pauseReason: z.string().min(1, outstationRidePauseReasonRequiredMessage),
});

const resumeSchema = bookingIdSchema;

const applyPromoSchema = z.object({
    bookingId: z.string().min(1, outstationRideBookingIdRequiredMessage),
    promoCode: z.string().optional(),
    promoCodeId: z.string().optional(),
});

const removePromoSchema = z.object({
    bookingId: z.string().min(1, outstationRideBookingIdRequiredMessage),
});
const applyRewardSchema = z.object({
    bookingId: z.string().min(1, outstationRideBookingIdRequiredMessage),
    coins: z.coerce.number().int().positive(),
});
const removeRewardSchema = z.object({
    bookingId: z.string().min(1, outstationRideBookingIdRequiredMessage),
});
const PRE_START_CANCELLABLE_BOOKING_STATUSES = ['SEARCHING', 'WAITING', 'ACCEPTED', 'ARRIVED', 'SCHEDULED', 'SCHEDULED_CONFIRMED'];
const DRIVER_RELEASE_ON_PASSENGER_CANCEL_STATUSES = ['ACCEPTED', 'SCHEDULED_CONFIRMED', 'ARRIVED'];
const USER_UPDATE_ALLOWED_BOOKING_STATUSES = ['SEARCHING', 'WAITING', 'SCHEDULED'];
const OUTSTATION_CREATED_LOG_NOTE = 'Outstation ride scheduled successfully.';
const OUTSTATION_UPDATED_LOG_NOTE = 'Outstation ride details updated by passenger.';
const OUTSTATION_CANCELLED_LOG_NOTE = 'Outstation ride cancelled by passenger.';
const OUTSTATION_RESUMED_LOG_NOTE = 'Outstation ride resumed by passenger.';
const buildOutstationPauseLogNote = (pauseReason) =>
    pauseReason ? `Outstation ride paused by passenger. Reason: ${pauseReason}` : 'Outstation ride paused by passenger.';

const decimalTwo = (value) => toRound2(value);
const createBookingId = () => `OUTSTATION_${Date.now()}_${randomUUID().slice(0, 8)}`;
const toRad = (value) => (Number(value) * Math.PI) / 180;

const bookingInclude = {
    vehicleCategory: true,
    promoCode: true,
    outstationRideDetail: true,
    outstationRideLogs: {
        orderBy: {
            createdAt: 'desc',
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
            user: {
                select: {
                    fullName: true,
                    phoneNo: true,
                    profileImage: true,
                },
            },
            vehicle: {
                select: {
                    vehiclePlateNo: true,

                },
            },
        },
    },
};

const calculateDistanceKm = (pickupLocation, dropLocation) => {
    const earthRadius = 6371;
    const latDiff = toRad(Number(dropLocation.latitude) - Number(pickupLocation.latitude));
    const lonDiff = toRad(Number(dropLocation.longitude) - Number(pickupLocation.longitude));
    const startLat = toRad(Number(pickupLocation.latitude));
    const endLat = toRad(Number(dropLocation.latitude));
    const haversine =
        Math.sin(latDiff / 2) * Math.sin(latDiff / 2) +
        Math.cos(startLat) * Math.cos(endLat) * Math.sin(lonDiff / 2) * Math.sin(lonDiff / 2);
    const arc = 2 * Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine));
    return decimalTwo(earthRadius * arc);
};

const TRACKING_PROGRESS_BY_STATUS = {
    SEARCHING: 15,
    WAITING: 20,
    SCHEDULED: 10,
    SCHEDULED_CONFIRMED: 35,
    ACCEPTED: 45,
    ARRIVED: 60,
    IN_PROGRESS: 80,
    RETURN_IN_PROGRESS: 90,
    COMPLETED: 100,
    CANCELED: 100,
    CANCELLED: 100,
};

const getTrackingTargetLocation = (booking) => {
    const currentStage = booking?.outstationRideDetail?.isPaused
        ? booking.outstationRideDetail?.pausedFromStage || booking.status
        : booking?.outstationRideDetail?.currentStage || booking.status;

    if (['SEARCHING', 'WAITING', 'SCHEDULED', 'SCHEDULED_CONFIRMED', 'ACCEPTED', 'ARRIVED'].includes(currentStage)) {
        return {
            latitude: booking.pickupLat,
            longitude: booking.pickupLong,
            label: booking.pickupAddress || 'Pickup location',
        };
    }

    if (currentStage === 'IN_PROGRESS') {
        return {
            latitude: booking.dropLat,
            longitude: booking.dropLong,
            label: booking.dropAddress || 'Drop location',
        };
    }

    if (currentStage === 'RETURN_IN_PROGRESS') {
        return {
            latitude: booking.pickupLat,
            longitude: booking.pickupLong,
            label: booking.pickupAddress || 'Return pickup location',
        };
    }

    return null;
};

const getTrackingProgressPercent = (booking) => {
    const currentStage = booking?.outstationRideDetail?.isPaused
        ? booking.outstationRideDetail?.pausedFromStage || booking.status
        : booking?.outstationRideDetail?.currentStage || booking.status;
    return TRACKING_PROGRESS_BY_STATUS[currentStage] || 0;
};

const getTrackingEtaMinutes = (distanceKm) => {
    if (!Number.isFinite(distanceKm) || distanceKm <= 0) {
        return null;
    }

    return Math.max(1, Math.ceil(distanceKm * 1.7));
};

const getTrackingDriverSnapshot = (booking) => {
    if (!booking?.driver) return null;

    const driverName = [booking.driver.firstName, booking.driver.lastName].filter(Boolean).join(' ').trim()
        || booking.driver.user?.fullName
        || null;
    const driverPhone = booking.driver.user?.phoneNo || null;

    return {
        driverId: booking.driver.driverId,
        displayName: driverName,
        firstName: booking.driver.firstName,
        lastName: booking.driver.lastName,
        profilePic: booking.driver.profilePic || booking.driver.user?.profileImage || null,
        phoneNo: booking.driver.user?.phoneNo || null,
        contactPhone: driverPhone,
        isOnline: Boolean(booking.driver.isOnline),
        isAvailable: Boolean(booking.driver.isAvailable),
        latitude: booking.driver.locationLat ?? null,
        longitude: booking.driver.locationLong ?? null,
        vehicle: booking.driver.vehicle
            ? {
                vehiclePlateNo: booking.driver.vehicle.vehiclePlateNo || null,
            }
            : null,
        canCall: Boolean(booking.driver.user?.phoneNo),
        canChat: Boolean(booking.driver.driverId),
    };
};

const buildOutstationTrackingPayload = (booking) => {
    const uiRules = bookingUiRulesFormatter(booking);
    const targetLocation = getTrackingTargetLocation(booking);
    const driverSnapshot = getTrackingDriverSnapshot(booking);
    const distanceRemainingKm =
        targetLocation && driverSnapshot?.latitude !== null && driverSnapshot?.longitude !== null
            ? calculateDistanceKm(
                {
                    latitude: driverSnapshot.latitude,
                    longitude: driverSnapshot.longitude,
                },
                {
                    latitude: targetLocation.latitude,
                    longitude: targetLocation.longitude,
                },
            )
            : null;

    const etaMinutes = distanceRemainingKm !== null
        ? getTrackingEtaMinutes(distanceRemainingKm)
        : null;

    const currentStage = booking.outstationRideDetail?.isPaused
        ? 'PAUSED'
        : booking.outstationRideDetail?.currentStage || booking.status;

    const canInteractWithDriver = Boolean(driverSnapshot);
    const canCancel = uiRules.isCancelable;

    return {
        bookingId: booking.bookingId,
        status: booking.status,
        statusLabel: String(booking.status || '').replaceAll('_', ' '),
        currentStage,
        currentStageLabel: String(currentStage || '').replaceAll('_', ' '),
        isPaused: Boolean(booking.outstationRideDetail?.isPaused),
        pausedFromStage: booking.outstationRideDetail?.pausedFromStage || null,
        pausedFromStageLabel: String(booking.outstationRideDetail?.pausedFromStage || '').replaceAll('_', ' '),
        pickup: {
            address: booking.pickupAddress,
            latitude: booking.pickupLat,
            longitude: booking.pickupLong,
        },
        drop: {
            address: booking.dropAddress,
            latitude: booking.dropLat,
            longitude: booking.dropLong,
        },
        driver: driverSnapshot,
        driverStatus: driverSnapshot
            ? (booking.status === 'ARRIVED'
                ? 'ARRIVED'
                : booking.status === 'IN_PROGRESS'
                    ? 'IN_PROGRESS'
                    : booking.status === 'RETURN_IN_PROGRESS'
                        ? 'RETURN_IN_PROGRESS'
                        : booking.status === 'ACCEPTED' || booking.status === 'SCHEDULED_CONFIRMED'
                            ? 'EN_ROUTE'
                            : booking.status)
            : null,
        driverStatusLabel: driverSnapshot
            ? String(
                booking.status === 'ACCEPTED' || booking.status === 'SCHEDULED_CONFIRMED'
                    ? 'EN_ROUTE'
                    : booking.status === 'RETURN_IN_PROGRESS'
                        ? 'RETURN TRIP'
                        : booking.status || '',
            ).replaceAll('_', ' ')
            : null,
        etaMinutes,
        etaText: etaMinutes !== null ? `${etaMinutes} min` : null,
        distanceRemainingKm,
        progressPercent: getTrackingProgressPercent(booking),
        tripMode: booking.outstationRideDetail?.tripMode || null,
        isRoundTrip: Boolean(booking.isRoundTrip),
        routeSummary: booking.outstationRideDetail?.routeSummary || [booking.pickupAddress, booking.dropAddress].filter(Boolean).join(' -> ') || null,
        showOtp: booking.status === 'ARRIVED' && !booking.outstationRideDetail?.isPaused,
        otpRequired: booking.status === 'ARRIVED' && !booking.outstationRideDetail?.isPaused,
        canCall: canInteractWithDriver && Boolean(driverSnapshot?.canCall),
        canChat: canInteractWithDriver && Boolean(driverSnapshot?.canChat),
        canShare: ['SEARCHING', 'WAITING', 'ACCEPTED', 'ARRIVED', 'IN_PROGRESS', 'RETURN_IN_PROGRESS'].includes(booking.status) && !booking.outstationRideDetail?.isPaused,
        canCancel,
        canPauseRide: uiRules.canPauseRide,
        canResumeRide: uiRules.canResumeRide,
        canStartReturnTrip: Boolean(
            booking.isRoundTrip &&
            booking.bookingType === 'OUTSTATION' &&
            booking.status === 'IN_PROGRESS' &&
            !booking.outstationRideDetail?.isPaused
        ),
        driverContact: driverSnapshot?.contactPhone || null,
    };
};

const getOutstationServiceTypeId = async () => {
    const serviceType = await prisma.serviceTypeMaster.findFirst({
        where: {
            code: 'OUTSTATION',
            isActive: true,
        },
        select: {
            id: true,
        },
    });

    return serviceType?.id || null;
};

const validateDepartureDate = (departureDate, isBookNow = false) => {
    const now = new Date();
    const selectedDate = new Date(departureDate);
    if (isNaN(selectedDate.getTime())) return false;
    const maxTime = new Date(now.getTime() + 60 * 24 * 60 * 60 * 1000);

    if (isBookNow) {
        const pastTolerance = new Date(now.getTime() - 5 * 60 * 1000);
        return selectedDate >= pastTolerance && selectedDate <= maxTime;
    }

    const minTime = new Date(now.getTime() + 30 * 60 * 1000);
    return selectedDate >= minTime && selectedDate <= maxTime;
};

const validateTripDates = ({ departureDate, isBookNow = false }) => {
    if (!validateDepartureDate(departureDate, isBookNow)) {
        return invalidOutstationScheduleMessage;
    }

    return null;
};



const resolveLocationIdentity = async (location, preferredStateId = null, preferredCityId = null) => {
    try {
        if (preferredCityId) {
            const directCity = await prisma.city.findUnique({
                where: { id: preferredCityId },
                select: {
                    id: true,
                    stateId: true,
                },
            });

            if (directCity) {
                return {
                    stateId: directCity.stateId || preferredStateId || null,
                    cityId: directCity.id,
                };
            }
        }

        let resolvedStateId = null;

        if (preferredStateId) {
            const directState = await prisma.state.findUnique({
                where: { id: preferredStateId },
                select: { id: true },
            });

            if (directState) {
                resolvedStateId = directState.id;
            }
        }

        const reverseGeo = await getReverseGeocode(Number(location?.latitude), Number(location?.longitude));

        if (!resolvedStateId && reverseGeo?.stateName) {
            const state = await prisma.state.findFirst({
                where: {
                    name: {
                        equals: reverseGeo.stateName,
                        mode: 'insensitive',
                    },
                },
                select: {
                    id: true,
                },
            });

            resolvedStateId = state?.id || null;
        }

        if (preferredCityId) {
            const directCity = await prisma.city.findUnique({
                where: { id: preferredCityId },
                select: {
                    id: true,
                    stateId: true,
                },
            });

            if (directCity) {
                return {
                    stateId: resolvedStateId || directCity.stateId || null,
                    cityId: directCity.id,
                };
            }
        }

        let city = null;

        if (reverseGeo?.cityName) {
            city = await prisma.city.findFirst({
                where: {
                    name: {
                        equals: reverseGeo.cityName,
                        mode: 'insensitive',
                    },
                    ...(resolvedStateId ? { stateId: resolvedStateId } : {}),
                },
                select: {
                    id: true,
                    stateId: true,
                },
            });
        }

        // Fallback 1: Match by address string if reverse geocoding didn't yield a city
        if (!city && location?.address) {
            const activeCities = await prisma.city.findMany({
                where: { isActive: true },
                select: { id: true, name: true, stateId: true },
            });
            const addrLower = String(location.address).toLowerCase();
            const matchedCity = activeCities.find((c) => addrLower.includes(c.name.toLowerCase()));
            if (matchedCity) {
                city = matchedCity;
                resolvedStateId = resolvedStateId || matchedCity.stateId;
            }
        }

        // Fallback 2: Match closest active city by lat/lng (haversineDistance)
        const lat = Number(location?.latitude);
        const lng = Number(location?.longitude);
        if (!city && !isNaN(lat) && !isNaN(lng) && lat !== 0 && lng !== 0) {
            const activeCities = await prisma.city.findMany({
                where: { isActive: true },
                include: { state: true },
            });

            let minDistance = Infinity;
            let closestCity = null;

            for (const c of activeCities) {
                if (c.latitude !== null && c.longitude !== null) {
                    const dist = haversineDistance(
                        { latitude: lat, longitude: lng },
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
                resolvedStateId = resolvedStateId || closestCity.stateId || closestCity.state?.id || null;
            }
        }

        return {
            stateId: resolvedStateId || city?.stateId || null,
            cityId: city?.id || null,
        };
    } catch (error) {
        console.warn('resolveOutstationRideLocationIdentity failed:', error.message);
        return {
            stateId: null,
            cityId: null,
        };
    }
};

const resolveStateId = async (location, preferredStateId = null) => {
    const resolved = await resolveLocationIdentity(location, preferredStateId, null);
    return resolved.stateId;
};

const resolveCityId = async (location, preferredStateId = null, preferredCityId = null) => {
    const resolved = await resolveLocationIdentity(location, preferredStateId, preferredCityId);
    return resolved.cityId;
};

const getPassengerProfile = async (userId) => prisma.passengerProfile.findFirst({
    where: {
        passengerId: userId,
    },
    select: {
        passengerId: true,
    },
});

const resolveOutstationDistanceAndDuration = async ({ pickupLocation, dropLocation, tripMode, merchantId = null }) => {
    let distance = 0;
    let duration = 0;

    if (pickupLocation?.latitude != null && pickupLocation?.longitude != null && dropLocation?.latitude != null && dropLocation?.longitude != null) {
        try {
            const routeData = await getGoogleDrivingDistanceAndDuration(
                { latitude: Number(pickupLocation.latitude), longitude: Number(pickupLocation.longitude) },
                { latitude: Number(dropLocation.latitude), longitude: Number(dropLocation.longitude) },
                merchantId
            );
            distance = Number(routeData?.distance || 0);
            duration = Number(routeData?.duration || 0);
        } catch {
            distance = calculateDistanceKm(pickupLocation, dropLocation);
            duration = distance * 2;
        }

        if (!distance || distance <= 0) {
            distance = calculateDistanceKm(pickupLocation, dropLocation);
        }
        if (!duration || duration <= 0) {
            duration = distance * 2;
        }
    }

    const isRoundTrip = String(tripMode || '').toUpperCase() === 'ROUND_TRIP';
    const estimatedDistanceKm = decimalTwo(isRoundTrip ? distance * 2 : distance);
    const estimatedDuration = Math.max(1, Math.round(isRoundTrip ? duration * 2 : duration));

    return {
        estimatedDistanceKm,
        estimatedDuration,
    };
};

const calculateOutstationFare = async ({ pickupLocation, dropLocation, tripMode, tipAmount = 0, pricingRule = null, merchantId = null }) => {
    const {
        estimatedDistanceKm: effectiveDistance,
        estimatedDuration: effectiveDuration,
    } = await resolveOutstationDistanceAndDuration({
        pickupLocation,
        dropLocation,
        tripMode,
        merchantId,
    });
    const pricingConfig = pricingRule?.pricingConfig || {};

    const pricingBreakdown = calculatePricingBreakdownFromRule({
        pricingRule: pricingRule || { serviceType: { code: 'OUTSTATION' }, pricingConfig },
        distanceKm: effectiveDistance,
        durationMin: effectiveDuration,
        waitingMin: 0,
        tripMode,
    });

    const baseFare = decimalTwo(pricingBreakdown.baseFare || 0);
    const distanceCharge = decimalTwo(pricingBreakdown.distanceCharge || 0);
    const timeCharge = decimalTwo(pricingBreakdown.timeCharge || 0);
    const waitingCharge = decimalTwo(pricingBreakdown.waitingCharge || 0);
    const driverAllowance = decimalTwo(pricingBreakdown.driverAllowance || 0);
    const tollEstimate = decimalTwo(Number(pricingConfig.tollEstimatePerKm ? effectiveDistance * Number(pricingConfig.tollEstimatePerKm) : 0));
    const parkingEstimate = decimalTwo(Number(pricingConfig.parkingCharge || 0));
    const nightCharge = decimalTwo(pricingBreakdown.nightCharge || 0);
    const haltCharge = decimalTwo(pricingBreakdown.haltCharge || 0);
    const weatherCharge = decimalTwo(pricingBreakdown.weatherCharge || 0);
    const peakHourCharge = decimalTwo(pricingBreakdown.peakHourCharge || 0);
    const freeTime = decimalTwo(pricingBreakdown.freeTime || 0);
    const subtotal = decimalTwo(pricingBreakdown.subtotal || 0);
    const finalFare = decimalTwo(subtotal + decimalTwo(tipAmount));

    return {
        estimatedDistanceKm: decimalTwo(effectiveDistance),
        estimatedDuration: effectiveDuration,
        baseFare,
        distanceCharge,
        timeCharge,
        waitingCharge,
        driverAllowance,
        tollEstimate,
        parkingEstimate,
        nightCharge,
        haltCharge,
        weatherCharge,
        peakHourCharge,
        freeTime,
        fare: subtotal,
        subtotal,
        finalFare,
        pricingRule: pricingRule ? {
            pricingRuleId: pricingRule.pricingRuleId,
            pricingKey: pricingRule.pricingKey,
            scope: pricingRule.scope,
            version: pricingRule.version,
            pricingConfig: pricingRule.pricingConfig || {},
        } : null,
    };
};

const resolveOutstationPromoFareData = async ({ passengerId, promoCode: inputPromoCode, promoCodeId, merchantId, stateId, cityId, orderAmount }) => {
    const promoIdentifier = inputPromoCode || promoCodeId;
    if (!promoIdentifier) {
        return {
            promoCodeId: null,
            promoCode: null,
            discount: 0,
            finalFare: promoDecimalTwo(orderAmount),
        };
    }

    const serviceTypeId = await getOutstationServiceTypeId();

    const promoExpiryThreshold = getExpiryLookupThreshold();
    const promoRecord = await prisma.promoCode.findFirst({
        where: {
            ...(merchantId ? { merchantId } : {}),
            isEnabled: true,
            expiryDate: { gte: promoExpiryThreshold },
            OR: [
                { code: { equals: promoIdentifier, mode: 'insensitive' } },
                { id: promoIdentifier },
            ],
        },
        include: {
            _count: {
                select: {
                    usages: true,
                },
            },
        },
    });

    if (!promoRecord) {
        const rawCouponRecord = await prisma.coupon.findFirst({
            where: {
                ...(merchantId ? { merchantId } : {}),
                isUsed: false,
                expiryDate: { gte: promoExpiryThreshold },
                OR: [
                    { id: promoIdentifier },
                    { couponCode: { equals: promoIdentifier, mode: 'insensitive' } },
                ],
                ...(passengerId ? { passengerId } : {}),
            },
        });
        const couponRecord = rawCouponRecord && !isExpiryDateExpired(rawCouponRecord.expiryDate) ? rawCouponRecord : null;

        if (couponRecord) {
            const discount = Math.min(orderAmount, promoToNumber(couponRecord.discountValue));
            return {
                couponId: couponRecord.id,
                coupon: couponRecord,
                promoCodeId: null,
                promoCode: null,
                discount,
                finalFare: promoDecimalTwo(orderAmount - discount),
                isCoupon: true,
            };
        }

        return {
            invalid: true,
            message: 'Invalid promo code.',
        };
    }

    const usedByPassengerCount = passengerId
        ? await prisma.adminPromoUsage.count({
            where: {
                promoCodeId: promoRecord.id,
                passengerId,
            },
        })
        : 0;

    const applicability = validatePromoApplicability({
        promoCode: promoRecord,
        serviceTypeId,
        bookingStateId: stateId,
        bookingCityId: cityId,
        orderAmount,
        usedCount: promoRecord?._count?.usages || 0,
        usedByPassengerCount,
    });

    if (!applicability.valid) {
        return {
            invalid: true,
            message: applicability.message,
        };
    }

    const discount = calculatePromoDiscount({
        promoCode: promoRecord,
        amount: orderAmount,
    });

    return {
        promoCodeId: promoRecord.id,
        promoCode: promoRecord,
        discount,
        finalFare: promoDecimalTwo(orderAmount - discount),
    };
};

const upsertPromoUsage = async ({ tx = prisma, promoCodeId, passengerId, bookingId, discountAmount }) => {
    if (!promoCodeId) {
        await tx.adminPromoUsage.deleteMany({
            where: {
                bookingId,
                passengerId,
            },
        });
        return;
    }

    await tx.adminPromoUsage.upsert({
        where: {
            bookingId,
        },
        update: {
            promoCodeId,
            discountAmount,
            usedAt: new Date(),
        },
        create: {
            promoCodeId,
            passengerId,
            bookingId,
            discountAmount,
            usedAt: new Date(),
        },
    });
};


export const outstationRideFareEstimateHelper = async (user, body, merchantId = null) => {
    try {
        if (!(await isPlatformFeatureEnabled('service.outstation_rides', true))) {
            return returnFormatter(false, serviceCurrentlyDisabledMessage, null);
        }

        const validation = estimateSchema.safeParse(body);

        if (!validation.success) {
            return returnFormatter(false, validationFailedMessage, validation.error.issues);
        }

        const isBookNow = validation.data.bookingMode === 'BOOK_NOW' || validation.data.isScheduled === false;
        const normalizedInput = {
            ...validation.data,
            departureDate: validation.data.departureDate || (isBookNow ? new Date().toISOString() : undefined),
        };
        if (!normalizedInput.departureDate) {
            return returnFormatter(false, invalidOutstationScheduleMessage, null);
        }

        const payload = outstationRideFareEstimateFormatter(normalizedInput);

        const dateError = validateTripDates({ departureDate: payload.departureDate, isBookNow });
        if (dateError) {
            return returnFormatter(false, dateError, null);
        }

        const pickupLocationIdentity = await resolveLocationIdentity(
            payload.pickupLocation,
            payload.stateId || null,
            payload.cityId || null,
        );
        const dropLocationIdentity = await resolveLocationIdentity(payload.dropLocation);
        const outstationServiceType = await getUserServiceTypeByCode('OUTSTATION');

        if (!outstationServiceType) {
            return returnFormatter(false, outstationRideCreationFailedMessage, null);
        }

        const effectiveMerchantId = merchantId || user?.merchantId || null;

        let pricingRule = null;
        let pricingResolution = null;
        let resolvedLegacyCategoryId = null;
        if (payload.routeId) {
            const vCatCtx = await resolveVehicleCategoryContext(payload.vehicleCategoryId);
            if (vCatCtx?.legacyVehicleCategoryId) resolvedLegacyCategoryId = vCatCtx.legacyVehicleCategoryId;
            const route = await prisma.intercityRoute.findFirst({
                where: { id: payload.routeId, status: 'ACTIVE' },
                include: { originCity: { include: { state: true } }, destinationCity: { include: { state: true } }, fares: true },
            });
            if (route) {
                const routeFareRecord = route.fares.find((f) =>
                    f.vehicleCategoryId === payload.vehicleCategoryId ||
                    (vCatCtx?.vehicleCategoryId && f.vehicleCategoryId === vCatCtx.vehicleCategoryId) ||
                    (vCatCtx?.legacyVehicleCategoryId && f.vehicleCategoryId === vCatCtx.legacyVehicleCategoryId) ||
                    f.categoryName.toLowerCase().trim() === String(payload.vehicleCategoryId).toLowerCase().trim() ||
                    (vCatCtx?.vehicleCategory?.name && f.categoryName.toLowerCase().trim() === vCatCtx.vehicleCategory.name.toLowerCase().trim())
                );
                if (routeFareRecord) {
                    const isRoundTrip = payload.tripMode === 'ROUND_TRIP';
                    const fixedFare = isRoundTrip ? Number(routeFareRecord.roundTripPrice) : Number(routeFareRecord.oneWayPrice);
                    pricingRule = {
                        id: `route_${route.id}`,
                        pricingRuleId: `route_${route.id}`,
                        name: `Route: ${route.originCity?.name} to ${route.destinationCity?.name}`,
                        pricingConfig: { baseFare: fixedFare },
                        serviceType: { code: 'OUTSTATION' },
                        isRouteFare: true,
                        fixedFare,
                    };
                }
            }
        }

        if (!pricingRule) {
            pricingResolution = await resolveApplicablePricingRule({
                merchantId: effectiveMerchantId,
                stateId: pickupLocationIdentity.stateId,
                cityId: pickupLocationIdentity.cityId,
                serviceTypeId: outstationServiceType.id,
                vehicleCategoryId: payload.vehicleCategoryId,
            });

            if (!pricingResolution.status || !pricingResolution.data?.pricingRule) {
                return returnFormatter(false, pricingResolution.message || outstationRideCreationFailedMessage, null);
            }
            pricingRule = pricingResolution.data.pricingRule;
        }

        let fareData;
        if (pricingRule.isRouteFare) {
            const routeMetrics = await resolveOutstationDistanceAndDuration({
                pickupLocation: payload.pickupLocation,
                dropLocation: payload.dropLocation,
                tripMode: payload.tripMode,
                merchantId: effectiveMerchantId,
            });
            fareData = {
                estimatedDistanceKm: routeMetrics.estimatedDistanceKm,
                estimatedDuration: routeMetrics.estimatedDuration,
                baseFare: pricingRule.fixedFare,
                distanceCharge: 0,
                timeCharge: 0,
                waitingCharge: 0,
                driverAllowance: 0,
                tollEstimate: 0,
                parkingEstimate: 0,
                nightCharge: 0,
                freeTime: 0,
                fare: pricingRule.fixedFare,
                subtotal: pricingRule.fixedFare,
                finalFare: pricingRule.fixedFare,
            };
        } else {
            fareData = await calculateOutstationFare({ ...payload, pricingRule, merchantId: effectiveMerchantId });
        }
        const promoFareData = await resolveOutstationPromoFareData({
            passengerId: resolveUserId(user),
            promoCode: payload.promoCode || payload.promoCodeId,
            promoCodeId: payload.promoCodeId || payload.promoCode,
            merchantId: effectiveMerchantId,
            stateId: pickupLocationIdentity.stateId,
            cityId: pickupLocationIdentity.cityId,
            orderAmount: fareData.subtotal,
        });

        if (promoFareData.invalid) {
            return returnFormatter(false, promoFareData.message, null);
        }

        const platformFeeConfig = await resolveActivePlatformFeeConfig();
        const platformFee = platformFeeConfig.isActive && platformFeeConfig.platformFee > 0
            ? decimalTwo(platformFeeConfig.platformFee)
            : 0;
        const platformFeeGst = platformFee > 0 && platformFeeConfig.gstOnPlatformFee > 0
            ? decimalTwo((platformFee * platformFeeConfig.gstOnPlatformFee) / 100)
            : 0;
        const totalPlatformFee = decimalTwo(platformFee + platformFeeGst);

        const calculatedFinalFare = promoDecimalTwo(promoFareData.finalFare + decimalTwo(payload.tipAmount) + totalPlatformFee);

        return returnFormatter(true, outstationRideFareEstimatedSuccessfullyMessage, {
            ...payload,
            stateId: pickupLocationIdentity.stateId,
            pickupCityId: pickupLocationIdentity.cityId,
            dropCityId: dropLocationIdentity.cityId,
            estimatedDistance: fareData.estimatedDistanceKm,
            estimatedDistanceKm: fareData.estimatedDistanceKm,
            estimatedDuration: fareData.estimatedDuration ?? null,
            estimatedDurationMin: fareData.estimatedDuration ?? null,
            baseFare: fareData.baseFare,
            distanceCharge: fareData.distanceCharge,
            timeCharge: fareData.timeCharge,
            waitingCharge: fareData.waitingCharge,
            driverAllowance: fareData.driverAllowance,
            tollEstimate: fareData.tollEstimate,
            parkingEstimate: fareData.parkingEstimate,
            nightCharge: fareData.nightCharge,
            freeTime: fareData.freeTime,
            fare: fareData.fare,
            discount: promoFareData.discount,
            promoCodeId: promoFareData.promoCodeId || null,
            couponId: promoFareData.couponId || null,
            subtotal: fareData.subtotal,
            platformFee,
            platformFeeGst,
            finalFare: calculatedFinalFare,
            pricingRuleId: pricingRule?.pricingRuleId || pricingResolution?.data?.pricingRule?.pricingRuleId || null,
            pricingScope: pricingRule?.scope || (pricingRule?.isRouteFare ? 'ROUTE' : null) || pricingResolution?.data?.pricingRule?.scope || null,
            legacyVehicleCategoryId: resolvedLegacyCategoryId || pricingResolution?.data?.legacyVehicleCategoryId || null,
            fareBreakdown: {
                ...fareData,
                estimatedDistanceKm: fareData.estimatedDistanceKm,
                estimatedDuration: fareData.estimatedDuration ?? null,
                durationMin: fareData.estimatedDuration ?? null,
                discount: promoFareData.discount,
                platformFee,
                platformFeeGst,
                finalFare: calculatedFinalFare,
                pricingRule: pricingRule?.isRouteFare ? pricingRule : (pricingResolution?.data?.pricingRule ? buildPricingRuleSnapshot(pricingResolution.data.pricingRule) : null),
                revenue: {
                    platformFee,
                    gstOnPlatformFee: platformFeeConfig.gstOnPlatformFee,
                    platformFeeGst,
                },
            },
            appliedPromo: promoFareData.promoCode
                ? {
                    id: promoFareData.promoCode.id,
                    code: promoFareData.promoCode.code,
                    title: promoFareData.promoCode.title,
                    discountType: promoFareData.promoCode.discountType,
                    discountValue: Number(promoFareData.promoCode.discountValue || 0),
                    maxDiscountAmount: promoFareData.promoCode.maxDiscountAmount ? Number(promoFareData.promoCode.maxDiscountAmount) : null,
                    discountAmount: promoFareData.discount,
                    isCoupon: false,
                }
                : promoFareData.coupon
                    ? {
                        id: promoFareData.coupon.id,
                        couponId: promoFareData.coupon.id,
                        code: promoFareData.coupon.couponCode,
                        title: promoFareData.coupon.title || null,
                        discountType: 'FIXED',
                        discountValue: promoToNumber(promoFareData.coupon.discountValue),
                        maxDiscountAmount: promoToNumber(promoFareData.coupon.discountValue),
                        discountAmount: promoFareData.discount,
                        isCoupon: true,
                    }
                    : null,
        });
    } catch (error) {
        console.error('outstationRideFareEstimateHelper error :', error);
        return returnFormatter(false, outstationRideCreationFailedMessage, error);
    }
};

export const bookOutstationRideHelper = async (user, body, merchantId = null) => {
    try {
        if (!(await isPlatformFeatureEnabled('service.outstation_rides', true))) {
            return returnFormatter(false, serviceCurrentlyDisabledMessage, null);
        }

        const validation = createSchema.safeParse(body);

        if (!validation.success) {
            return returnFormatter(false, validationFailedMessage, validation.error.issues);
        }

        const passenger = await getPassengerProfile(resolveUserId(user));
        //   if (!passenger) {
        //       return returnFormatter(false, passengerProfileNotFoundMessage, null);
        //   }

        const payload = validation.data;
        const paymentGate = await assertPaymentMethodEnabled(payload.paymentMethod, paymentMethodDisabledMessage);
        if (!paymentGate.status) {
            return paymentGate;
        }
        const effectiveMerchantId = merchantId || user?.merchantId || null;
        const effectiveUser = { ...(user || {}), merchantId: effectiveMerchantId };
        const estimateResult = await outstationRideFareEstimateHelper(effectiveUser, payload, effectiveMerchantId);
        if (!estimateResult.status) {
            return estimateResult;
        }

        const estimateData = estimateResult.data;
        const bookingId = createBookingId();

        let targetVehicleCategoryId = estimateData.legacyVehicleCategoryId || payload.vehicleCategoryId;
        const existsInVehicleCategory = await prisma.vehicleCategory.findUnique({
            where: { id: targetVehicleCategoryId },
            select: { id: true },
        });
        if (!existsInVehicleCategory) {
            const vCatCtx = await resolveVehicleCategoryContext(targetVehicleCategoryId);
            if (vCatCtx?.legacyVehicleCategoryId) targetVehicleCategoryId = vCatCtx.legacyVehicleCategoryId;
        }

        const isBookNow = payload.bookingMode === 'BOOK_NOW' || payload.isScheduled === false;
        const resolvedDepartureDate = payload.departureDate || (isBookNow ? new Date().toISOString() : undefined);
        const isScheduledRide = !isBookNow;

        const bookingData = createOutstationRideBookingFormatter({
            bookingId,
            displayId: await generateUniqueBookingDisplayId('OUTSTATION', prisma),
            passengerId: resolveUserId(user),
            vehicleCategoryId: targetVehicleCategoryId,
            pickupLocation: payload.pickupLocation,
            dropLocation: payload.dropLocation,
            pickupCityId: estimateData.pickupCityId || null,
            dropCityId: estimateData.dropCityId || null,
            stateId: estimateData.stateId,
            paymentMethod: payload.paymentMethod,
            estimatedDistance: estimateData.estimatedDistance,
            bookingDuration: estimateData.estimatedDuration ?? null,
            fare: estimateData.fare,
            discount: estimateData.discount,
            subtotal: estimateData.subtotal,
            finalFare: estimateData.finalFare,
            promoCodeId: estimateData.promoCodeId || null,
            tipAmount: payload.tipAmount,
            departureDate: resolvedDepartureDate,
            isScheduled: isScheduledRide,
            tripMode: payload.tripMode,
            pricingRuleId: estimateData.pricingRuleId || null,
            pricingScope: estimateData.pricingScope || null,
            pricingVersion: estimateData.fareBreakdown?.pricingRule?.version ?? null,
            pricingSnapshot: estimateData.fareBreakdown?.pricingRule || null,
            fareBreakdownSnapshot: estimateData.fareBreakdown || null,
            advanceAmount: payload.advanceAmount,
            advancePaymentMethod: payload.advancePaymentMethod,
            advancePaymentStatus: payload.advancePaymentStatus,
            bookedFor: payload.bookedFor || 'SELF',
            bookedForName: payload.bookedForName || null,
            bookedForPhone: payload.bookedForPhone || null,
            bookedForEmail: payload.bookedForEmail || null,
            routeId: payload.routeId || null,
        });

        const rideDetailData = createOutstationRideDetailFormatter({
            bookingId,
            tripMode: payload.tripMode,
            pickupLocation: payload.pickupLocation,
            dropLocation: payload.dropLocation,
            departureDate: resolvedDepartureDate,
            isScheduled: isScheduledRide,
            estimatedDistanceKm: estimateData.estimatedDistanceKm,
            baseFare: estimateData.baseFare,
            nightCharge: estimateData.nightCharge,
            routeId: payload.routeId || null,
        });

        await prisma.$transaction(async (tx) => {
            await tx.booking.create({
                data: {
                    ...bookingData,
                    ...(effectiveMerchantId ? { merchantId: effectiveMerchantId } : {}),
                },
            });
            await tx.outstationRideDetail.create({ data: rideDetailData });
            await tx.outstationRideStatusLog.create({
                data: outstationRideStatusLogFormatter({
                    bookingId,
                    status: isScheduledRide ? 'SCHEDULED' : 'BOOKED',
                    note: isScheduledRide ? OUTSTATION_CREATED_LOG_NOTE : 'Outstation ride booked successfully.',
                    updatedByType: 'PASSENGER',
                    updatedById: resolveUserId(user),
                }),
            });

            if (estimateData.couponId) {
                await tx.coupon.update({
                    where: { id: estimateData.couponId },
                    data: { isUsed: true, usedAt: new Date() },
                });
            } else {
                await upsertPromoUsage({
                    tx,
                    promoCodeId: estimateData.promoCodeId || null,
                    passengerId: resolveUserId(user),
                    bookingId,
                    discountAmount: estimateData.discount || 0,
                });
            }
        });

        const booking = await prisma.booking.findFirst({
            where: {
                bookingId: bookingId,
                passengerId: resolveUserId(user),
                bookingType: 'OUTSTATION',
                ...(effectiveMerchantId ? { merchantId: effectiveMerchantId } : {}),
            },
            include: bookingInclude,
        });

        if (!payload?.skipDispatch) {
            await dispatchBookingToDrivers(booking.bookingId);
        }

        return returnFormatter(true, outstationRideBookedSuccessfullyMessage, outstationRideResponseFormatter(booking));
    } catch (error) {
        console.error('bookOutstationRideHelper error :', error);
        return returnFormatter(false, outstationRideCreationFailedMessage, error);
    }
};

export const updateOutstationRideHelper = async (user, body) => {
    try {
        const validation = updateSchema.safeParse(body);
        if (!validation.success) {
            return returnFormatter(false, validationFailedMessage, validation.error.issues);
        }

        const payload = validation.data;
        const booking = await prisma.booking.findFirst({
            where: {
                bookingId: payload.bookingId,
                passengerId: resolveUserId(user),
                bookingType: 'OUTSTATION',
                ...(user?.merchantId ? { merchantId: user.merchantId } : {}),
            },
            include: {
                outstationRideDetail: true,
            },
        });

        if (!booking) {
            return returnFormatter(false, outstationRideNotFoundMessage, null);
        }

        if (
            booking.driverId ||
            !USER_UPDATE_ALLOWED_BOOKING_STATUSES.includes(booking.status)
        ) {
            return returnFormatter(false, outstationRideUpdateNotAllowedMessage, null);
        }

        const mergedPayload = {
            vehicleCategoryId: booking.vehicleCategoryId,
            stateId: payload.stateId || booking.stateId || null,
            cityId: payload.cityId || booking.pickupCityId || null,
            pickupLocation: payload.pickupLocation || {
                latitude: Number(booking.pickupLat),
                longitude: Number(booking.pickupLong),
                address: booking.pickupAddress,
            },
            dropLocation: payload.dropLocation || {
                latitude: Number(booking.dropLat),
                longitude: Number(booking.dropLong),
                address: booking.dropAddress,
            },
            tripMode: payload.tripMode || booking.outstationRideDetail?.tripMode,
            departureDate: payload.departureDate || booking.outstationRideDetail?.departureDate?.toISOString(),
            promoCodeId: payload.promoCodeId === undefined ? booking.promoCodeId : payload.promoCodeId,
            tipAmount: payload.tipAmount ?? Number(booking.tipAmount || 0),
        };

        const estimateResult = await outstationRideFareEstimateHelper(user, mergedPayload);
        if (!estimateResult.status) {
            return estimateResult;
        }

        const estimateData = estimateResult.data;

        await prisma.$transaction(async (tx) => {
            await tx.booking.update({
                where: {
                    bookingId: payload.bookingId,
                },
                data: {
                    ...updateOutstationRideBookingFormatter({
                        ...payload,
                        stateId: estimateData.stateId,
                        tripMode: mergedPayload.tripMode,
                    }),
                    estimatedDistance: estimateData.estimatedDistance,
                    bookingDuration: estimateData.estimatedDuration ?? null,
                    fare: estimateData.fare,
                    discount: estimateData.discount,
                    subtotal: estimateData.subtotal,
                    finalFare: estimateData.finalFare,
                    driverAllowance: estimateData.driverAllowance,
                    pricingRuleId: estimateData.pricingRuleId || booking.pricingRuleId || null,
                    pricingScope: estimateData.pricingScope || booking.pricingScope || null,
                    pricingVersion: estimateData.fareBreakdown?.pricingRule?.version ?? booking.pricingVersion ?? null,
                    pricingSnapshot: estimateData.fareBreakdown?.pricingRule || booking.pricingSnapshot || null,
                    fareBreakdownSnapshot: estimateData.fareBreakdown || booking.fareBreakdownSnapshot || null,
                    pickupCityId: estimateData.pickupCityId || booking.pickupCityId || null,
                    dropCityId: estimateData.dropCityId || booking.dropCityId || null,
                },
            });

            await tx.outstationRideDetail.update({
                where: {
                    bookingId: payload.bookingId,
                },
                data: updateOutstationRideDetailFormatter({
                    ...payload,
                    pickupLocation: mergedPayload.pickupLocation,
                    dropLocation: mergedPayload.dropLocation,
                    estimatedDistanceKm: estimateData.estimatedDistanceKm,
                    baseFare: estimateData.baseFare,
                    nightCharge: estimateData.nightCharge,
                }),
            });

            await tx.outstationRideStatusLog.create({
                data: outstationRideStatusLogFormatter({
                    bookingId: payload.bookingId,
                    status: 'SCHEDULED',
                    note: OUTSTATION_UPDATED_LOG_NOTE,
                    updatedByType: 'PASSENGER',
                    updatedById: resolveUserId(user),
                }),
            });

            await upsertPromoUsage({
                tx,
                promoCodeId: mergedPayload.promoCodeId || null,
                passengerId: booking.passengerId,
                bookingId: payload.bookingId,
                discountAmount: estimateData.discount || 0,
            });
        });

        const updatedBooking = await prisma.booking.findFirst({
            where: {
                bookingId: payload.bookingId,
                passengerId: resolveUserId(user),
                bookingType: 'OUTSTATION',
                ...(user?.merchantId ? { merchantId: user.merchantId } : {}),
            },
            include: bookingInclude,
        });

        return returnFormatter(true, outstationRideUpdatedSuccessfullyMessage, outstationRideResponseFormatter(updatedBooking));
    } catch (error) {
        console.error('updateOutstationRideHelper error :', error);
        return returnFormatter(false, outstationRideUpdateFailedMessage, error);
    }
};

export const getOutstationRideDetailsHelper = async (user, bookingId) => {
    try {
        const validation = bookingIdSchema.safeParse({ bookingId });
        if (!validation.success) {
            return returnFormatter(false, validationFailedMessage, validation.error.issues);
        }

        const booking = await prisma.booking.findFirst({
            where: {
                bookingId: bookingId,
                passengerId: resolveUserId(user),
                bookingType: 'OUTSTATION',
                ...(user?.merchantId ? { merchantId: user.merchantId } : {}),
            },
            include: bookingInclude,
        });

        if (!booking) {
            return returnFormatter(false, outstationRideNotFoundMessage, null);
        }

        return returnFormatter(true, outstationRideFetchedSuccessfullyMessage, outstationRideResponseFormatter(booking));
    } catch (error) {
        console.error('getOutstationRideDetailsHelper error :', error);
        return returnFormatter(false, outstationRideFetchFailedMessage, error);
    }
};

export const getOutstationRideHistoryHelper = async (user, query = {}) => {
    try {
        const page = Number(query?.page) || 1;
        const limit = Number(query?.limit) || 10;
        const skip = (page - 1) * limit;
        const search = query?.search?.trim() || "";

        let fromDate = undefined;
        let toDate = undefined;
        if (query?.fromDate) {
            const parsed = new Date(query.fromDate);
            if (!Number.isNaN(parsed.getTime())) {
                fromDate = parsed;
            }
        }
        if (query?.toDate) {
            const parsed = new Date(query.toDate);
            if (!Number.isNaN(parsed.getTime())) {
                const toDateEnd = new Date(parsed);
                toDateEnd.setHours(23, 59, 59, 999);
                toDate = toDateEnd;
            }
        }

        const where = {
            passengerId: resolveUserId(user),
            bookingType: 'OUTSTATION',
            ...(user?.merchantId ? { merchantId: user.merchantId } : {}),
        };

        if (fromDate || toDate) {
            where.createdAt = {
                ...(fromDate ? { gte: fromDate } : {}),
                ...(toDate ? { lte: toDate } : {}),
            };
        }

        if (search) {
            where.OR = [
                { bookingId: { contains: search, mode: 'insensitive' } },
                { displayId: { contains: search, mode: 'insensitive' } },
                { pickupAddress: { contains: search, mode: 'insensitive' } },
                { dropAddress: { contains: search, mode: 'insensitive' } }
            ];
        }

        const [bookings, total] = await Promise.all([
            prisma.booking.findMany({
                where,
                skip,
                take: limit,
                orderBy: {
                    createdAt: 'desc',
                },
                include: bookingInclude,
            }),
            prisma.booking.count({ where }),
        ]);

        return returnFormatter(
            true,
            outstationRideHistoryFetchedSuccessfullyMessage,
            {
                rows: outstationRideListResponseFormatter(bookings),
                summary: {
                    page,
                    limit,
                    total,
                    totalPages: Math.ceil(total / limit) || 1
                }
            }
        );
    } catch (error) {
        console.error('getOutstationRideHistoryHelper error :', error);
        return returnFormatter(false, outstationRideHistoryFetchFailedMessage, error);
    }
};

export const cancelOutstationRideHelper = async (user, body) => {
    try {
        const validation = cancelSchema.safeParse(body);
        if (!validation.success) {
            return returnFormatter(false, validationFailedMessage, validation.error.issues);
        }

        const payload = validation.data;
        const resolvedReason = payload.cancellationReason
            || payload.cancelReason
            || payload.reason
            || body?.cancellationReason
            || body?.cancelReason
            || body?.reason
            || 'Cancelled by passenger';
        payload.cancellationReason = resolvedReason;
        payload.cancelReason = resolvedReason;
        payload.reason = resolvedReason;
        const booking = await prisma.booking.findFirst({
            where: {
                bookingId: payload.bookingId,
                passengerId: resolveUserId(user),
                bookingType: 'OUTSTATION',
                ...(user?.merchantId ? { merchantId: user.merchantId } : {}),
            },
            include: {
                outstationRideDetail: true,
            },
        });

        if (!booking) {
            return returnFormatter(false, outstationRideNotFoundMessage, null);
        }

        if (!PRE_START_CANCELLABLE_BOOKING_STATUSES.includes(booking.status)) {
            return returnFormatter(false, invalidOutstationRideStatusMessage, null);
        }

        await prisma.$transaction(async (tx) => {
            await tx.booking.update({
                where: {
                    bookingId: payload.bookingId,
                },
                data: {
                    ...cancelOutstationRideFormatter(payload),
                    driverId: null,
                    vehicleId: null,
                    acceptedAt: null,
                    cancelledAt: new Date(),
                },
            });

            await tx.outstationRideDetail.update({
                where: {
                    bookingId: payload.bookingId,
                },
                data: {
                    currentStage: 'CANCELLED',
                    isPaused: false,
                    pausedAt: null,
                    pausedReason: null,
                    pausedFromStage: null,
                },
            });

            await tx.outstationRideStatusLog.create({
                data: outstationRideStatusLogFormatter({
                    bookingId: payload.bookingId,
                    status: 'CANCELLED',
                    note: payload.cancellationReason || OUTSTATION_CANCELLED_LOG_NOTE,
                    updatedByType: 'PASSENGER',
                    updatedById: resolveUserId(user),
                }),
            });

            await releaseRewardRedemptionForBooking({
                userId: resolveUserId(user),
                bookingId: payload.bookingId,
                tx,
            });

            await tx.booking.update({
                where: {
                    bookingId: payload.bookingId,
                },
                data: {
                    appliedRewardCoins: 0,
                    rewardDiscountAmount: 0,
                },
            });

            if (
                booking.driverId &&
                DRIVER_RELEASE_ON_PASSENGER_CANCEL_STATUSES.includes(booking.status)
            ) {
                await syncDriverAvailability(booking.driverId, tx);
            }
        });

        const cancelledBooking = await prisma.booking.findFirst({
            where: {
                bookingId: payload.bookingId,
                passengerId: resolveUserId(user),
                bookingType: 'OUTSTATION',
                ...(user?.merchantId ? { merchantId: user.merchantId } : {}),
            },
            include: bookingInclude,
        });

        await closeOpenBookingRequests(payload.bookingId, 'MISSED');
        const cancellationPayload = buildBookingCancellationPayload({
            bookingId: payload.bookingId,
            bookingType: cancelledBooking.bookingType,
            status: cancelledBooking.status,
            canceledBy: cancelledBooking.canceledBy,
            cancellationReason: cancelledBooking.cancellationReason || payload.cancellationReason,
            cancelledAt: cancelledBooking.cancelledAt,
            extra: {
                isRoundTrip: cancelledBooking.isRoundTrip,
                currentStage: cancelledBooking.outstationRideDetail?.currentStage || null,
                isPaused: Boolean(cancelledBooking.outstationRideDetail?.isPaused),
            },
        });
        realtimeService.emitToPassenger(resolveUserId(user), 'booking.cancelled', cancellationPayload);
        realtimeService.emitToBooking(payload.bookingId, 'booking.cancelled', cancellationPayload);

        return returnFormatter(true, outstationRideCancelledSuccessfullyMessage, outstationRideResponseFormatter(cancelledBooking));
    } catch (error) {
        console.error('cancelOutstationRideHelper error :', error);
        return returnFormatter(false, outstationRideCancellationFailedMessage, error);
    }
};

export const getOutstationRideStatusHelper = async (user, bookingId) => {
    try {
        const rideResult = await getOutstationRideDetailsHelper(user, bookingId);
        if (!rideResult.status) {
            return rideResult;
        }

        const booking = rideResult.data;
        return returnFormatter(true, outstationRideStatusFetchedSuccessfullyMessage, buildOutstationTrackingPayload(booking));
    } catch (error) {
        console.error('getOutstationRideStatusHelper error :', error);
        return returnFormatter(false, outstationRideStatusFetchFailedMessage, error);
    }
};

export const getOutstationRideTrackingHelper = async (user, bookingId) => {
    try {
        const rideResult = await getOutstationRideDetailsHelper(user, bookingId);
        if (!rideResult.status) {
            return rideResult;
        }

        const booking = rideResult.data;
        return returnFormatter(true, outstationRideTrackingFetchedSuccessfullyMessage, buildOutstationTrackingPayload(booking));
    } catch (error) {
        console.error('getOutstationRideTrackingHelper error :', error);
        return returnFormatter(false, outstationRideTrackingFetchFailedMessage, error);
    }
};

const pauseEligibleStages = ['ACCEPTED', 'SCHEDULED_CONFIRMED', 'ARRIVED', 'IN_PROGRESS', 'RETURN_IN_PROGRESS'];

export const pauseOutstationRideHelper = async (user, body) => {
    try {
        if (!(await isPlatformFeatureEnabled('driver.pause_ride_shop_stop', true))) {
            return returnFormatter(false, driverPauseRideDisabledMessage, null);
        }

        const validation = pauseSchema.safeParse(body);
        if (!validation.success) {
            return returnFormatter(false, validationFailedMessage, validation.error.issues);
        }

        const { bookingId, pauseReason } = validation.data;
        const booking = await prisma.booking.findFirst({
            where: {
                bookingId: bookingId,
                passengerId: resolveUserId(user),
                bookingType: 'OUTSTATION',
                ...(user?.merchantId ? { merchantId: user.merchantId } : {}),
            },
            include: {
                outstationRideDetail: true,
            },
        });

        if (!booking) {
            return returnFormatter(false, outstationRideNotFoundMessage, null);
        }

        if (!pauseEligibleStages.includes(booking.status) || booking.outstationRideDetail?.isPaused) {
            return returnFormatter(false, outstationRidePauseNotAllowedMessage, null);
        }

        const pausedFromStage = booking.outstationRideDetail?.currentStage || booking.status;

        await prisma.$transaction(async (tx) => {
            await tx.outstationRideDetail.update({
                where: {
                    bookingId,
                },
                data: {
                    isPaused: true,
                    pausedAt: new Date(),
                    pausedReason: pauseReason,
                    pausedFromStage,
                    currentStage: 'PAUSED',
                },
            });

            await tx.outstationRideStatusLog.create({
                data: outstationRideStatusLogFormatter({
                    bookingId,
                    status: 'PAUSED',
                    note: buildOutstationPauseLogNote(pauseReason),
                    updatedByType: 'PASSENGER',
                    updatedById: resolveUserId(user),
                }),
            });
        });

        const updatedBooking = await prisma.booking.findFirst({
            where: {
                bookingId: bookingId,
                passengerId: resolveUserId(user),
                bookingType: 'OUTSTATION',
                ...(user?.merchantId ? { merchantId: user.merchantId } : {}),
            },
            include: bookingInclude,
        });

        if (booking.driverId) {
            realtimeService.emitToDriver(booking.driverId, 'driver.booking.paused', {
                bookingId,
                isPaused: true,
                pausedReason: pauseReason,
                pausedAt: new Date(),
                currentStage: 'PAUSED',
            });
            realtimeService.emitToDriver(booking.driverId, 'driver.booking.updated', {
                bookingId,
                status: booking.status,
                isPaused: true,
                currentStage: 'PAUSED',
            });
            sendPushNotification(
                booking.driverId,
                roleEnum.DRIVER,
                'Ride Paused',
                `Passenger paused the ride: ${pauseReason || 'Halt break'}.`,
                {
                    type: 'driver.booking.paused',
                    bookingId,
                },
            ).catch(() => null);
        }

        realtimeService.emitToBooking(bookingId, 'booking.paused', {
            bookingId,
            isPaused: true,
            pausedReason: pauseReason,
            currentStage: 'PAUSED',
        });

        return returnFormatter(true, outstationRidePauseSuccessfullyMessage, outstationRideResponseFormatter(updatedBooking));
    } catch (error) {
        console.error('pauseOutstationRideHelper error :', error);
        return returnFormatter(false, outstationRidePauseFailedMessage, error);
    }
};

export const resumeOutstationRideHelper = async (user, body) => {
    try {
        if (!(await isPlatformFeatureEnabled('driver.pause_ride_shop_stop', true))) {
            return returnFormatter(false, driverPauseRideDisabledMessage, null);
        }

        const validation = resumeSchema.safeParse(body);
        if (!validation.success) {
            return returnFormatter(false, validationFailedMessage, validation.error.issues);
        }

        const { bookingId } = validation.data;
        const booking = await prisma.booking.findFirst({
            where: {
                bookingId: bookingId,
                passengerId: resolveUserId(user),
                bookingType: 'OUTSTATION',
                ...(user?.merchantId ? { merchantId: user.merchantId } : {}),
            },
            include: {
                outstationRideDetail: true,
            },
        });

        if (!booking) {
            return returnFormatter(false, outstationRideNotFoundMessage, null);
        }

        if (!booking.outstationRideDetail?.isPaused) {
            return returnFormatter(false, outstationRideResumeNotAllowedMessage, null);
        }

        const resumeStage = booking.outstationRideDetail?.pausedFromStage || booking.status;
        const pausedAt = booking.outstationRideDetail?.pausedAt;
        const sessionMinutes = pausedAt
            ? Math.max(Math.round((Date.now() - new Date(pausedAt).getTime()) / (60 * 1000)), 1)
            : 0;

        const currentSnap = typeof booking.fareBreakdownSnapshot === 'object' && booking.fareBreakdownSnapshot !== null
            ? { ...booking.fareBreakdownSnapshot }
            : {};
        const previousTotalHaltMinutes = Number(currentSnap.totalHaltMinutes || currentSnap.haltDurationMin || 0);
        const updatedTotalHaltMinutes = previousTotalHaltMinutes + sessionMinutes;
        const haltSessions = Array.isArray(currentSnap.haltSessions) ? [...currentSnap.haltSessions] : [];
        if (pausedAt) {
            haltSessions.push({
                pausedAt,
                resumedAt: new Date(),
                durationMinutes: sessionMinutes,
                reason: booking.outstationRideDetail?.pausedReason || 'Halt break',
                stage: resumeStage,
            });
        }
        currentSnap.totalHaltMinutes = updatedTotalHaltMinutes;
        currentSnap.haltDurationMin = updatedTotalHaltMinutes;
        currentSnap.haltSessions = haltSessions;

        await prisma.$transaction(async (tx) => {
            await tx.outstationRideDetail.update({
                where: {
                    bookingId,
                },
                data: {
                    isPaused: false,
                    pausedAt: null,
                    pausedReason: null,
                    pausedFromStage: null,
                    currentStage: resumeStage,
                },
            });

            await tx.booking.update({
                where: {
                    bookingId,
                },
                data: {
                    fareBreakdownSnapshot: currentSnap,
                },
            });

            await tx.outstationRideStatusLog.create({
                data: outstationRideStatusLogFormatter({
                    bookingId,
                    status: resumeStage,
                    note: sessionMinutes > 0 ? `Outstation ride resumed after ${sessionMinutes} mins halt` : OUTSTATION_RESUMED_LOG_NOTE,
                    updatedByType: 'PASSENGER',
                    updatedById: resolveUserId(user),
                }),
            });
        });

        const updatedBooking = await prisma.booking.findFirst({
            where: {
                bookingId: bookingId,
                passengerId: resolveUserId(user),
                bookingType: 'OUTSTATION',
                ...(user?.merchantId ? { merchantId: user.merchantId } : {}),
            },
            include: bookingInclude,
        });

        if (booking.driverId) {
            realtimeService.emitToDriver(booking.driverId, 'driver.booking.resumed', {
                bookingId,
                isPaused: false,
                currentStage: resumeStage,
                totalHaltMinutes: updatedTotalHaltMinutes,
            });
            realtimeService.emitToDriver(booking.driverId, 'driver.booking.updated', {
                bookingId,
                status: booking.status,
                isPaused: false,
                currentStage: resumeStage,
            });
            sendPushNotification(
                booking.driverId,
                roleEnum.DRIVER,
                'Ride Resumed',
                'Passenger resumed the ride. You may proceed.',
                {
                    type: 'driver.booking.resumed',
                    bookingId,
                },
            ).catch(() => null);
        }

        realtimeService.emitToBooking(bookingId, 'booking.resumed', {
            bookingId,
            isPaused: false,
            currentStage: resumeStage,
            totalHaltMinutes: updatedTotalHaltMinutes,
        });

        return returnFormatter(true, outstationRideResumeSuccessfullyMessage, outstationRideResponseFormatter(updatedBooking));
    } catch (error) {
        console.error('resumeOutstationRideHelper error :', error);
        return returnFormatter(false, outstationRideResumeFailedMessage, error);
    }
};

export const applyOutstationRidePromoHelper = async (user, body) => {
    try {
        if (!(await isPlatformFeatureEnabled('promo.code', true))) {
            return returnFormatter(false, promoCodeDisabledMessage, null);
        }

        const validationResult = applyPromoSchema.safeParse(body);

        if (!validationResult.success) {
            return returnFormatter(false, validationFailedMessage, validationResult.error.issues);
        }

        const { bookingId, promoCode, promoCodeId } = validationResult.data;
        const promoIdentifier = promoCode || promoCodeId;

        if (!promoIdentifier) {
            return returnFormatter(false, invalidPromoCodeMessage, null);
        }

        const booking = await prisma.booking.findFirst({
            where: {
                bookingId: bookingId,
                passengerId: resolveUserId(user),
                bookingType: 'OUTSTATION',
                ...(user?.merchantId ? { merchantId: user.merchantId } : {}),
            },
        });

        if (!booking) {
            return returnFormatter(false, outstationRideNotFoundMessage, null);
        }

        const promo = await prisma.promoCode.findFirst({
            where: {
                ...(booking.merchantId ? { merchantId: booking.merchantId } : {}),
                isEnabled: true,
                expiryDate: { gte: new Date() },
                OR: [
                    { code: { equals: promoIdentifier, mode: 'insensitive' } },
                    { id: promoIdentifier },
                ],
            },
            include: {
                _count: {
                    select: {
                        usages: true,
                    },
                },
            },
        });

        if (!promo) {
            const couponRecord = await prisma.coupon.findFirst({
                where: {
                    ...(booking.merchantId ? { merchantId: booking.merchantId } : {}),
                    isUsed: false,
                    expiryDate: { gte: new Date() },
                    OR: [
                        { id: promoIdentifier },
                        { couponCode: { equals: promoIdentifier, mode: 'insensitive' } },
                    ],
                    ...(booking.passengerId ? { passengerId: booking.passengerId } : {}),
                },
            });

            if (couponRecord) {
                const baseAmount = Number(booking.subtotal || booking.fare || 0);
                const discount = Math.min(baseAmount, promoToNumber(couponRecord.discountValue));
                const finalFare = promoDecimalTwo(Math.max(0, baseAmount + Number(booking.tipAmount || 0) - discount));

                const updated = await prisma.$transaction(async (tx) => {
                    await tx.booking.update({
                        where: { bookingId: bookingId },
                        data: {
                            discount,
                            finalFare,
                        },
                    });

                    await tx.coupon.update({
                        where: { id: couponRecord.id },
                        data: { isUsed: true, usedAt: new Date() },
                    });

                    return tx.booking.findUnique({
                        where: { bookingId: bookingId },
                        include: bookingInclude,
                    });
                });

                return returnFormatter(true, outstationRidePromoAppliedSuccessfullyMessage, outstationRideResponseFormatter(updated));
            }

            return returnFormatter(false, invalidPromoCodeMessage, null);
        }

        const serviceTypeId = await getOutstationServiceTypeId();

        if (!serviceTypeId) {
            return returnFormatter(false, invalidPromoCodeMessage, null);
        }

        const passengerUsageCount = await prisma.adminPromoUsage.count({
            where: {
                promoCodeId: promo.id,
                passengerId: booking.passengerId,
            },
        });

        const applicability = validatePromoApplicability({
            promoCode: promo,
            serviceTypeId,
            bookingStateId: booking.stateId || null,
            bookingCityId: booking.pickupCityId || null,
            orderAmount: Number(booking.subtotal || booking.fare || 0),
            usedCount: promo._count?.usages || 0,
            usedByPassengerCount: passengerUsageCount,
        });

        if (!applicability.valid) {
            const message = applicability.message === 'Promo code is not valid for this location.'
                ? promoCodeLocationMismatchMessage
                : applicability.message;

            return returnFormatter(false, message || invalidPromoCodeMessage, null);
        }

        const baseAmount = Number(booking.subtotal || booking.fare || 0);
        const discount = calculatePromoDiscount({
            promoCode: promo,
            amount: baseAmount,
        });
        const finalFare = promoDecimalTwo(baseAmount + Number(booking.tipAmount || 0) - discount);

        const updated = await prisma.$transaction(async (tx) => {
            await tx.booking.update({
                where: { bookingId: bookingId },
                data: {
                    promoCodeId: promo.id,
                    discount,
                    finalFare,
                },
            });

            await tx.adminPromoUsage.upsert({
                where: { bookingId },
                create: {
                    promoCodeId: promo.id,
                    passengerId: booking.passengerId,
                    bookingId,
                    discountAmount: discount,
                },
                update: {
                    promoCodeId: promo.id,
                    passengerId: booking.passengerId,
                    discountAmount: discount,
                    usedAt: new Date(),
                },
            });

            return tx.booking.findUnique({
                where: { bookingId: bookingId },
                include: bookingInclude,
            });
        });

        return returnFormatter(true, promoAppliedSuccessfullyMessage, outstationRideResponseFormatter(updated));
    } catch (error) {
        console.error('applyOutstationRidePromoHelper error :', error);
        return returnFormatter(false, promoApplyFailedMessage, error);
    }
};

export const removeOutstationRidePromoHelper = async (user, body) => {
    try {
        const validationResult = removePromoSchema.safeParse(body);

        if (!validationResult.success) {
            return returnFormatter(false, validationFailedMessage, validationResult.error.issues);
        }

        const { bookingId } = validationResult.data;

        const booking = await prisma.booking.findFirst({
            where: {
                bookingId: bookingId,
                passengerId: resolveUserId(user),
                bookingType: 'OUTSTATION',
                ...(user?.merchantId ? { merchantId: user.merchantId } : {}),
            },
            include: bookingInclude,
        });

        if (!booking) {
            return returnFormatter(false, outstationRideNotFoundMessage, null);
        }

        const baseAmount = Number(booking.subtotal || booking.fare || 0);
        const finalFare = promoDecimalTwo(baseAmount + Number(booking.tipAmount || 0));

        const updated = await prisma.$transaction(async (tx) => {
            await tx.booking.update({
                where: { bookingId: bookingId },
                data: {
                    promoCodeId: null,
                    discount: 0,
                    finalFare,
                },
            });

            await tx.adminPromoUsage.deleteMany({
                where: { bookingId },
            });

            return tx.booking.findUnique({
                where: { bookingId: bookingId },
                include: bookingInclude,
            });
        });

        return returnFormatter(true, promoRemovedSuccessfullyMessage, outstationRideResponseFormatter(updated));
    } catch (error) {
        console.error('removeOutstationRidePromoHelper error :', error);
        return returnFormatter(false, promoRemoveFailedMessage, error);
    }
};

export const applyOutstationRideRewardHelper = async (user, body) => {
    try {
        const validationResult = applyRewardSchema.safeParse(body);

        if (!validationResult.success) {
            return returnFormatter(false, validationFailedMessage, validationResult.error.issues);
        }

        const { bookingId, coins } = validationResult.data;
        const booking = await prisma.booking.findFirst({
            where: {
                bookingId: bookingId,
                passengerId: resolveUserId(user),
                bookingType: 'OUTSTATION',
                ...(user?.merchantId ? { merchantId: user.merchantId } : {}),
            },
            include: bookingInclude,
        });

        if (!booking) {
            return returnFormatter(false, outstationRideNotFoundMessage, null);
        }

        const updated = await prisma.$transaction(async (tx) => {
            await releaseRewardRedemptionForBooking({
                userId: resolveUserId(user),
                bookingId,
                tx,
            });

            const rewardResult = await applyRewardRedemptionToBooking({
                userId: resolveUserId(user),
                bookingId,
                requestedCoins: coins,
                bookingSubtotal: Number(booking.subtotal || booking.fare || 0),
                promoDiscount: Number(booking.discount || 0),
                tipAmount: Number(booking.tipAmount || 0),
                merchantId: booking.merchantId || null,
                tx,
            });

            if (!rewardResult.status) {
                throw Object.assign(new Error(rewardResult.message), { rewardResult });
            }

            await tx.booking.update({
                where: { bookingId: bookingId },
                data: {
                    appliedRewardCoins: rewardResult.data.allowedCoins,
                    rewardDiscountAmount: rewardResult.data.rewardDiscountAmount,
                    finalFare: rewardResult.data.finalFare,
                },
            });

            return tx.booking.findUnique({
                where: { bookingId: bookingId },
                include: bookingInclude,
            });
        });

        return returnFormatter(true, rewardAppliedSuccessfullyMessage, outstationRideResponseFormatter(updated));
    } catch (error) {
        if (error?.rewardResult) return error.rewardResult;
        return returnFormatter(false, rewardApplyFailedMessage, error);
    }
};

export const removeOutstationRideRewardHelper = async (user, body) => {
    try {
        const validationResult = removeRewardSchema.safeParse(body);

        if (!validationResult.success) {
            return returnFormatter(false, validationFailedMessage, validationResult.error.issues);
        }

        const { bookingId } = validationResult.data;
        const booking = await prisma.booking.findFirst({
            where: {
                bookingId: bookingId,
                passengerId: resolveUserId(user),
                bookingType: 'OUTSTATION',
                ...(user?.merchantId ? { merchantId: user.merchantId } : {}),
            },
            include: bookingInclude,
        });

        if (!booking) {
            return returnFormatter(false, outstationRideNotFoundMessage, null);
        }

        const updated = await prisma.$transaction(async (tx) => {
            await releaseRewardRedemptionForBooking({
                userId: resolveUserId(user),
                bookingId,
                tx,
            });

            const finalFare = promoDecimalTwo(
                Number(booking.subtotal || booking.fare || 0) +
                Number(booking.tipAmount || 0) -
                Number(booking.discount || 0),
            );

            await tx.booking.update({
                where: { bookingId: bookingId },
                data: {
                    appliedRewardCoins: 0,
                    rewardDiscountAmount: 0,
                    finalFare,
                },
            });

            return tx.booking.findUnique({
                where: { bookingId: bookingId },
                include: bookingInclude,
            });
        });

        return returnFormatter(true, rewardRemovedSuccessfullyMessage, outstationRideResponseFormatter(updated));
    } catch (error) {
        return returnFormatter(false, rewardRemoveFailedMessage, error);
    }
};


