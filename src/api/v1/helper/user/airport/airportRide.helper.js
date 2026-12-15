

import { z } from 'zod';
import { randomUUID } from 'crypto';
import prisma from '../../../config/db.js';
import { returnFormatter } from '../../../formatters/common.formatter.js';
import { getReverseGeocode, getGoogleDrivingDistanceAndDuration } from '../../../utils/geospatial.js';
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
} from '../pricing/userPricingResolver.helper.js';
import { calculatePricingBreakdownFromRule } from '../pricing/userPricingCalculator.helper.js';

import {
    airportRideFareEstimateFormatter,
    createAirportRideBookingFormatter,
    createAirportRideDetailFormatter,
    updateAirportRideBookingFormatter,
    updateAirportRideDetailFormatter,
    airportRideStatusLogFormatter,
    cancelAirportRideFormatter,
    airportRideResponseFormatter,
    airportRideListResponseFormatter,
} from '../../../formatters/user/airport/airportRide.formatter.js';
import { bookingTimelineResponseFormatter } from '../../../formatters/user/ride/rideTimeline.formatter.js';
import { bookingDriverResponseFormatter } from '../../../formatters/user/bookingUiRules.formatter.js';
import { dispatchBookingToDrivers } from '../../common/dispatch/bookingDispatch.helper.js';
import { syncDriverAvailability } from '../../common/dispatch/driverMatcher.helper.js';
import { closeOpenBookingRequests } from '../../common/dispatch/bookingRequestState.helper.js';
import { buildBookingCancellationPayload } from '../../common/bookingCancellation.helper.js';
import realtimeService from '../../../services/realtime.service.js';
import { assertPaymentMethodEnabled, isPlatformFeatureEnabled } from '../../common/platformFeature.helper.js';
import { resolveActivePlatformFeeConfig } from '../../admin/revenue/revenue.helper.js';

import {
    airportRideFareEstimatedSuccessfullyMessage,
    airportRideBookedSuccessfullyMessage,
    airportRideFetchedSuccessfullyMessage,
    airportRideHistoryFetchedSuccessfullyMessage,
    airportRideCancelledSuccessfullyMessage,
    airportRideUpdatedSuccessfullyMessage,
    airportRideStatusFetchedSuccessfullyMessage,
    airportRideTrackingFetchedSuccessfullyMessage,
    airportRidePromoAppliedSuccessfullyMessage,
    promoRemovedSuccessfullyMessage,
    airportRideCreationFailedMessage,
    airportRideFetchFailedMessage,
    airportRideHistoryFetchFailedMessage,
    airportRideCancellationFailedMessage,
    airportRideUpdateFailedMessage,
    airportRideStatusFetchFailedMessage,
    airportRideTrackingFetchFailedMessage,
    airportRidePromoApplyFailedMessage,
    promoRemoveFailedMessage,
    airportRideNotFoundMessage,
    invalidAirportRideStatusMessage,
    airportRideUpdateNotAllowedMessage,
    airportRideBookingIdRequiredMessage,
    airportRideVehicleCategoryRequiredMessage,
    airportRidePickupRequiredMessage,
    airportRideDropRequiredMessage,
    airportRideAirportRequiredMessage,
    airportRideTripTypeRequiredMessage,
    airportRidePaymentMethodRequiredMessage,
    airportRideScheduleRequiredMessage,
    invalidAirportRideScheduleMessage,
    invalidAirportPromoCodeMessage,
    airportPromoCodeLocationMismatchMessage,
    invalidAirportMessage,
    invalidAirportTerminalMessage,
    airportTerminalNotBelongsMessage,
    validationFailedMessage,
    passengerProfileNotFoundMessage,
    rewardAppliedSuccessfullyMessage,
    rewardApplyFailedMessage,
    rewardRemovedSuccessfullyMessage,
    rewardRemoveFailedMessage,
    serviceCurrentlyDisabledMessage,
    promoCodeDisabledMessage,
    paymentMethodDisabledMessage,
} from '../../../constants/userMessage.constant.js';

const resolveUserId = (user) => user?.uid ?? null;

const tripTypeEnum = ['DROP_TO_AIRPORT', 'PICKUP_FROM_AIRPORT'];
const paymentMethodEnum = ['CASH', 'ONLINE', 'CASHFREE', 'WALLET', 'CARD', 'UPI'];

const locationSchema = z.object({
    latitude: z.coerce.number(),
    longitude: z.coerce.number(),
    address: z.string().min(1),
});

const fareEstimateSchema = z.object({
    tripType: z.enum(tripTypeEnum),
    vehicleCategoryId: z.string().min(1),
    stateId: z.string().optional(),
    pickupLocation: locationSchema.optional(),
    dropLocation: locationSchema.optional(),
    airportId: z.string().min(1),
    terminalId: z.string().optional(),
    flightNumber: z.string().optional(),
    scheduledDate: z.string().datetime(),
    promoCode: z.string().optional(),
    promoCodeId: z.string().optional(),
    tipAmount: z.coerce.number().optional().default(0),
});

const createAirportRideSchema = z.object({
    tripType: z.enum(tripTypeEnum),
    vehicleCategoryId: z.string().min(1),
    bookingMode: z.string().optional(),
    isScheduled: z.boolean().optional(),
    stateId: z.string().optional(),
    pickupLocation: locationSchema.optional(),
    dropLocation: locationSchema.optional(),
    airportId: z.string().min(1),
    terminalId: z.string().optional(),
    flightNumber: z.string().optional(),
    scheduledDate: z.string().datetime().optional(),
    paymentMethod: z.enum(paymentMethodEnum),
    promoCode: z.string().optional(),
    promoCodeId: z.string().optional(),
    tipAmount: z.coerce.number().optional().default(0),
    advanceAmount: z.coerce.number().optional(),
    advancePaymentMethod: z.enum(paymentMethodEnum).optional(),
    advancePaymentStatus: z.enum(['PAID', 'PENDING', 'FAILED']).optional(),
    skipDispatch: z.boolean().optional(),
    bookedFor: z.enum(['SELF', 'OTHER']).optional().default('SELF'),
    bookedForName: z.string().optional().nullable(),
    bookedForPhone: z.string().optional().nullable(),
    bookedForEmail: z.string().optional().nullable(),
});

const updateAirportRideSchema = z.object({
    bookingId: z.string().min(1),
    stateId: z.string().optional(),
    pickupLocation: locationSchema.optional(),
    dropLocation: locationSchema.optional(),
    airportId: z.string().optional(),
    terminalId: z.string().optional(),
    flightNumber: z.string().optional(),
    scheduledDate: z.string().datetime().optional(),
    paymentMethod: z.enum(paymentMethodEnum).optional(),
    promoCode: z.string().optional(),
    promoCodeId: z.string().optional(),
    tipAmount: z.coerce.number().optional(),
});

const cancelAirportRideSchema = z.object({
    bookingId: z.string().min(1),
    cancellationReason: z.string().optional(),
    cancelReason: z.string().optional(),
    reason: z.string().optional(),
});

