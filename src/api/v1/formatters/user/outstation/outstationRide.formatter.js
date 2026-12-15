import {
    bookingDriverResponseFormatter,
    bookingUiRulesFormatter,
} from '../bookingUiRules.formatter.js';
import { bookingTimelineResponseFormatter } from '../ride/rideTimeline.formatter.js';
import { toRound2 } from '../../../utils/currency.js';
import { generateTrackingToken } from '../../../utils/tracking.util.js';

export const outstationRideFareEstimateFormatter = ({
    vehicleCategoryId,
    stateId,
    cityId,
    routeId,
    pickupLocation,
    dropLocation,
    tripMode,
    departureDate,
    paymentMethod,
    promoCode,
    promoCodeId,
    tipAmount,
}) => ({
    vehicleCategoryId,
    stateId: stateId || null,
    cityId: cityId || null,
    routeId: routeId || null,
    pickupLocation,
    dropLocation,
    tripMode,
    departureDate,
    paymentMethod: paymentMethod || null,
    promoCode: promoCode || promoCodeId || null,
    promoCodeId: promoCodeId || promoCode || null,
    tipAmount: toRound2(tipAmount || 0),
});

export const createOutstationRideBookingFormatter = ({
    bookingId,
    displayId,
    passengerId,
    vehicleCategoryId,
    pickupLocation,
    dropLocation,
    pickupCityId,
    dropCityId,
    stateId,
    paymentMethod,
    estimatedDistance,
    bookingDuration = null,
    fare,
    discount,
    subtotal,
    finalFare,
    promoCodeId,
    tipAmount,
    departureDate,
    isScheduled,
    tripMode,
    pricingRuleId,
    pricingScope,
    pricingVersion,
    pricingSnapshot,
    fareBreakdownSnapshot,
    advanceAmount,
    advancePaymentMethod,
    advancePaymentStatus,
    bookedFor = 'SELF',
    bookedForName = null,
    bookedForPhone = null,
    bookedForEmail = null,
    routeId = null,
}) => {
    const effectiveIsScheduled = isScheduled !== undefined ? Boolean(isScheduled) : Boolean(departureDate);
    return {
    cashCollectionStatus: String(paymentMethod || '').toUpperCase() === 'CASH' ? 'PENDING' : null,
    cashCollectedAt: null,
    cashCollectedBy: null,
    bookingId: bookingId,
    displayId,
    trackingToken: generateTrackingToken(),
    passengerId,
    vehicleCategoryId,
    bookingType: 'OUTSTATION',
    status: advancePaymentStatus === 'PENDING' ? 'PAYMENT_REQUIRED' : (effectiveIsScheduled ? 'SCHEDULED' : 'SEARCHING'),
    pickupAddress: pickupLocation.address,
    pickupLat: pickupLocation.latitude,
    pickupLong: pickupLocation.longitude,
    dropAddress: dropLocation.address,
    dropLat: dropLocation.latitude,
    dropLong: dropLocation.longitude,
    pickupCityId: pickupCityId || null,
    dropCityId: dropCityId || null,
    stateId: stateId || null,
    paymentMethod,
    paymentStatus: 'PENDING',
    estimatedDistance,
    bookingDuration: bookingDuration != null ? Math.round(Number(bookingDuration)) : null,
    fare: toRound2(fare),
    discount: toRound2(discount),
    subtotal: toRound2(subtotal),
    finalFare: toRound2(finalFare),
    tipAmount: toRound2(tipAmount || 0),
    promoCodeId: promoCodeId || null,
    isScheduled: effectiveIsScheduled,
    scheduledAt: effectiveIsScheduled && departureDate ? new Date(departureDate) : null,
    isRoundTrip: tripMode === 'ROUND_TRIP',
    routeId: routeId || null,
    bookedFor: (bookedFor && String(bookedFor).toUpperCase() === 'OTHER') ? 'OTHER' : 'SELF',
    bookedForName: bookedForName || null,
    bookedForPhone: bookedForPhone || null,
    bookedForEmail: bookedForEmail || null,
    pricingRuleId: pricingRuleId || null,
    pricingScope: pricingScope || null,
    pricingVersion: pricingVersion ?? null,
    pricingSnapshot: pricingSnapshot || null,
    fareBreakdownSnapshot: fareBreakdownSnapshot || null,
    advanceAmount: advanceAmount != null ? toRound2(advanceAmount) : null,
    advancePaymentMethod: advancePaymentMethod || null,
    advancePaymentStatus: advancePaymentStatus || null,
    };
};

