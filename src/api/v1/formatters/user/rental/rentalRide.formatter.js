import {
    bookingDriverResponseFormatter,
    bookingUiRulesFormatter,
} from '../bookingUiRules.formatter.js';
import { bookingTimelineResponseFormatter } from '../ride/rideTimeline.formatter.js';
import { toRound2 } from '../../../utils/currency.js';
import { generateTrackingToken } from '../../../utils/tracking.util.js';

export const rentalRideFareEstimateFormatter = ({
    vehicleCategoryId,
    stateId,
    pickupLocation,
    scheduledDate,
    packageHours,
    packageKms,
    packageName,
    packageDescription,
    paymentMethod,
    promoCode,
    promoCodeId,
    tipAmount,
    pricingRuleId,
    packageId,
}) => ({
    vehicleCategoryId,
    stateId: stateId || null,
    pickupLocation,
    scheduledDate: scheduledDate || null,
    packageHours,
    packageKms,
    packageName: packageName || null,
    packageDescription: packageDescription || null,
    paymentMethod: paymentMethod || null,
    promoCode: promoCode || promoCodeId || null,
    promoCodeId: promoCodeId || promoCode || null,
    tipAmount: toRound2(tipAmount || 0),
    pricingRuleId: pricingRuleId || packageId || null,
    packageId: packageId || pricingRuleId || null,
});

export const createRentalRideBookingFormatter = ({
    bookingId,
    displayId,
    passengerId,
    merchantId = null,
    vehicleCategoryId,
    pickupLocation,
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
    scheduledDate,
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
}) => ({
    cashCollectionStatus: String(paymentMethod || '').toUpperCase() === 'CASH' ? 'PENDING' : null,
    cashCollectedAt: null,
    cashCollectedBy: null,
    bookingId: bookingId,
    displayId,
    trackingToken: generateTrackingToken(),
    passengerId,
    merchantId,
    vehicleCategoryId,
    bookingType: 'RENTAL',
    status: advancePaymentStatus === 'PENDING' ? 'PAYMENT_REQUIRED' : (scheduledDate ? 'SCHEDULED' : 'SEARCHING'),
    pickupAddress: pickupLocation.address,
    pickupLat: pickupLocation.latitude,
    pickupLong: pickupLocation.longitude,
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
    isScheduled: Boolean(scheduledDate),
    scheduledAt: scheduledDate ? new Date(scheduledDate) : null,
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
});

export const createRentalRideDetailFormatter = ({
    bookingId,
    packageName,
    packageHours,
    packageKms,
    scheduledDate,
    packageFare,
    extraKmCharge,
    extraMinuteCharge,
    packageDescription,
    routeSummary,
}) => ({
    bookingId,
    packageName: packageName || null,
    packageHours,
    packageKms,
    scheduledDate: scheduledDate ? new Date(scheduledDate) : null,
    isScheduledRide: Boolean(scheduledDate),
    packageFare: toRound2(packageFare),
    extraKmCharge: toRound2(extraKmCharge),
    extraMinuteCharge: toRound2(extraMinuteCharge),
    packageDescription: packageDescription || null,
    routeSummary: routeSummary || null,
    currentStage: scheduledDate ? 'SCHEDULED' : 'BOOKED',
});

export const updateRentalRideBookingFormatter = (body) => {
    const updateData = {};

    if (body.pickupLocation) {
        updateData.pickupAddress = body.pickupLocation.address;
        updateData.pickupLat = body.pickupLocation.latitude;
        updateData.pickupLong = body.pickupLocation.longitude;
    }

    if (body.paymentMethod) updateData.paymentMethod = body.paymentMethod;
    if (body.promoCodeId !== undefined) updateData.promoCodeId = body.promoCodeId || null;
    if (body.tipAmount !== undefined) updateData.tipAmount = body.tipAmount;
    if (body.scheduledDate !== undefined) {
        updateData.scheduledAt = body.scheduledDate ? new Date(body.scheduledDate) : null;
        updateData.isScheduled = Boolean(body.scheduledDate);
    }
    if (body.stateId !== undefined) updateData.stateId = body.stateId || null;

    return updateData;
};

export const updateRentalRideDetailFormatter = (body) => {
    const updateData = {};

    if (body.packageHours !== undefined) updateData.packageHours = body.packageHours;
    if (body.packageKms !== undefined) updateData.packageKms = body.packageKms;
    if (body.scheduledDate !== undefined) {
        updateData.scheduledDate = body.scheduledDate ? new Date(body.scheduledDate) : null;
        updateData.isScheduledRide = Boolean(body.scheduledDate);
        updateData.currentStage = body.scheduledDate ? 'SCHEDULED' : 'BOOKED';
    }
    if (body.packageFare !== undefined) updateData.packageFare = body.packageFare;
    if (body.extraKmCharge !== undefined) updateData.extraKmCharge = body.extraKmCharge;
    if (body.extraMinuteCharge !== undefined) updateData.extraMinuteCharge = body.extraMinuteCharge;
    if (body.packageDescription !== undefined) {
        updateData.packageDescription = body.packageDescription || null;
    }
    if (body.routeSummary !== undefined) updateData.routeSummary = body.routeSummary || null;

    return updateData;
};

export const rentalRideStatusLogFormatter = ({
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

export const cancelRentalRideFormatter = ({ cancellationReason }) => ({
    status: 'CANCELED',
    canceledBy: 'PASSENGER',
    cancellationReason: cancellationReason || 'Cancelled by passenger',
});

export const rentalRideResponseFormatter = (booking) => ({
    ...bookingUiRulesFormatter(booking),
    bookingId: booking.bookingId,
    displayId: booking.displayId,
    status: booking.status,
    bookingType: booking.bookingType,
    pickupAddress: booking.pickupAddress,
    pickupLat: booking.pickupLat,
    pickupLong: booking.pickupLong,
    paymentMethod: booking.paymentMethod,
    paymentStatus: booking.paymentStatus,
    cashCollectionStatus: booking.cashCollectionStatus || null,
    cashCollectedAt: booking.cashCollectedAt || null,
    cashCollectedBy: booking.cashCollectedBy || null,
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
    rentalRideDetail: booking.rentalRideDetail
        ? {
            packageName: booking.rentalRideDetail.packageName,
            packageHours: booking.rentalRideDetail.packageHours,
            packageKms: booking.rentalRideDetail.packageKms,
            scheduledDate: booking.rentalRideDetail.scheduledDate,
            isScheduledRide: booking.rentalRideDetail.isScheduledRide,
            packageFare: toRound2(booking.rentalRideDetail.packageFare),
            extraKmCharge: toRound2(booking.rentalRideDetail.extraKmCharge),
            extraMinuteCharge: toRound2(booking.rentalRideDetail.extraMinuteCharge),
            packageDescription: booking.rentalRideDetail.packageDescription,
            routeSummary: booking.rentalRideDetail.routeSummary,
            currentStage: booking.rentalRideDetail.currentStage,
            createdAt: booking.rentalRideDetail.createdAt,
            updatedAt: booking.rentalRideDetail.updatedAt,
        }
        : null,
    rentalRideLogs: booking.rentalRideLogs || [],
    timeline: bookingTimelineResponseFormatter(booking.rentalRideLogs || []),
});

export const rentalRideListResponseFormatter = (bookings = []) =>
    bookings.map((booking) => rentalRideResponseFormatter(booking));