const applyPromoSchema = z.object({
    bookingId: z.string().min(1),
    promoCode: z.string().optional(),
    promoCodeId: z.string().optional(),
});

const removePromoSchema = z.object({
    bookingId: z.string().min(1),
});
const applyRewardSchema = z.object({
    bookingId: z.string().min(1),
    coins: z.coerce.number().int().positive(),
});
const removeRewardSchema = z.object({
    bookingId: z.string().min(1),
});
const DRIVER_RELEASE_ON_PASSENGER_CANCEL_STATUSES = ['ACCEPTED', 'SCHEDULED_CONFIRMED', 'ARRIVED'];
const USER_UPDATE_ALLOWED_BOOKING_STATUSES = ['SEARCHING', 'WAITING', 'SCHEDULED'];
const USER_UPDATE_ALLOWED_AIRPORT_STAGES = ['SCHEDULED', 'BOOKED', 'SEARCHING_DRIVER'];
const AIRPORT_CREATED_LOG_NOTE = 'Airport ride scheduled successfully.';
const AIRPORT_UPDATED_LOG_NOTE = 'Airport ride details updated by passenger.';
const AIRPORT_CANCELLED_LOG_NOTE = 'Airport ride cancelled by passenger.';

const decimalTwo = (value) => toRound2(value);

const resolveAirportRideStateId = async (location, preferredStateId = null) => {
    try {
        if (preferredStateId) {
            const directState = await prisma.state.findUnique({
                where: { id: preferredStateId },
                select: { id: true },
            });

            if (directState) {
                return directState.id;
            }
        }

        const reverseGeo = await getReverseGeocode(
            Number(location?.latitude),
            Number(location?.longitude),
        );

        if (!reverseGeo?.stateName) {
            return null;
        }

        const state = await prisma.state.findFirst({
            where: {
                name: {
                    equals: reverseGeo.stateName,
                    mode: 'insensitive',
                },
            },
        });

        return state?.id || null;
    } catch (error) {
        console.warn('resolveAirportRideStateId failed:', error.message);
        return null;
    }
};

const getAirportServiceTypeId = async () => {
    const serviceType = await prisma.serviceTypeMaster.findFirst({
        where: {
            code: 'AIRPORT',
            isActive: true,
        },
        select: {
            id: true,
        },
    });

    return serviceType?.id || null;
};
const toRad = (value) => (Number(value) * Math.PI) / 180;

const calculateDistanceKm = (pickupLocation, dropLocation) => {
    const earthRadius = 6371;
    const latDiff = toRad(Number(dropLocation.latitude) - Number(pickupLocation.latitude));
    const lonDiff = toRad(Number(dropLocation.longitude) - Number(pickupLocation.longitude));

    const startLat = toRad(Number(pickupLocation.latitude));
    const endLat = toRad(Number(dropLocation.latitude));

    const haversine =
        Math.sin(latDiff / 2) * Math.sin(latDiff / 2) +
        Math.cos(startLat) *
            Math.cos(endLat) *
            Math.sin(lonDiff / 2) *
            Math.sin(lonDiff / 2);

    const arc = 2 * Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine));
    return decimalTwo(earthRadius * arc);
};

const resolveAirportRouteDistanceAndDuration = async (pickupLocation, dropLocation, merchantId = null) => {
    let distance = 0;
    let duration = 0;
    try {
        const routeData = await getGoogleDrivingDistanceAndDuration(
            pickupLocation,
            dropLocation,
            merchantId,
        );
        distance = Number(routeData?.distance || 0);
        duration = Number(routeData?.duration || 0);
    } catch {
        distance = calculateDistanceKm(pickupLocation, dropLocation);
        duration = Math.max(15, Math.round(distance * 2));
    }

    if (!distance || distance <= 0) {
        distance = calculateDistanceKm(pickupLocation, dropLocation);
    }
    if (!duration || duration <= 0) {
        duration = Math.max(15, Math.round(distance * 2));
    }

    return { distance, duration };
};

const createAirportRideBookingId = () => `AIRPORT_${Date.now()}_${randomUUID().slice(0, 8)}`;

const validateScheduleDate = (scheduledDate, isBookNow = false) => {
    const now = new Date();
    const selectedDate = new Date(scheduledDate);

    const maxTime = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);

    if (isBookNow) {
        const pastTolerance = new Date(now.getTime() - 5 * 60 * 1000);
        return selectedDate >= pastTolerance && selectedDate <= maxTime;
    }

    const minTime = new Date(now.getTime() + 30 * 60 * 1000);
    return selectedDate >= minTime && selectedDate <= maxTime;
};

const getAirportById = async (airportId) => {
    if (!airportId) return null;

    return prisma.airport.findFirst({
        where: {
            id: airportId,
            isActive: true,
            status: 'ACTIVE',
        },
    });
};

const TERMINAL_UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const getTerminalById = async (terminalId, airportId = null) => {
    const normalizedTerminal = typeof terminalId === 'string' ? terminalId.trim() : terminalId;
    if (!normalizedTerminal) return null;

    const terminalMatchWhere = {
        OR: [
            { id: normalizedTerminal },
            { name: { equals: normalizedTerminal, mode: 'insensitive' } },
            { code: { equals: normalizedTerminal, mode: 'insensitive' } },
        ],
        isActive: true,
        status: 'ACTIVE',
    };

    if (airportId) {
        const scopedTerminal = await prisma.airportTerminal.findFirst({
            where: {
                ...terminalMatchWhere,
                airportId,
            },
        });
        if (scopedTerminal) {
            return scopedTerminal;
        }
        // Only treat cross-airport matches as ownership errors when an explicit terminal UUID was supplied.
        if (!TERMINAL_UUID_REGEX.test(String(normalizedTerminal))) {
            return null;
        }
        return prisma.airportTerminal.findFirst({
            where: {
                id: normalizedTerminal,
                isActive: true,
                status: 'ACTIVE',
            },
        });
    }

    return prisma.airportTerminal.findFirst({
        where: terminalMatchWhere,
    });
};

const validateAirportAndTerminal = async ({ airportId, terminalId }) => {
    const airport = await getAirportById(airportId);

    if (!airport) {
        throw new Error(invalidAirportMessage);
    }

    let terminal = null;
    if (terminalId) {
        terminal = await getTerminalById(terminalId, airport.id);

        if (terminal && terminal.airportId !== airport.id) {
            throw new Error(airportTerminalNotBelongsMessage);
        }
    }

    return { airport, terminal };
};

const getAirportLocation = (airport) => ({
    latitude: Number(airport.latitude),
    longitude: Number(airport.longitude),
    address: airport.address || airport.name,
});