export const createOutstationRideDetailFormatter = ({
    bookingId,
    tripMode,
    pickupLocation,
    dropLocation,
    departureDate,
    isScheduled,
    estimatedDistanceKm,
    baseFare,
    nightCharge,
    routeId,
}) => {
    const effectiveIsScheduled = isScheduled !== undefined ? Boolean(isScheduled) : true;
    return {
    bookingId,
    tripMode,
    originCityName: pickupLocation.address,
    destinationCityName: dropLocation.address,
    departureDate: new Date(departureDate),
    estimatedDistanceKm,
    baseFare: toRound2(baseFare),
    nightCharge: toRound2(nightCharge),
    routeSummary: `${pickupLocation.address} -> ${dropLocation.address}`,
    routeId: routeId || null,
    currentStage: effectiveIsScheduled ? 'SCHEDULED' : 'BOOKED',
    };
};

export const updateOutstationRideBookingFormatter = (body) => {
    const updateData = {};

    if (body.pickupLocation) {
        updateData.pickupAddress = body.pickupLocation.address;
        updateData.pickupLat = body.pickupLocation.latitude;
        updateData.pickupLong = body.pickupLocation.longitude;
    }

    if (body.dropLocation) {
        updateData.dropAddress = body.dropLocation.address;
        updateData.dropLat = body.dropLocation.latitude;
        updateData.dropLong = body.dropLocation.longitude;
    }

    if (body.paymentMethod) updateData.paymentMethod = body.paymentMethod;
    if (body.promoCodeId !== undefined) updateData.promoCodeId = body.promoCodeId || null;
    if (body.tipAmount !== undefined) updateData.tipAmount = body.tipAmount;
    if (body.departureDate) updateData.scheduledAt = new Date(body.departureDate);
    if (body.stateId !== undefined) updateData.stateId = body.stateId || null;
    if (body.tripMode) updateData.isRoundTrip = body.tripMode === 'ROUND_TRIP';

    return updateData;
};

export const updateOutstationRideDetailFormatter = (body) => {
    const updateData = {};

    if (body.tripMode) updateData.tripMode = body.tripMode;
    if (body.departureDate) updateData.departureDate = new Date(body.departureDate);
    if (body.estimatedDistanceKm !== undefined) updateData.estimatedDistanceKm = body.estimatedDistanceKm;
    if (body.baseFare !== undefined) updateData.baseFare = body.baseFare;
    if (body.nightCharge !== undefined) updateData.nightCharge = body.nightCharge;
    if (body.pickupLocation && body.dropLocation) {
        updateData.originCityName = body.pickupLocation.address;
        updateData.destinationCityName = body.dropLocation.address;
        updateData.routeSummary = `${body.pickupLocation.address} -> ${body.dropLocation.address}`;
    }

    return updateData;
};

export const outstationRideStatusLogFormatter = ({
    bookingId,
    status,
    note,
    updatedByType,
    updatedById,
}) => ({
    bookingId,
    status,
    note: note || null,
    updatedByType,
    updatedById: updatedById || null,
});

export const cancelOutstationRideFormatter = ({ cancellationReason, cancelReason, reason } = {}) => ({
    status: 'CANCELED',
    canceledBy: 'PASSENGER',
    cancellationReason: cancellationReason || cancelReason || reason || 'Cancelled by passenger',
});

