import {
    bookingDriverResponseFormatter,
    bookingUiRulesFormatter,
} from '../bookingUiRules.formatter.js';
import { bookingTimelineResponseFormatter } from '../ride/rideTimeline.formatter.js';
import { toRound2 } from '../../../utils/currency.js';
import { generateTrackingToken } from '../../../utils/tracking.util.js';

export const airportRideFareEstimateFormatter = ({
    tripType,
    vehicleCategoryId,
    stateId,
    pickupLocation,
    dropLocation,
    airportId,
    airportName,
    terminalId,
    terminal,
    flightNumber,
    scheduledDate,
    promoCode,
    promoCodeId,
    tipAmount,
}) => ({
    tripType,
    vehicleCategoryId,
    stateId: stateId || null,
    pickupLocation,
    dropLocation,
    airportId: airportId || null,
    airportName,
    terminalId: terminalId || null,
    terminal: terminal || null,
    flightNumber: flightNumber || null,
    scheduledDate,
    promoCode: promoCode || promoCodeId || null,
    promoCodeId: promoCodeId || promoCode || null,
    tipAmount: toRound2(tipAmount || 0),
});

export const createAirportRideBookingFormatter = ({
    bookingId,
    displayId,
    passengerId,
    merchantId = null,
    vehicleCategoryId,
    stateId,
    pickupLocation,
    dropLocation,
    paymentMethod,
    estimatedDistance,
    bookingDuration = null,
    fare,
    discount,
    subtotal,
    finalFare,
    tipAmount,
    promoCodeId,
    scheduledDate,
    isScheduled,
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
    bookingType: 'AIRPORT',
    status: advancePaymentStatus === 'PENDING' ? 'PAYMENT_REQUIRED' : ((isScheduled !== undefined ? Boolean(isScheduled) : Boolean(scheduledDate)) ? 'SCHEDULED' : 'SEARCHING'),
    pickupAddress: pickupLocation.address,
    pickupLat: pickupLocation.latitude,
    pickupLong: pickupLocation.longitude,
    dropAddress: dropLocation.address,
    dropLat: dropLocation.latitude,
    dropLong: dropLocation.longitude,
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
    isScheduled: isScheduled !== undefined ? Boolean(isScheduled) : Boolean(scheduledDate),
    scheduledAt: (isScheduled !== undefined ? Boolean(isScheduled) : Boolean(scheduledDate)) && scheduledDate ? new Date(scheduledDate) : null,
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

export const createAirportRideDetailFormatter = ({
    bookingId,
    tripType,
    airportId,
    airportName,
    terminalId,
    terminal,
    flightNumber,
    scheduledDate,
    isScheduled,
    tipAmount,
}) => ({
    bookingId,
    tripType,
    airportId: airportId || null,
    airportName,
    terminalId: terminalId || null,
    terminal: terminal || null,
    flightNumber: flightNumber || null,
    scheduledDate: scheduledDate ? new Date(scheduledDate) : new Date(),
    isScheduledRide: isScheduled !== undefined ? Boolean(isScheduled) : Boolean(scheduledDate),
    tipAmount: toRound2(tipAmount || 0),
    currentStage: (isScheduled !== undefined ? Boolean(isScheduled) : Boolean(scheduledDate)) ? 'SCHEDULED' : 'BOOKED',
});

export const updateAirportRideBookingFormatter = (body) => {
    const {
        pickupLocation,
        dropLocation,
        paymentMethod,
        promoCodeId,
        scheduledDate,
        tipAmount,
        stateId,
    } = body;

    const updateData = {};

    if (pickupLocation) {
        updateData.pickupAddress = pickupLocation.address;
        updateData.pickupLat = pickupLocation.latitude;
        updateData.pickupLong = pickupLocation.longitude;
    }

    if (dropLocation) {
        updateData.dropAddress = dropLocation.address;
        updateData.dropLat = dropLocation.latitude;
        updateData.dropLong = dropLocation.longitude;
    }

    if (paymentMethod) updateData.paymentMethod = paymentMethod;
    if (promoCodeId !== undefined) updateData.promoCodeId = promoCodeId || null;
    if (scheduledDate) updateData.scheduledAt = new Date(scheduledDate);
    if (tipAmount !== undefined) updateData.tipAmount = tipAmount;
    if (stateId !== undefined) updateData.stateId = stateId || null;

    return updateData;
};

export const updateAirportRideDetailFormatter = (body) => {
    const {
        airportId,
        airportName,
        terminalId,
        terminal,
        flightNumber,
        scheduledDate,
        tipAmount,
    } = body;

    const updateData = {};

    if (airportId !== undefined) updateData.airportId = airportId || null;
    if (airportName) updateData.airportName = airportName;
    if (terminalId !== undefined) updateData.terminalId = terminalId || null;
    if (terminal !== undefined) updateData.terminal = terminal || null;
    if (flightNumber !== undefined) updateData.flightNumber = flightNumber || null;
    if (scheduledDate) updateData.scheduledDate = new Date(scheduledDate);
    if (tipAmount !== undefined) updateData.tipAmount = tipAmount;

    return updateData;
};

export const airportRideStatusLogFormatter = ({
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

export const cancelAirportRideFormatter = ({ cancellationReason }) => ({
    status: 'CANCELED',
    canceledBy: 'PASSENGER',
    cancellationReason: cancellationReason || 'Cancelled by passenger',
});

export const airportRideResponseFormatter = (booking) => ({
    ...bookingUiRulesFormatter(booking),
    bookingId: booking.bookingId,
    displayId: booking.displayId,
    status: booking.status,
    bookingType: booking.bookingType,
    airportRideStage: booking.airportRideDetail?.currentStage || null,
    pickupAddress: booking.pickupAddress,
    pickupLat: booking.pickupLat,
    pickupLong: booking.pickupLong,
    dropAddress: booking.dropAddress,
    dropLat: booking.dropLat,
    dropLong: booking.dropLong,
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
    airportRideDetail: booking.airportRideDetail
        ? {
            tripType: booking.airportRideDetail.tripType,
            airportId: booking.airportRideDetail.airportId,
            airportName: booking.airportRideDetail.airportName,
            terminalId: booking.airportRideDetail.terminalId,
            terminal: booking.airportRideDetail.terminal,
            flightNumber: booking.airportRideDetail.flightNumber,
            scheduledDate: booking.airportRideDetail.scheduledDate,
            isScheduledRide: booking.airportRideDetail.isScheduledRide,
            tipAmount: toRound2(booking.airportRideDetail.tipAmount),
            currentStage: booking.airportRideDetail.currentStage,
            airport: booking.airportRideDetail.airport || null,
            airportTerminal: booking.airportRideDetail.airportTerminal || null,
            createdAt: booking.airportRideDetail.createdAt,
            updatedAt: booking.airportRideDetail.updatedAt,
        }
        : null,
    airportRideLogs: booking.airportRideLogs || [],
    timeline: bookingTimelineResponseFormatter(booking.airportRideLogs || []),
});

export const airportRideListResponseFormatter = (bookings = []) =>
    bookings.map((booking) => airportRideResponseFormatter(booking));