const resolveLocationsByTripType = ({ tripType, pickupLocation, dropLocation, airport }) => {
    const airportLocation = getAirportLocation(airport);

    if (tripType === 'DROP_TO_AIRPORT') {
        if (!pickupLocation) {
            throw new Error(airportRidePickupRequiredMessage);
        }

        return {
            pickup: pickupLocation,
            drop: {
                ...airportLocation,
                ...(dropLocation || {}),
                address: dropLocation?.address || airportLocation.address,
            },
        };
    }

    if (tripType === 'PICKUP_FROM_AIRPORT') {
        if (!dropLocation) {
            throw new Error(airportRideDropRequiredMessage);
        }

        return {
            pickup: {
                ...airportLocation,
                ...(pickupLocation || {}),
                address: pickupLocation?.address || airportLocation.address,
            },
            drop: dropLocation,
        };
    }

    throw new Error(airportRideTripTypeRequiredMessage);
};

const resolveAirportPromoFareData = async ({
    userId = null,
    promoCode = null,
    promoCodeId = null,
    merchantId = null,
    stateId = null,
    cityId = null,
    subtotal = 0,
    tipAmount = 0,
}) => {
    const promoIdentifier = promoCode || promoCodeId;
    if (!promoIdentifier) {
        return {
            promoCodeId: null,
            discount: 0,
            finalFare: promoDecimalTwo(Number(subtotal || 0) + Number(tipAmount || 0)),
            promo: null,
            passengerUsageCount: 0,
        };
    }

    const promoExpiryThreshold = getExpiryLookupThreshold();
    const promo = await prisma.promoCode.findFirst({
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

    if (!promo) {
        const rawCouponRecord = await prisma.coupon.findFirst({
            where: {
                ...(merchantId ? { merchantId } : {}),
                isUsed: false,
                expiryDate: { gte: promoExpiryThreshold },
                OR: [
                    { id: promoIdentifier },
                    { couponCode: { equals: promoIdentifier, mode: 'insensitive' } },
                ],
                ...(userId ? { passengerId: userId } : {}),
            },
        });
        const couponRecord = rawCouponRecord && !isExpiryDateExpired(rawCouponRecord.expiryDate) ? rawCouponRecord : null;

        if (couponRecord) {
            const baseAmount = Number(subtotal || 0);
            const discount = promoDecimalTwo(Math.min(baseAmount, promoToNumber(couponRecord.discountValue)));
            const finalFare = promoDecimalTwo(Math.max(0, baseAmount + Number(tipAmount || 0) - discount));
            return {
                couponId: couponRecord.id,
                coupon: couponRecord,
                promoCodeId: null,
                discount,
                finalFare,
                promo: null,
                isCoupon: true,
                passengerUsageCount: 0,
            };
        }

        return { errorMessage: invalidAirportPromoCodeMessage };
    }

    const serviceTypeId = await getAirportServiceTypeId();

    if (!serviceTypeId) {
        return { errorMessage: invalidAirportPromoCodeMessage };
    }

    const passengerUsageCount = userId
        ? await prisma.adminPromoUsage.count({
            where: {
                promoCodeId: promo.id,
                passengerId: userId,
            },
        })
        : 0;

    const applicability = validatePromoApplicability({
        promoCode: promo,
        serviceTypeId,
        bookingStateId: stateId,
        bookingCityId: cityId,
        orderAmount: Number(subtotal || 0),
        usedCount: promo._count?.usages || 0,
        usedByPassengerCount: passengerUsageCount,
    });

    if (!applicability.valid) {
        const message = applicability.message === 'Promo code is not valid for this location.'
            ? airportPromoCodeLocationMismatchMessage
            : applicability.message;

        return { errorMessage: message || invalidAirportPromoCodeMessage };
    }

    const discount = calculatePromoDiscount({
        promoCode: promo,
        amount: Number(subtotal || 0),
    });

    return {
        promoCodeId: promo.id,
        discount,
        finalFare: promoDecimalTwo(Number(subtotal || 0) + Number(tipAmount || 0) - discount),
        promo,
        passengerUsageCount,
    };
};

const bookingInclude = {
    vehicleCategory: true,
    promoCode: true,
    airportRideDetail: {
        include: {
            airport: true,
            airportTerminal: true,
        },
    },
    airportRideLogs: {
        orderBy: {
            createdAt: 'desc',
        },
    },
};

export const airportRideFareEstimateHelper = async (user, body, merchantId = null) => {
    try {
        const effectiveMerchantId = merchantId || user?.merchantId || null;
        if (!(await isPlatformFeatureEnabled('service.airport_rides', true))) {
            return returnFormatter(false, serviceCurrentlyDisabledMessage, null);
        }

        const validationResult = fareEstimateSchema.safeParse(body);

        if (!validationResult.success) {
            return returnFormatter(false, validationFailedMessage, validationResult.error.issues);
        }

        const {
            tripType,
            vehicleCategoryId,
            stateId: preferredStateId,
            pickupLocation,
            dropLocation,
            airportId,
            terminalId,
            flightNumber,
            scheduledDate,
            promoCode,
            promoCodeId: requestedPromoCodeId,
            tipAmount,
        } = validationResult.data;
        const promoCodeId = promoCode || requestedPromoCodeId || null;

        if (!vehicleCategoryId) {
            return returnFormatter(false, airportRideVehicleCategoryRequiredMessage, null);
        }

        if (!tripType) {
            return returnFormatter(false, airportRideTripTypeRequiredMessage, null);
        }

        if (!airportId) {
            return returnFormatter(false, airportRideAirportRequiredMessage, null);
        }

        if (!scheduledDate) {
            return returnFormatter(false, airportRideScheduleRequiredMessage, null);
        }

        if (!validateScheduleDate(scheduledDate)) {
            return returnFormatter(false, invalidAirportRideScheduleMessage, null);
        }

        let vehicleCategory = await prisma.vehicleCategory.findUnique({
            where: { id: vehicleCategoryId },
        });

        if (!vehicleCategory) {
            vehicleCategory = await prisma.vehicleCategoryMaster.findUnique({
                where: { id: vehicleCategoryId },
            });
        }

        if (!vehicleCategory) {
            return returnFormatter(false, airportRideVehicleCategoryRequiredMessage, null);
        }

        const { airport, terminal } = await validateAirportAndTerminal({
            airportId,
            terminalId,
        });

        const resolved = resolveLocationsByTripType({
            tripType,
            pickupLocation,
            dropLocation,
            airport,
        });

        const stateId = await resolveAirportRideStateId(resolved.pickup, preferredStateId || null);
        const airportServiceType = await getUserServiceTypeByCode('AIRPORT');

        if (!airportServiceType) {
            return returnFormatter(false, airportRideFareEstimatedSuccessfullyMessage, null);
        }

        const pricingResolution = await resolveApplicablePricingRule({
            merchantId: effectiveMerchantId,
            stateId,
            serviceTypeId: airportServiceType.id,
            vehicleCategoryId,
        });

        if (!pricingResolution.status || !pricingResolution.data?.pricingRule) {
            return returnFormatter(false, airportRideFareEstimatedSuccessfullyMessage, null);
        }

        const { distance: estimatedDistance, duration: estimatedDuration } = await resolveAirportRouteDistanceAndDuration(
            resolved.pickup,
            resolved.drop,
            effectiveMerchantId,
        );
        const fareData = calculatePricingBreakdownFromRule({
            pricingRule: pricingResolution.data.pricingRule,
            distanceKm: estimatedDistance,
            durationMin: estimatedDuration,
        });
        const promoFareData = await resolveAirportPromoFareData({
            userId: resolveUserId(user),
            promoCode,
            promoCodeId,
            merchantId: effectiveMerchantId,
            stateId,
            cityId: null,
            subtotal: fareData.subtotal,
            tipAmount,
        });

        if (promoFareData.errorMessage) {
            return returnFormatter(false, promoFareData.errorMessage, null);
        }

        const formattedRequest = airportRideFareEstimateFormatter({
            tripType,
            vehicleCategoryId,
            pickupLocation: resolved.pickup,
            dropLocation: resolved.drop,
            airportId: airport.id,
            airportName: airport.name,
            terminalId: terminal?.id || null,
            terminal: terminal?.name || (typeof terminalId === 'string' ? terminalId : null),
            flightNumber,
            scheduledDate,
            promoCode,
            promoCodeId: promoFareData.promoCodeId || promoCodeId,
            tipAmount,
        });

        const platformFeeConfig = await resolveActivePlatformFeeConfig();
        const platformFee = platformFeeConfig.isActive && platformFeeConfig.platformFee > 0
            ? toRound2(platformFeeConfig.platformFee)
            : 0;
        const platformFeeGst = platformFee > 0 && platformFeeConfig.gstOnPlatformFee > 0
            ? toRound2((platformFee * platformFeeConfig.gstOnPlatformFee) / 100)
            : 0;
        const totalPlatformFee = toRound2(platformFee + platformFeeGst);
        const calculatedFinalFare = promoDecimalTwo(promoFareData.finalFare + totalPlatformFee);

        return returnFormatter(true, airportRideFareEstimatedSuccessfullyMessage, {
            ...formattedRequest,
            legacyVehicleCategoryId: pricingResolution.data.legacyVehicleCategoryId || null,
            estimatedDistance,
            estimatedDuration: Math.ceil(estimatedDuration || 0),
            estimatedDurationMin: Math.ceil(estimatedDuration || 0),
            fare: fareData.subtotal,
            subtotal: fareData.subtotal,
            platformFee,
            platformFeeGst,
            finalFare: calculatedFinalFare,
            pricingRuleId: pricingResolution.data.pricingRule.pricingRuleId,
            pricingScope: pricingResolution.data.pricingRule.scope,
            fareBreakdown: {
                ...fareData,
                estimatedDistance,
                estimatedDistanceKm: estimatedDistance,
                estimatedDuration: Math.ceil(estimatedDuration || 0),
                durationMin: estimatedDuration,
                subtotal: fareData.subtotal,
                discount: promoFareData.discount,
                platformFee,
                platformFeeGst,
                finalFare: calculatedFinalFare,
                pricingRule: buildPricingRuleSnapshot(pricingResolution.data.pricingRule),
                revenue: {
                    platformFee,
                    gstOnPlatformFee: platformFeeConfig.gstOnPlatformFee,
                    platformFeeGst,
                },
            },
            couponId: promoFareData.couponId || null,
            discount: promoFareData.discount,
            finalFare: calculatedFinalFare,
            appliedPromo: promoFareData.promo
                ? {
                    id: promoFareData.promo.id,
                    code: promoFareData.promo.code,
                    title: promoFareData.promo.title,
                    discountAmount: promoFareData.discount,
                    maxDiscountAmount: promoFareData.promo?.maxDiscountAmount || null,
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
        return returnFormatter(false, error.message || airportRideCreationFailedMessage, null);
    }
};

export const bookAirportRideHelper = async (user, body, merchantId = null) => {
    try {
        const effectiveMerchantId = merchantId || user?.merchantId || null;
        if (!(await isPlatformFeatureEnabled('service.airport_rides', true))) {
            return returnFormatter(false, serviceCurrentlyDisabledMessage, null);
        }

        const validationResult = createAirportRideSchema.safeParse(body);

        if (!validationResult.success) {
            console.error('bookAirportRideHelper validation failed:', JSON.stringify(validationResult.error.issues, null, 2));
            return returnFormatter(false, validationFailedMessage, validationResult.error.issues);
        }

        const passengerProfile = await prisma.passengerProfile.findUnique({
            where: { passengerId: resolveUserId(user) },
        });

        if (!passengerProfile) {
            console.error('bookAirportRideHelper passengerProfile not found for userId:', resolveUserId(user));
            return returnFormatter(false, passengerProfileNotFoundMessage, null);
        }

        const {
            tripType,
            vehicleCategoryId,
            bookingMode,
            isScheduled: explicitIsScheduled,
            stateId: preferredStateId,
            pickupLocation,
            dropLocation,
            airportId,
            terminalId,
            flightNumber,
            scheduledDate: rawScheduledDate,
            paymentMethod,
            promoCode,
            promoCodeId: requestedPromoCodeId,
            tipAmount,
        } = validationResult.data;
        const promoCodeId = promoCode || requestedPromoCodeId || null;

          const paymentGate = await assertPaymentMethodEnabled(paymentMethod, paymentMethodDisabledMessage);
          if (!paymentGate.status) {
              return paymentGate;
          }

          if (!tripType) {
            return returnFormatter(false, airportRideTripTypeRequiredMessage, null);
        }

        if (!vehicleCategoryId) {
            return returnFormatter(false, airportRideVehicleCategoryRequiredMessage, null);
        }

        if (!airportId) {
            return returnFormatter(false, airportRideAirportRequiredMessage, null);
        }

        if (!paymentMethod) {
            return returnFormatter(false, airportRidePaymentMethodRequiredMessage, null);
        }

        const isBookNow = bookingMode === 'BOOK_NOW' || body?.bookingMode === 'BOOK_NOW' || explicitIsScheduled === false;
        const scheduledDate = rawScheduledDate || (isBookNow ? new Date().toISOString() : null);

        if (!scheduledDate) {
            return returnFormatter(false, airportRideScheduleRequiredMessage, null);
        }

        if (!validateScheduleDate(scheduledDate, isBookNow)) {
            return returnFormatter(false, invalidAirportRideScheduleMessage, null);
        }
        const isScheduledRide = !isBookNow;

        let vehicleCategory = await prisma.vehicleCategory.findUnique({
            where: { id: vehicleCategoryId },
        });

        if (!vehicleCategory) {
            vehicleCategory = await prisma.vehicleCategoryMaster.findUnique({
                where: { id: vehicleCategoryId },
            });
        }

        if (!vehicleCategory) {
            return returnFormatter(false, airportRideVehicleCategoryRequiredMessage, null);
        }

        const { airport, terminal } = await validateAirportAndTerminal({
            airportId,
            terminalId,
        });

        const resolved = resolveLocationsByTripType({
            tripType,
            pickupLocation,
            dropLocation,
            airport,
        });

        const stateId = await resolveAirportRideStateId(resolved.pickup, preferredStateId || null);
        const airportServiceType = await getUserServiceTypeByCode('AIRPORT');

        if (!airportServiceType) {
            return returnFormatter(false, airportRideCreationFailedMessage, null);
        }

        const pricingResolution = await resolveApplicablePricingRule({
            merchantId: effectiveMerchantId,
            stateId,
            serviceTypeId: airportServiceType.id,
            vehicleCategoryId,
        });

        if (!pricingResolution.status || !pricingResolution.data?.pricingRule) {
            console.error('bookAirportRideHelper pricingResolution failed:', pricingResolution);
            return returnFormatter(false, airportRideCreationFailedMessage, null);
        }

        const { distance: estimatedDistance, duration: estimatedDuration } = await resolveAirportRouteDistanceAndDuration(
            resolved.pickup,
            resolved.drop,
            effectiveMerchantId,
        );
        const fareData = calculatePricingBreakdownFromRule({
            pricingRule: pricingResolution.data.pricingRule,
            distanceKm: estimatedDistance,
            durationMin: estimatedDuration,
        });
        const promoFareData = await resolveAirportPromoFareData({
            userId: resolveUserId(user),
            promoCode,
            promoCodeId,
            merchantId: effectiveMerchantId,
            stateId,
            cityId: null,
            subtotal: fareData.subtotal,
            tipAmount,
        });

        if (promoFareData.errorMessage) {
            console.error('bookAirportRideHelper promoFareData error:', promoFareData);
            return returnFormatter(false, promoFareData.errorMessage, null);
        }

        const platformFeeConfig = await resolveActivePlatformFeeConfig();
        const platformFee = platformFeeConfig.isActive && platformFeeConfig.platformFee > 0
            ? toRound2(platformFeeConfig.platformFee)
            : 0;
        const platformFeeGst = platformFee > 0 && platformFeeConfig.gstOnPlatformFee > 0
            ? toRound2((platformFee * platformFeeConfig.gstOnPlatformFee) / 100)
            : 0;
        const totalPlatformFee = toRound2(platformFee + platformFeeGst);
        const calculatedFinalFare = promoDecimalTwo(promoFareData.finalFare + totalPlatformFee);

        const bookingId = createAirportRideBookingId();
        const displayId = await generateUniqueBookingDisplayId('AIRPORT', prisma);

        const booking = await prisma.$transaction(async (tx) => {
            await tx.booking.create({
                data: createAirportRideBookingFormatter({
                    bookingId,
                    displayId,
                    passengerId: resolveUserId(user),
                    merchantId: effectiveMerchantId,
                    vehicleCategoryId: pricingResolution.data.legacyVehicleCategoryId || vehicleCategoryId,
                    stateId,
                    pickupLocation: resolved.pickup,
                    dropLocation: resolved.drop,
                    paymentMethod,
                    estimatedDistance,
                    bookingDuration: Math.ceil(estimatedDuration || 0),
                    fare: fareData.subtotal,
                    discount: promoFareData.discount,
                    subtotal: fareData.subtotal,
                    platformFee,
                    platformFeeGst,
                    finalFare: calculatedFinalFare,
                    tipAmount,
                    promoCodeId: promoFareData.promoCodeId,
                    scheduledDate,
                    isScheduled: isScheduledRide,
                    pricingRuleId: pricingResolution.data.pricingRule.pricingRuleId,
                    pricingScope: pricingResolution.data.pricingRule.scope,
                    pricingVersion: pricingResolution.data.pricingRule.version,
                    pricingSnapshot: {
                        ...buildPricingRuleSnapshot(pricingResolution.data.pricingRule),
                        revenue: {
                            platformFee,
                            gstOnPlatformFee: platformFeeConfig.gstOnPlatformFee,
                            platformFeeGst,
                        },
                    },
                    fareBreakdownSnapshot: {
                        ...fareData,
                        estimatedDistance,
                        estimatedDistanceKm: estimatedDistance,
                        estimatedDuration: Math.ceil(estimatedDuration || 0),
                        durationMin: estimatedDuration,
                        subtotal: fareData.subtotal,
                        discount: promoFareData.discount,
                        platformFee,
                        platformFeeGst,
                        finalFare: calculatedFinalFare,
                        pricingRule: buildPricingRuleSnapshot(pricingResolution.data.pricingRule),
                        revenue: {
                            platformFee,
                            gstOnPlatformFee: platformFeeConfig.gstOnPlatformFee,
                            platformFeeGst,
                        },
                    },
                    advanceAmount: validationResult.data.advanceAmount,
                    advancePaymentMethod: validationResult.data.advancePaymentMethod,
                    advancePaymentStatus: validationResult.data.advancePaymentStatus,
                    bookedFor: validationResult.data.bookedFor || 'SELF',
                    bookedForName: validationResult.data.bookedForName || null,
                    bookedForPhone: validationResult.data.bookedForPhone || null,
                    bookedForEmail: validationResult.data.bookedForEmail || null,
                }),
            });

            await tx.airportRideDetail.create({
                data: createAirportRideDetailFormatter({
                    bookingId,
                    tripType,
                    airportId: airport.id,
                    airportName: airport.name,
                    terminalId: terminal?.id || null,
                    terminal: terminal?.name || (typeof terminalId === 'string' ? terminalId : null),
                    flightNumber,
                    scheduledDate,
                    isScheduled: isScheduledRide,
                    tipAmount,
                }),
            });

            await tx.airportRideStatusLog.create({
                data: airportRideStatusLogFormatter({
                    bookingId,
                    status: isScheduledRide ? 'SCHEDULED' : 'BOOKED',
                    note: isScheduledRide ? AIRPORT_CREATED_LOG_NOTE : 'Airport ride booked successfully.',
                    updatedByType: 'PASSENGER',
                    updatedById: resolveUserId(user),
                }),
            });

            if (promoFareData.couponId) {
                await tx.coupon.update({
                    where: { id: promoFareData.couponId },
                    data: { isUsed: true, usedAt: new Date() },
                });
            } else if (promoFareData.promoCodeId) {
                await tx.adminPromoUsage.upsert({
                    where: { bookingId },
                    create: {
                        promoCodeId: promoFareData.promoCodeId,
                        passengerId: resolveUserId(user),
                        bookingId,
                        discountAmount: promoFareData.discount,
                    },
                    update: {
                        promoCodeId: promoFareData.promoCodeId,
                        passengerId: resolveUserId(user),
                        discountAmount: promoFareData.discount,
                        usedAt: new Date(),
                    },
                });
            }

            return tx.booking.findUnique({
                where: { bookingId: bookingId },
                include: bookingInclude,
            });
        });

        if (!body?.skipDispatch) {
            await dispatchBookingToDrivers(booking.bookingId);
        }

        return returnFormatter(
            true,
            airportRideBookedSuccessfullyMessage,
            airportRideResponseFormatter(booking),
        );
    } catch (error) {
        console.error('bookAirportRideHelper catch error:', error);
        return returnFormatter(false, error.message || airportRideCreationFailedMessage, null);
    }
};

export const updateAirportRideHelper = async (user, body) => {
    try {
        const validationResult = updateAirportRideSchema.safeParse(body);

        if (!validationResult.success) {
            return returnFormatter(false, validationFailedMessage, validationResult.error.issues);
        }

        const { bookingId } = validationResult.data;

        if (!bookingId) {
            return returnFormatter(false, airportRideBookingIdRequiredMessage, null);
        }

        const booking = await prisma.booking.findFirst({
            where: {
                bookingId: bookingId,
                passengerId: resolveUserId(user),
                bookingType: 'AIRPORT',
                ...(user?.merchantId ? { merchantId: user.merchantId } : {}),
            },
            include: {
                airportRideDetail: true,
            },
        });

        if (!booking) {
            return returnFormatter(false, airportRideNotFoundMessage, null);
        }

        if (
            booking.driverId ||
            !USER_UPDATE_ALLOWED_BOOKING_STATUSES.includes(booking.status) ||
            (booking.airportRideDetail?.currentStage &&
                !USER_UPDATE_ALLOWED_AIRPORT_STAGES.includes(booking.airportRideDetail.currentStage))
        ) {
            return returnFormatter(false, airportRideUpdateNotAllowedMessage, null);
        }

        const nextAirportId = validationResult.data.airportId || booking.airportRideDetail?.airportId;
        const nextTerminalId = validationResult.data.terminalId !== undefined
            ? validationResult.data.terminalId
            : booking.airportRideDetail?.terminalId;
        const preferredStateId = validationResult.data.stateId !== undefined
            ? validationResult.data.stateId
            : booking.stateId || null;

        const { airport, terminal } = await validateAirportAndTerminal({
            airportId: nextAirportId,
            terminalId: nextTerminalId,
        });

        const mergedScheduledDate =
            validationResult.data.scheduledDate ||
            booking.airportRideDetail?.scheduledDate?.toISOString();

        if (mergedScheduledDate && !validateScheduleDate(mergedScheduledDate)) {
            return returnFormatter(false, invalidAirportRideScheduleMessage, null);
        }

        const tripType = booking.airportRideDetail?.tripType;

        const resolved = resolveLocationsByTripType({
            tripType,
            pickupLocation: validationResult.data.pickupLocation || {
                latitude: Number(booking.pickupLat),
                longitude: Number(booking.pickupLong),
                address: booking.pickupAddress,
            },
            dropLocation: validationResult.data.dropLocation || {
                latitude: Number(booking.dropLat),
                longitude: Number(booking.dropLong),
                address: booking.dropAddress,
            },
            airport,
        });

        const effectiveTipAmount =
            validationResult.data.tipAmount !== undefined
                ? validationResult.data.tipAmount
                : Number(booking.tipAmount || 0);

        const stateId = await resolveAirportRideStateId(resolved.pickup, preferredStateId);
        const airportServiceType = await getUserServiceTypeByCode('AIRPORT');

        if (!airportServiceType) {
            return returnFormatter(false, airportRideUpdateFailedMessage, null);
        }

        const pricingResolution = await resolveApplicablePricingRule({
            merchantId: user?.merchantId || null,
            stateId,
            serviceTypeId: airportServiceType.id,
            vehicleCategoryId: validationResult.data.vehicleCategoryId || booking.vehicleCategoryId,
        });

        if (!pricingResolution.status || !pricingResolution.data?.pricingRule) {
            return returnFormatter(false, airportRideUpdateFailedMessage, null);
        }

        const { distance: estimatedDistance, duration: estimatedDuration } = await resolveAirportRouteDistanceAndDuration(
            resolved.pickup,
            resolved.drop,
            user?.merchantId || null,
        );
        const fareData = calculatePricingBreakdownFromRule({
            pricingRule: pricingResolution.data.pricingRule,
            distanceKm: estimatedDistance,
            durationMin: estimatedDuration,
        });
        const effectivePromoCodeId = validationResult.data.promoCode !== undefined || validationResult.data.promoCodeId !== undefined
            ? validationResult.data.promoCode || validationResult.data.promoCodeId || null
            : booking.promoCodeId || null;
        const promoFareData = await resolveAirportPromoFareData({
            userId: resolveUserId(user),
            promoCodeId: effectivePromoCodeId,
            merchantId: user?.merchantId || null,
            stateId,
            cityId: null,
            subtotal: fareData.subtotal,
            tipAmount: effectiveTipAmount,
        });

        if (promoFareData.errorMessage) {
            return returnFormatter(false, promoFareData.errorMessage, null);
        }

        const updatedBooking = await prisma.$transaction(async (tx) => {
            await tx.booking.update({
                where: { bookingId: bookingId },
                data: {
                    ...updateAirportRideBookingFormatter({
                        ...validationResult.data,
                        pickupLocation: resolved.pickup,
                        dropLocation: resolved.drop,
                        stateId,
                    }),
                    estimatedDistance,
                    bookingDuration: Math.ceil(estimatedDuration || 0),
                    fare: fareData.subtotal,
                    subtotal: fareData.subtotal,
                    discount: promoFareData.discount,
                    finalFare: promoFareData.finalFare,
                    promoCodeId: promoFareData.promoCodeId,
                    pricingRuleId: pricingResolution.data.pricingRule.pricingRuleId,
                    pricingScope: pricingResolution.data.pricingRule.scope,
                    pricingVersion: pricingResolution.data.pricingRule.version,
                    pricingSnapshot: buildPricingRuleSnapshot(pricingResolution.data.pricingRule),
                    fareBreakdownSnapshot: {
                        ...fareData,
                        estimatedDistance,
                        estimatedDistanceKm: estimatedDistance,
                        estimatedDuration: Math.ceil(estimatedDuration || 0),
                        durationMin: estimatedDuration,
                        subtotal: fareData.subtotal,
                        discount: promoFareData.discount,
                        finalFare: promoFareData.finalFare,
                        pricingRule: buildPricingRuleSnapshot(pricingResolution.data.pricingRule),
                    },
                },
            });

            await tx.airportRideDetail.update({
                where: { bookingId },
                data: {
                    ...updateAirportRideDetailFormatter({
                        ...validationResult.data,
                        airportId: airport.id,
                        airportName: airport.name,
                        terminalId: terminal?.id || null,
                        terminal: terminal?.name || (typeof terminalId === 'string' ? terminalId : null),
                    }),
                },
            });

            await tx.airportRideStatusLog.create({
                data: airportRideStatusLogFormatter({
                    bookingId,
                    status: booking.airportRideDetail?.currentStage || 'SCHEDULED',
                    note: AIRPORT_UPDATED_LOG_NOTE,
                    updatedByType: 'PASSENGER',
                    updatedById: resolveUserId(user),
                }),
            });

            if (promoFareData.promoCodeId) {
                await tx.adminPromoUsage.upsert({
                    where: { bookingId },
                    create: {
                        promoCodeId: promoFareData.promoCodeId,
                        passengerId: booking.passengerId,
                        bookingId,
                        discountAmount: promoFareData.discount,
                    },
                    update: {
                        promoCodeId: promoFareData.promoCodeId,
                        passengerId: booking.passengerId,
                        discountAmount: promoFareData.discount,
                        usedAt: new Date(),
                    },
                });
            } else {
                await tx.adminPromoUsage.deleteMany({
                    where: { bookingId },
                });
            }

            return tx.booking.findUnique({
                where: { bookingId: bookingId },
                include: bookingInclude,
            });
        });

        return returnFormatter(
            true,
            airportRideUpdatedSuccessfullyMessage,
            airportRideResponseFormatter(updatedBooking),
        );
    } catch (error) {
        return returnFormatter(false, error.message || airportRideUpdateFailedMessage, null);
    }
};

export const getAirportRideDetailsHelper = async (user, bookingId) => {
    try {
        if (!bookingId) {
            return returnFormatter(false, airportRideBookingIdRequiredMessage, null);
        }

        const booking = await prisma.booking.findFirst({
            where: {
                bookingId: bookingId,
                passengerId: resolveUserId(user),
                bookingType: 'AIRPORT',
                ...(user?.merchantId ? { merchantId: user.merchantId } : {}),
            },
            include: bookingInclude,
        });

        if (!booking) {
            return returnFormatter(false, airportRideNotFoundMessage, null);
        }

        return returnFormatter(
            true,
            airportRideFetchedSuccessfullyMessage,
            airportRideResponseFormatter(booking),
        );
    } catch (error) {
        return returnFormatter(false, airportRideFetchFailedMessage, error);
    }
};

export const getAirportRideHistoryHelper = async (user, query = {}) => {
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
            bookingType: 'AIRPORT',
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
                { dropAddress: { contains: search, mode: 'insensitive' } },
                {
                    airportRideDetail: {
                        is: {
                            OR: [
                                { airportName: { contains: search, mode: 'insensitive' } },
                                { flightNumber: { contains: search, mode: 'insensitive' } }
                            ]
                        }
                    }
                }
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
            airportRideHistoryFetchedSuccessfullyMessage,
            {
                rows: airportRideListResponseFormatter(bookings),
                summary: {
                    page,
                    limit,
                    total,
                    totalPages: Math.ceil(total / limit) || 1
                }
            },
        );
    } catch (error) {
        return returnFormatter(false, airportRideHistoryFetchFailedMessage, error);
    }
};

export const cancelAirportRideHelper = async (user, body) => {
    try {
        const validationResult = cancelAirportRideSchema.safeParse(body);

        if (!validationResult.success) {
            return returnFormatter(false, validationFailedMessage, validationResult.error.issues);
        }

        const { bookingId } = validationResult.data;
        const cancellationReason = validationResult.data.cancellationReason
            || validationResult.data.cancelReason
            || validationResult.data.reason
            || body?.cancellationReason
            || body?.cancelReason
            || body?.reason
            || 'Cancelled by passenger';

        if (!bookingId) {
            return returnFormatter(false, airportRideBookingIdRequiredMessage, null);
        }

        const booking = await prisma.booking.findFirst({
            where: {
                bookingId: bookingId,
                passengerId: resolveUserId(user),
                bookingType: 'AIRPORT',
                ...(user?.merchantId ? { merchantId: user.merchantId } : {}),
            },
            include: {
                airportRideDetail: true,
            },
        });

        if (!booking) {
            return returnFormatter(false, airportRideNotFoundMessage, null);
        }

        const cancellableStatuses = ['SCHEDULED', 'SCHEDULED_CONFIRMED', 'SEARCHING', 'WAITING', 'ACCEPTED', 'ARRIVED'];
        const cancellableStages = [
            'BOOKED',
            'SCHEDULED',
            'SEARCHING_DRIVER',
            'DRIVER_ASSIGNED',
            'DRIVER_EN_ROUTE',
            'DRIVER_ARRIVED_PICKUP',
        ];

        const currentStatus = String(booking.status || '').toUpperCase();
        const currentStage = String(booking.airportRideDetail?.currentStage || '').toUpperCase();

        if (
            !cancellableStatuses.includes(currentStatus) ||
            (currentStage && !cancellableStages.includes(currentStage))
        ) {
            return returnFormatter(false, invalidAirportRideStatusMessage, null);
        }

        const updatedBooking = await prisma.$transaction(async (tx) => {
            await tx.booking.update({
                where: { bookingId: bookingId },
                data: cancelAirportRideFormatter({ cancellationReason }),
            });

            await tx.airportRideDetail.update({
                where: { bookingId },
                data: {
                    currentStage: 'CANCELLED',
                },
            });

            await tx.airportRideStatusLog.create({
                data: airportRideStatusLogFormatter({
                    bookingId,
                    status: 'CANCELLED',
                    note: cancellationReason || AIRPORT_CANCELLED_LOG_NOTE,
                    updatedByType: 'PASSENGER',
                    updatedById: resolveUserId(user),
                }),
            });

            await releaseRewardRedemptionForBooking({
                userId: resolveUserId(user),
                bookingId,
                tx,
            });

            await tx.booking.update({
                where: { bookingId: bookingId },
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

            return tx.booking.findUnique({
                where: { bookingId: bookingId },
                include: bookingInclude,
            });
        });

        await closeOpenBookingRequests(bookingId, 'MISSED');
        const cancellationPayload = buildBookingCancellationPayload({
            bookingId,
            bookingType: updatedBooking.bookingType,
            status: updatedBooking.status,
            canceledBy: updatedBooking.canceledBy,
            cancellationReason: updatedBooking.cancellationReason,
            cancelledAt: updatedBooking.cancelledAt,
            extra: {
                currentStage: updatedBooking.airportRideDetail?.currentStage || null,
                isPaused: false,
            },
        });
        realtimeService.emitToPassenger(resolveUserId(user), 'booking.cancelled', cancellationPayload);
        realtimeService.emitToBooking(bookingId, 'booking.cancelled', cancellationPayload);

        return returnFormatter(
            true,
            airportRideCancelledSuccessfullyMessage,
            airportRideResponseFormatter(updatedBooking),
        );
    } catch (error) {
        return returnFormatter(false, airportRideCancellationFailedMessage, error);
    }
};

export const getAirportRideStatusHelper = async (user, bookingId) => {
    try {
        if (!bookingId) {
            return returnFormatter(false, airportRideBookingIdRequiredMessage, null);
        }

        const booking = await prisma.booking.findFirst({
            where: {
                bookingId: bookingId,
                passengerId: resolveUserId(user),
                bookingType: 'AIRPORT',
                ...(user?.merchantId ? { merchantId: user.merchantId } : {}),
            },
            include: {
                airportRideDetail: true,
                airportRideLogs: {
                    orderBy: {
                        createdAt: 'desc',
                    },
                },
            },
        });

        if (!booking) {
            return returnFormatter(false, airportRideNotFoundMessage, null);
        }

        return returnFormatter(true, airportRideStatusFetchedSuccessfullyMessage, {
            bookingId: booking.bookingId,
            status: booking.status,
            airportRideStage: booking.airportRideDetail?.currentStage || null,
            paymentStatus: booking.paymentStatus,
            scheduledAt: booking.scheduledAt,
            currentStage: booking.airportRideDetail?.currentStage || null,
            logs: booking.airportRideLogs,
            timeline: bookingTimelineResponseFormatter(booking.airportRideLogs || []),
        });
    } catch (error) {
        return returnFormatter(false, airportRideStatusFetchFailedMessage, error);
    }
};

export const getAirportRideTrackingHelper = async (user, bookingId) => {
    try {
        if (!bookingId) {
            return returnFormatter(false, airportRideBookingIdRequiredMessage, null);
        }

        const booking = await prisma.booking.findFirst({
            where: {
                bookingId: bookingId,
                passengerId: resolveUserId(user),
                bookingType: 'AIRPORT',
                ...(user?.merchantId ? { merchantId: user.merchantId } : {}),
            },
            include: {
                airportRideDetail: {
                    include: {
                        airport: true,
                        airportTerminal: true,
                    },
                },
                driver: true,
            },
        });

        if (!booking) {
            return returnFormatter(false, airportRideNotFoundMessage, null);
        }

        return returnFormatter(true, airportRideTrackingFetchedSuccessfullyMessage, {
            bookingId: booking.bookingId,
            status: booking.status,
            airportRideStage: booking.airportRideDetail?.currentStage || null,
            pickup: {
                lat: booking.pickupLat,
                long: booking.pickupLong,
                address: booking.pickupAddress,
            },
            drop: {
                lat: booking.dropLat,
                long: booking.dropLong,
                address: booking.dropAddress,
            },
            driver: bookingDriverResponseFormatter(booking.driver, booking),
            scheduledAt: booking.scheduledAt,
            airportRideDetail: booking.airportRideDetail || null,
        });
    } catch (error) {
        return returnFormatter(false, airportRideTrackingFetchFailedMessage, error);
    }
};

export const applyAirportRidePromoHelper = async (user, body) => {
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
            return returnFormatter(false, invalidAirportPromoCodeMessage, null);
        }

        const booking = await prisma.booking.findFirst({
            where: {
                bookingId: bookingId,
                passengerId: resolveUserId(user),
                bookingType: 'AIRPORT',
                ...(user?.merchantId ? { merchantId: user.merchantId } : {}),
            },
        });

        if (!booking) {
            return returnFormatter(false, airportRideNotFoundMessage, null);
        }

        const promoExpiryThreshold = getExpiryLookupThreshold();
        const promo = await prisma.promoCode.findFirst({
            where: {
                ...(booking.merchantId ? { merchantId: booking.merchantId } : {}),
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

        if (!promo) {
            const rawCouponRecord = await prisma.coupon.findFirst({
                where: {
                    ...(booking.merchantId ? { merchantId: booking.merchantId } : {}),
                    isUsed: false,
                    expiryDate: { gte: promoExpiryThreshold },
                    OR: [
                        { id: promoIdentifier },
                        { couponCode: { equals: promoIdentifier, mode: 'insensitive' } },
                    ],
                    ...(booking.passengerId ? { passengerId: booking.passengerId } : {}),
                },
            });
            const couponRecord = rawCouponRecord && !isExpiryDateExpired(rawCouponRecord.expiryDate) ? rawCouponRecord : null;

            if (couponRecord) {
                const baseAmount = Number(booking.subtotal || booking.fare || 0);
                const discount = promoDecimalTwo(Math.min(baseAmount, promoToNumber(couponRecord.discountValue)));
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

                return returnFormatter(true, airportRidePromoAppliedSuccessfullyMessage, airportRideResponseFormatter(updated));
            }

            return returnFormatter(false, invalidAirportPromoCodeMessage, null);
        }

        const serviceTypeId = await getAirportServiceTypeId();

        if (!serviceTypeId) {
            return returnFormatter(false, invalidAirportPromoCodeMessage, null);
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
                ? airportPromoCodeLocationMismatchMessage
                : applicability.message;

            return returnFormatter(false, message || invalidAirportPromoCodeMessage, null);
        }

        const baseAmount = Number(booking.subtotal || booking.fare || 0);
        const discount = calculatePromoDiscount({
            promoCode: promo,
            amount: baseAmount,
        });
        const finalFare = promoDecimalTwo(
            baseAmount +
            Number(booking.tipAmount || 0) -
            discount
        );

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
                where: {
                    bookingId,
                },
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

        return returnFormatter(
            true,
            airportRidePromoAppliedSuccessfullyMessage,
            airportRideResponseFormatter(updated),
        );
    } catch (error) {
        return returnFormatter(false, airportRidePromoApplyFailedMessage, error);
    }
};

export const removeAirportRidePromoHelper = async (user, body) => {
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
                bookingType: 'AIRPORT',
                ...(user?.merchantId ? { merchantId: user.merchantId } : {}),
            },
            include: bookingInclude,
        });

        if (!booking) {
            return returnFormatter(false, airportRideNotFoundMessage, null);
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

        return returnFormatter(true, promoRemovedSuccessfullyMessage, airportRideResponseFormatter(updated));
    } catch (error) {
        return returnFormatter(false, promoRemoveFailedMessage, error);
    }
};

export const applyAirportRideRewardHelper = async (user, body) => {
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
                bookingType: 'AIRPORT',
                ...(user?.merchantId ? { merchantId: user.merchantId } : {}),
            },
            include: bookingInclude,
        });

        if (!booking) {
            return returnFormatter(false, airportRideNotFoundMessage, null);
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

        return returnFormatter(true, rewardAppliedSuccessfullyMessage, airportRideResponseFormatter(updated));
    } catch (error) {
        if (error?.rewardResult) return error.rewardResult;
        return returnFormatter(false, rewardApplyFailedMessage, error);
    }
};

export const removeAirportRideRewardHelper = async (user, body) => {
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
                bookingType: 'AIRPORT',
                ...(user?.merchantId ? { merchantId: user.merchantId } : {}),
            },
            include: bookingInclude,
        });

        if (!booking) {
            return returnFormatter(false, airportRideNotFoundMessage, null);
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

        return returnFormatter(true, rewardRemovedSuccessfullyMessage, airportRideResponseFormatter(updated));
    } catch (error) {
        return returnFormatter(false, rewardRemoveFailedMessage, error);
    }
};