export const outstationRideResponseFormatter = (booking) => ({
    ...bookingUiRulesFormatter(booking),
    bookingId: booking.bookingId,
    displayId: booking.displayId,
    status: booking.status,
    statusLabel: String(booking.status || '').replaceAll('_', ' '),
    bookingType: booking.bookingType,
    pickupAddress: booking.pickupAddress,
    pickupLat: booking.pickupLat,
    pickupLong: booking.pickupLong,
    pickupCityId: booking.pickupCityId || null,
    dropAddress: booking.dropAddress,
    dropLat: booking.dropLat,
    dropLong: booking.dropLong,
    dropCityId: booking.dropCityId || null,
    paymentMethod: booking.paymentMethod,
    paymentStatus: booking.paymentStatus,
    cashCollectionStatus: booking.cashCollectionStatus || null,
    cashCollectedAt: booking.cashCollectedAt || null,
    cashCollectedBy: booking.cashCollectedBy || null,
    canceledBy: booking.canceledBy || 'NOT_CANCELED',
    cancellationReason: booking.cancellationReason || null,
    cancelledAt: booking.cancelledAt || null,
    cancellation: booking.cancellationReason || booking.cancelledAt
        ? {
            canceledBy: booking.canceledBy || 'NOT_CANCELED',
            cancellationReason: booking.cancellationReason || null,
            cancelledAt: booking.cancelledAt || null,
        }
        : null,
    pricingRuleId: booking.pricingRuleId || null,
    pricingScope: booking.pricingScope || null,
    pricingVersion: booking.pricingVersion ?? null,
    pricingSnapshot: booking.pricingSnapshot || null,
    fareBreakdownSnapshot: booking.fareBreakdownSnapshot || null,
    estimatedDistance: booking.estimatedDistance,
    fare: toRound2(booking.fare),
    discount: toRound2(booking.discount),
    appliedRewardCoins: booking.appliedRewardCoins ? Number(booking.appliedRewardCoins) : 0,
    rewardDiscountAmount: toRound2(booking.rewardDiscountAmount),
    subtotal: toRound2(booking.subtotal),
    finalFare: toRound2(booking.finalFare),
    tipAmount: toRound2(booking.tipAmount),
    scheduledAt: booking.scheduledAt,
    isRoundTrip: booking.isRoundTrip,
    routeId: booking.routeId || null,
    createdAt: booking.createdAt,
    updatedAt: booking.updatedAt,
    driver: bookingDriverResponseFormatter(booking.driver, booking),
    vehicleCategory: booking.vehicleCategory || null,
    promoCodeId: booking.promoCodeId || null,
    discountAmount: toRound2(booking.discount),
    appliedPromo: booking.promoCode
        ? {
            id: booking.promoCode.id,
            code: booking.promoCode.code,
            title: booking.promoCode.title,
            discountType: booking.promoCode.discountType,
            discountValue: toRound2(booking.promoCode.discountValue),
            maxDiscountAmount: booking.promoCode.maxDiscountAmount != null ? toRound2(booking.promoCode.maxDiscountAmount) : null,
            discountAmount: toRound2(booking.discount),
        }
        : null,
    outstationRideDetail: booking.outstationRideDetail
        ? {
            tripMode: booking.outstationRideDetail.tripMode,
            stageLabel: String(booking.outstationRideDetail.currentStage || '').replaceAll('_', ' '),
            originCityName: booking.outstationRideDetail.originCityName,
            destinationCityName: booking.outstationRideDetail.destinationCityName,
            departureDate: booking.outstationRideDetail.departureDate,
            estimatedDistanceKm: booking.outstationRideDetail.estimatedDistanceKm,
            baseFare: toRound2(booking.outstationRideDetail.baseFare),
            nightCharge: toRound2(booking.outstationRideDetail.nightCharge),
            routeSummary: booking.outstationRideDetail.routeSummary,
            routeId: booking.outstationRideDetail.routeId || null,
            serviceNotes: booking.outstationRideDetail.serviceNotes,
            isPaused: booking.outstationRideDetail.isPaused,
            pausedAt: booking.outstationRideDetail.pausedAt,
            pausedReason: booking.outstationRideDetail.pausedReason,
            pausedFromStage: booking.outstationRideDetail.pausedFromStage,
            currentStage: booking.outstationRideDetail.currentStage,
            createdAt: booking.outstationRideDetail.createdAt,
            updatedAt: booking.outstationRideDetail.updatedAt,
        }
        : null,
    outstationRideLogs: booking.outstationRideLogs || [],
    timeline: bookingTimelineResponseFormatter(booking.outstationRideLogs || []),
});

export const outstationRideListResponseFormatter = (bookings = []) =>
    bookings.map((booking) => outstationRideResponseFormatter(booking));

