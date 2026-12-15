
import {
    bookingDriverResponseFormatter,
    bookingUiRulesFormatter,
} from '../bookingUiRules.formatter.js';
import { bookingTimelineResponseFormatter } from '../ride/rideTimeline.formatter.js';
import { toRound2 } from '../../../utils/currency.js';
import { generateTrackingToken } from '../../../utils/tracking.util.js';

export const parcelFareEstimateFormatter = ({
    pickupLocation,
    dropLocation,
    vehicleCategoryId,
    parcelCategory,
    parcelWeightText,
    promoCodeId,
    parcelValue,
    isFragile,
    payAt,
    tipAmount = 0,
}) => ({
    pickupLocation,
    dropLocation,
    vehicleCategoryId,
    parcelCategory,
    parcelWeightText,
    promoCodeId: promoCodeId || null,
    parcelValue: toRound2(parcelValue || 0),
    isFragile: Boolean(isFragile),
    payAt: payAt || 'PICKUP',
    tipAmount: toRound2(tipAmount || 0),
});

export const createParcelBookingFormatter = ({
    bookingId,
    passengerId,
    merchantId = null,
    vehicleCategoryId,
    pickupLocation,
    dropLocation,
    paymentMethod,
    estimatedDistance,
    bookingDuration = null,
    fare,
    discount,
    subtotal,
    tipAmount = 0,
    finalFare,
    promoCodeId,
    pricingRuleId,
    pricingScope,
    pricingVersion,
    pricingSnapshot,
    fareBreakdownSnapshot,
    advanceAmount = null,
    advancePaymentMethod = null,
    advancePaymentStatus = null,
    pickupDate = null,
    bookedFor = 'SELF',
    bookedForName = null,
    bookedForPhone = null,
    bookedForEmail = null,
}) => ({
    cashCollectionStatus: String(paymentMethod || '').toUpperCase() === 'CASH' ? 'PENDING' : null,
    cashCollectedAt: null,
    cashCollectedBy: null,
    bookingId: bookingId,
    trackingToken: generateTrackingToken(),
    passengerId,
    merchantId,
    vehicleCategoryId,
    bookingType: 'PARCEL',
    status: advancePaymentStatus === 'PENDING' ? 'PAYMENT_REQUIRED' : (pickupDate ? 'SCHEDULED' : 'SEARCHING'),
    pickupAddress: pickupLocation.address,
    pickupLat: pickupLocation.latitude,
    pickupLong: pickupLocation.longitude,
    dropAddress: dropLocation.address,
    dropLat: dropLocation.latitude,
    dropLong: dropLocation.longitude,
    estimatedDistance,
    bookingDuration: bookingDuration != null ? Math.round(Number(bookingDuration)) : null,
    fare: toRound2(fare),
    discount: toRound2(discount),
    subtotal: toRound2(subtotal),
    tipAmount: toRound2(tipAmount || 0),
    finalFare: toRound2(finalFare),
    paymentMethod,
    paymentStatus: paymentMethod === 'ONLINE' ? 'PENDING' : 'PENDING',
    promoCodeId: promoCodeId || null,
    parcelStage: 'BOOKED',
    isScheduled: Boolean(pickupDate),
    scheduledAt: pickupDate ? new Date(pickupDate) : null,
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

export const createParcelDetailFormatter = ({
    bookingId,
    senderName,
    senderPhone,
    receiverName,
    receiverPhone,
    pickupHouseNo,
    dropHouseNo,
    useMyContact,
    parcelCategory,
    parcelWeightText,
    parcelInstruction,
    payAt,
    parcelValue,
    isFragile,
    pickupOtp,
    deliveryOtp,
    pricingSnapshot,
}) => ({
    bookingId,
    senderName,
    senderPhone,
    receiverName: receiverName || null,
    receiverPhone: receiverPhone || null,
    pickupHouseNo: pickupHouseNo || null,
    dropHouseNo: dropHouseNo || null,
    useMyContact: Boolean(useMyContact),
    parcelCategory,
    parcelWeightText: parcelWeightText || null,
    parcelInstruction: parcelInstruction || null,
    payAt,
    parcelValue: toRound2(parcelValue || 0),
    isFragile: Boolean(isFragile),
    pickupOtp: pickupOtp || null,
    deliveryOtp: deliveryOtp || null,
    pricingSnapshot: pricingSnapshot || null,
    currentStage: 'BOOKED',
});

export const parcelStatusLogFormatter = ({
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

export const parcelBookingResponseFormatter = (booking) => ({
    ...bookingUiRulesFormatter(booking),
    bookingId: booking.bookingId,
    displayId: booking.displayId,
    status: booking.status,
    bookingType: booking.bookingType,
    parcelStage: booking.parcelStage,
    rideOtp: booking.startOtp || booking.passenger?.rideOtp || null,
    startOtp: booking.startOtp || null,
    pickupAddress: booking.pickupAddress,
    pickupLat: booking.pickupLat,
    pickupLong: booking.pickupLong,
    dropAddress: booking.dropAddress,
    dropLat: booking.dropLat,
    dropLong: booking.dropLong,
    estimatedDistance: booking.estimatedDistance,
    fare: toRound2(booking.fare),
    discount: toRound2(booking.discount),
    appliedRewardCoins: booking.appliedRewardCoins ? Number(booking.appliedRewardCoins) : 0,
    rewardDiscountAmount: toRound2(booking.rewardDiscountAmount),
    subtotal: toRound2(booking.subtotal),
    tipAmount: toRound2(booking.tipAmount || 0),
    finalFare: toRound2(booking.finalFare),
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
    createdAt: booking.createdAt,
    updatedAt: booking.updatedAt,
    passengerId: booking.passengerId,
    driverId: booking.driverId,
    driver: bookingDriverResponseFormatter(booking.driver, booking),
    vehicleCategory: booking.vehicleCategory || null,
    promoCodeId: booking.promoCodeId || null,
    appliedPromo: booking.promoCode
        ? {
            id: booking.promoCode.id,
            code: booking.promoCode.code,
            title: booking.promoCode.title,
            discountType: booking.promoCode.discountType,
            discountValue: toRound2(booking.promoCode.discountValue),
            maxDiscountAmount: booking.promoCode.maxDiscountAmount ? toRound2(booking.promoCode.maxDiscountAmount) : null,
        }
        : null,
    fareBreakdown: booking.parcelDetail?.pricingSnapshot || null,
    parcelDetail: booking.parcelDetail
        ? {
            senderName: booking.parcelDetail.senderName,
            senderPhone: booking.parcelDetail.senderPhone,
            receiverName: booking.parcelDetail.receiverName,
            receiverPhone: booking.parcelDetail.receiverPhone,
            pickupHouseNo: booking.parcelDetail.pickupHouseNo,
            dropHouseNo: booking.parcelDetail.dropHouseNo,
            useMyContact: booking.parcelDetail.useMyContact,
            parcelCategory: booking.parcelDetail.parcelCategory,
            parcelWeightText: booking.parcelDetail.parcelWeightText,
            parcelInstruction: booking.parcelDetail.parcelInstruction,
            payAt: booking.parcelDetail.payAt,
            parcelValue: toRound2(booking.parcelDetail.parcelValue),
            isFragile: booking.parcelDetail.isFragile,
            pricingSnapshot: booking.parcelDetail.pricingSnapshot || null,
            currentStage: booking.parcelDetail.currentStage,
            createdAt: booking.parcelDetail.createdAt,
            updatedAt: booking.parcelDetail.updatedAt,
        }
        : null,
    parcelLogs: booking.parcelLogs || [],
    timeline: bookingTimelineResponseFormatter(booking.parcelLogs || []),
});

export const parcelBookingListResponseFormatter = (bookings = []) =>
    bookings.map((booking) => parcelBookingResponseFormatter(booking));

export const cancelParcelBookingFormatter = ({ cancellationReason }) => ({
    status: 'CANCELED',
    canceledBy: 'PASSENGER',
    cancellationReason: cancellationReason || 'Cancelled by passenger',
    cancelledAt: new Date(),
    parcelStage: 'CANCELLED',
});

// update parcel stage to 'OUT_FOR_DELIVERY' when driver picks up the parcel

export const updateParcelBookingFormatter = (body) => {
    const {
        pickupLocation,
        dropLocation,
        parcelCategory,
        parcelWeightText,
        paymentMethod,
        promoCodeId,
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
    if (promoCodeId !== undefined) updateData.promoCodeId = promoCodeId;

    return updateData;
};

export const updateParcelDetailFormatter = (body) => {
    const {
        senderName,
        senderPhone,
        receiverName,
        receiverPhone,
        pickupHouseNo,
        dropHouseNo,
        parcelCategory,
        parcelWeightText,
        parcelInstruction,
        payAt,
        parcelValue,
        isFragile,
    } = body;

    return {
        senderName,
        senderPhone,
        receiverName,
        receiverPhone,
        pickupHouseNo,
        dropHouseNo,
        parcelCategory,
        parcelWeightText,
        parcelInstruction,
        payAt,
        parcelValue,
        isFragile,
    };
};

