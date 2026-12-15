
export const resolveBookingCurrentLeg = (booking) => {
    const stopsList = Array.isArray(booking?.stops)
        ? booking.stops.map((s) => ({
            id: s.id,
            stopId: s.id,
            stopOrder: s.stopOrder,
            order: s.stopOrder,
            address: s.address,
            latitude: Number(s.latitude),
            longitude: Number(s.longitude),
            status: s.status,
            arrivedAt: s.arrivedAt ? new Date(s.arrivedAt).toISOString() : null,
            completedAt: s.completedAt ? new Date(s.completedAt).toISOString() : null,
        }))
        : [];

    const stopsCount = stopsList.length;

    if (booking?.status === 'ACCEPTED' || booking?.status === 'ARRIVED') {
        return {
            type: 'PICKUP',
            stopOrder: null,
            address: booking.pickupAddress,
            latitude: booking.pickupLat ? Number(booking.pickupLat) : null,
            longitude: booking.pickupLong ? Number(booking.pickupLong) : null,
            status: booking.status === 'ARRIVED' ? 'ARRIVED' : 'PENDING',
            remainingStopsCount: stopsCount,
        };
    }

    if (booking?.status === 'IN_PROGRESS') {
        const activeStop = stopsList.find((s) => s.status !== 'COMPLETED');
        if (activeStop) {
            return {
                type: 'STOP',
                stopOrder: activeStop.stopOrder,
                address: activeStop.address,
                latitude: activeStop.latitude,
                longitude: activeStop.longitude,
                status: activeStop.status,
                remainingStopsCount: stopsList.filter((s) => s.status === 'PENDING').length,
            };
        }
        return {
            type: 'DROP',
            stopOrder: null,
            address: booking.dropAddress,
            latitude: booking.dropLat ? Number(booking.dropLat) : null,
            longitude: booking.dropLong ? Number(booking.dropLong) : null,
            status: 'PENDING',
            remainingStopsCount: 0,
        };
    }

    if (booking?.status === 'COMPLETED') {
        return {
            type: 'DROP',
            stopOrder: null,
            address: booking.dropAddress,
            latitude: booking.dropLat ? Number(booking.dropLat) : null,
            longitude: booking.dropLong ? Number(booking.dropLong) : null,
            status: 'COMPLETED',
            remainingStopsCount: 0,
        };
    }

    return null;
};
import {
    bookingDriverResponseFormatter,
    bookingUiRulesFormatter,
} from '../bookingUiRules.formatter.js';
import { haversineDistance } from '../../../utils/geospatial.js';
import { toRound2 } from '../../../utils/currency.js';
import { generateTrackingToken, buildTrackingUrl, resolveTrackingVehicleIcon, buildShareTrackingObject } from '../../../utils/tracking.util.js';

export const createBookingFormatter = ({
    bookingId,
    displayId,
    passengerId,
    merchantId = null,
    vehicleCategoryId,
    pickupAddress,
    pickupLat,
    pickupLng,
    dropAddress,
    dropLat,
    dropLng,
    stateId,
    paymentMethod,
    subtotal,
    finalFare,
    discount,
    promoCodeId,
    tipAmount,
    bookedFor,
    bookedForName,
    bookedForPhone,
    scheduledAt,
    pricingRuleId,
    pricingScope,
    pricingVersion,
    pricingSnapshot,
    fareBreakdownSnapshot,
    advancePaymentStatus = null,
    estimatedDistance = null,
    bookingDuration = null,
    taxPercentage = null,
    taxAmount = null,
    trackingToken = null,
}) => ({
    cashCollectionStatus: String(paymentMethod || '').toUpperCase() === 'CASH' ? 'PENDING' : null,
    cashCollectedAt: null,
    cashCollectedBy: null,
    bookingId: bookingId,
    displayId,
    trackingToken: trackingToken || generateTrackingToken(),
    passengerId,
    merchantId,
    vehicleCategoryId,
    bookingType: 'NORMAL',
    status: advancePaymentStatus === 'PENDING' ? 'PAYMENT_REQUIRED' : (scheduledAt ? 'SCHEDULED' : 'SEARCHING'),
    pickupAddress,
    pickupLat,
    pickupLong: pickupLng,
    dropAddress,
    dropLat,
    dropLong: dropLng,
    stateId,
    paymentMethod,
    fare: toRound2(finalFare),
    subtotal: toRound2(subtotal),
    finalFare: toRound2(finalFare),
    discount: toRound2(discount),
    promoCodeId: promoCodeId || null,
    paymentStatus: 'PENDING',
    estimatedDistance: (estimatedDistance !== null && estimatedDistance !== undefined) ? toRound2(estimatedDistance) : (subtotal?.distanceKm || undefined),
    bookingDuration: (bookingDuration !== null && bookingDuration !== undefined) ? toRound2(bookingDuration) : undefined,
    tipAmount: toRound2(tipAmount || 0),
    bookedFor,
    bookedForName: bookedForName || null,
    bookedForPhone: bookedForPhone || null,
    isScheduled: Boolean(scheduledAt),
    scheduledAt: scheduledAt || null,
    tripSource: 'APP',
    pricingRuleId: pricingRuleId || null,
    pricingScope: pricingScope || null,
    pricingVersion: pricingVersion ?? null,
    pricingSnapshot: pricingSnapshot || null,
    fareBreakdownSnapshot: fareBreakdownSnapshot || null,
    taxPercentage: (taxPercentage !== null && taxPercentage !== undefined) ? toRound2(taxPercentage) : undefined,
    taxAmount: (taxAmount !== null && taxAmount !== undefined) ? toRound2(taxAmount) : undefined,
});

export const bookingDetailsFormatter = (bookingId, passengerId, merchantId = null) => ({
    where: {
        bookingId: bookingId,
        passengerId,
        ...(merchantId ? { merchantId } : {}),
    },
    include: {
        driver: {
            include: {
                vehicle: true,
                user: {
                    select: {
                        phoneNo: true,
                        fullName: true,
                    },
                },
            },
        },
        vehicleCategory: true,
        promoCode: true,
        stops: {
            orderBy: { stopOrder: 'asc' },
        },
        merchant: {
            select: {
                name: true,
                platformSettings: {
                    select: {
                        trackingDomain: true,
                    },
                },
            },
        },
    },
});

export const bookingHistoryFormatter = (passengerId, merchantId = null) => ({
    where: {
        passengerId,
        ...(merchantId ? { merchantId } : {}),
    },
    include: {
        driver: {
            include: {
                vehicle: true,
                user: {
                    select: {
                        phoneNo: true,
                        fullName: true,
                    },
                },
            },
        },
        vehicleCategory: true,
        stops: {
            orderBy: { stopOrder: 'asc' },
        },
    },
    orderBy: {
        createdAt: 'desc',
    },
});

export const activeBookingFormatter = (passengerId, merchantId = null, bookingId = null) => {
    const activeStatuses = [
        'SEARCHING',
        'WAITING',
        'ACCEPTED',
        'ARRIVED',
        'IN_PROGRESS',
        'PAYMENT_REQUIRED',
    ];

    const where = {
        passengerId,
        ...(bookingId ? { bookingId } : {}),
        ...(merchantId ? { merchantId } : {}),
    };

    if (bookingId) {
        where.status = {
            in: [...activeStatuses, 'SCHEDULED', 'SCHEDULED_CONFIRMED', 'COMPLETED'],
        };
    } else {
        where.OR = [
            {
                status: {
                    in: activeStatuses,
                },
            },
            {
                status: 'COMPLETED',
                OR: [
                    { paymentStatus: { not: 'PAID' } },
                    { ratingByPassengerBoolean: false },
                ],
            },
        ];
    }

    return {
        where,
        include: {
            driver: {
                include: {
                    vehicle: true,
                    user: {
                        select: {
                            phoneNo: true,
                            fullName: true,
                        },
                    },
                },
            },
            vehicleCategory: true,
            rentalRideDetail: true,
            outstationRideDetail: true,
            airportRideDetail: true,
            parcelDetail: true,
            stops: {
                orderBy: { stopOrder: 'asc' },
            },
            merchant: {
                select: {
                    name: true,
                    platformSettings: {
                        select: {
                            trackingDomain: true,
                        },
                    },
                },
            },
        },
        orderBy: {
            createdAt: 'desc',
        },
    };
};

export const activeBookingListFormatter = (passengerId, merchantId = null) => {
    const activeStatuses = [
        'SEARCHING',
        'WAITING',
        'ACCEPTED',
        'ARRIVED',
        'IN_PROGRESS',
        'PAYMENT_REQUIRED',
    ];

    return {
        where: {
            passengerId,
            ...(merchantId ? { merchantId } : {}),
            OR: [
                {
                    status: {
                        in: activeStatuses,
                    },
                },
                {
                    status: 'COMPLETED',
                    OR: [
                        { paymentStatus: { not: 'PAID' } },
                        { ratingByPassengerBoolean: false },
                    ],
                },
            ],
        },
        include: {
            driver: {
                include: {
                    vehicle: true,
                    user: {
                        select: {
                            phoneNo: true,
                            fullName: true,
                        },
                    },
                },
            },
            vehicleCategory: true,
            rentalRideDetail: true,
            outstationRideDetail: true,
            airportRideDetail: true,
            parcelDetail: true,
            stops: {
                orderBy: { stopOrder: 'asc' },
            },
        },
        orderBy: {
            createdAt: 'desc',
        },
    };
};

export const bookingMinimalResponseFormatter = (booking) => {
    let driverDistanceKm = null;
    if (booking.driver && booking.driver.locationLat && booking.driver.locationLong && booking.pickupLat && booking.pickupLong) {
        const targetLat = booking.status === 'IN_PROGRESS' ? booking.dropLat : booking.pickupLat;
        const targetLng = booking.status === 'IN_PROGRESS' ? booking.dropLong : booking.pickupLong;
        
        if (targetLat && targetLng) {
            driverDistanceKm = haversineDistance(
                { latitude: Number(booking.driver.locationLat), longitude: Number(booking.driver.locationLong) },
                { latitude: Number(targetLat), longitude: Number(targetLng) }
            );
            driverDistanceKm = Math.round(driverDistanceKm * 100) / 100;
        }
    }
    
    return {
        bookingId: booking.bookingId,
        displayId: booking.displayId,
        status: booking.status,
        bookingType: booking.bookingType,
        isRoundTrip: Boolean(booking.isRoundTrip || String(booking.outstationRideDetail?.tripMode || '').toUpperCase() === 'ROUND_TRIP'),
        tripMode: booking.outstationRideDetail?.tripMode || null,
        pickupAddress: booking.pickupAddress,
        dropAddress: booking.dropAddress,
        hasStops: Array.isArray(booking.stops) && booking.stops.length > 0,
        stopsCount: Array.isArray(booking.stops) ? booking.stops.length : 0,
        currentLeg: resolveBookingCurrentLeg(booking),
        stops: Array.isArray(booking.stops)
            ? booking.stops.map((s) => ({
                id: s.id,
                stopId: s.id,
                stopOrder: s.stopOrder,
                order: s.stopOrder,
                address: s.address,
                latitude: Number(s.latitude),
                longitude: Number(s.longitude),
                status: s.status,
                arrivedAt: s.arrivedAt ? new Date(s.arrivedAt).toISOString() : null,
                completedAt: s.completedAt ? new Date(s.completedAt).toISOString() : null,
            }))
            : [],
        paymentMethod: booking.paymentMethod,
        paymentStatus: booking.paymentStatus,
        cashCollectionStatus: booking.cashCollectionStatus || null,
        subtotal: toRound2(booking.subtotal),
        finalFare: toRound2(booking.finalFare),
        ratingByPassengerBoolean: Boolean(booking.ratingByPassengerBoolean),
        ratingByPassenger: booking.ratingByPassenger || null,
        driverDistanceKm,
        driver: bookingDriverResponseFormatter(booking.driver, booking),
        createdAt: booking.createdAt,
    };
};

export const cancelBookingFormatter = (cancelReason) => ({
    status: 'CANCELED',
    cancellationReason: cancelReason || null,
    canceledBy: 'PASSENGER',
    cancelledAt: new Date(),
    trackingTokenExpiresAt: new Date(),
});

export const bookingResponseFormatter = (booking) => {
    const actualDistanceNum = Number(booking.actualDistance || 0);
    const estimatedDistanceNum = Number(
        booking.estimatedDistance ||
        booking.fareBreakdownSnapshot?.estimatedDistanceKm ||
        booking.fareBreakdownSnapshot?.distanceKm ||
        booking.outstationRideDetail?.estimatedDistanceKm ||
        0
    );

    let resolvedDistance = actualDistanceNum > 0
        ? toRound2(actualDistanceNum)
        : (estimatedDistanceNum > 0
            ? toRound2(estimatedDistanceNum)
            : null);

    if ((!resolvedDistance || resolvedDistance === 0) && booking.pickupLat && booking.pickupLong && booking.dropLat && booking.dropLong) {
        const hDist = haversineDistance(
            { latitude: Number(booking.pickupLat), longitude: Number(booking.pickupLong) },
            { latitude: Number(booking.dropLat), longitude: Number(booking.dropLong) }
        );
        if (hDist > 0) {
            resolvedDistance = Math.round(hDist * 100) / 100;
        }
    }

    let resolvedDuration = booking.fareBreakdownSnapshot?.durationMin
        || booking.fareBreakdownSnapshot?.estimatedDurationMin
        || booking.fareBreakdownSnapshot?.estimatedDuration
        || (booking.bookingDuration ? Number(booking.bookingDuration) : 0);

    if ((!resolvedDuration || resolvedDuration === 0) && resolvedDistance) {
        resolvedDuration = Math.max(5, Math.round(resolvedDistance * 2));
    }

    const isCompleted = String(booking.status || '').toUpperCase() === 'COMPLETED';
    const rawEstDur = booking.fareBreakdownSnapshot?.estimatedDuration
        ?? booking.fareBreakdownSnapshot?.estimatedDurationMin
        ?? booking.fareBreakdownSnapshot?.durationMin
        ?? (!isCompleted ? booking.bookingDuration : null);
    const resolvedEstimatedDuration = rawEstDur && Number(rawEstDur) > 0
        ? Math.round(Number(rawEstDur))
        : (resolvedDuration ? Math.round(Number(resolvedDuration)) : null);
    const resolvedActualDuration = isCompleted
        ? (() => {
            const val = booking.fareBreakdownSnapshot?.actualDuration
                ?? booking.fareBreakdownSnapshot?.actualDurationMin
                ?? booking.fareBreakdownSnapshot?.actualDurationMinutes
                ?? booking.bookingDuration;
            return val && Number(val) > 0 ? Math.round(Number(val)) : null;
        })()
        : null;

    const finalFare = toRound2(booking.finalFare ?? booking.fare ?? 0);
    const advanceAmount = toRound2(Number(booking.advanceAmount || 0));
    const advancePaymentStatus = booking.advancePaymentStatus || null;
    const isAdvancePaid = String(advancePaymentStatus || '').toUpperCase() === 'PAID';
    const advancePaid = isAdvancePaid ? advanceAmount : 0;
    const remainingFare = toRound2(Math.max(0, finalFare - advancePaid));
    const isCash = String(booking.paymentMethod || '').toUpperCase() === 'CASH';
    const isFullyPaid = booking.paymentStatus === 'PAID' || (remainingFare === 0 && finalFare > 0);
    const amountToCollect = (isFullyPaid || !isCash) ? 0 : remainingFare;

    return {
        ...bookingUiRulesFormatter(booking),
        bookingId: booking.bookingId,
        displayId: booking.displayId,
        status: booking.status,
        isCancelable: Boolean(bookingUiRulesFormatter(booking).isCancelable),
        bookingType: booking.bookingType,
        isRoundTrip: Boolean(booking.isRoundTrip || String(booking.outstationRideDetail?.tripMode || '').toUpperCase() === 'ROUND_TRIP'),
        tripMode: booking.outstationRideDetail?.tripMode || null,
        distance: resolvedDistance !== null ? toRound2(resolvedDistance) : null,
        estimatedDistance: estimatedDistanceNum > 0 ? toRound2(estimatedDistanceNum) : (resolvedDistance !== null ? toRound2(resolvedDistance) : null),
        estimatedDistanceKm: estimatedDistanceNum > 0 ? toRound2(estimatedDistanceNum) : (resolvedDistance !== null ? toRound2(resolvedDistance) : null),
        estimateDuration: resolvedDuration,
        estimatedDuration: resolvedEstimatedDuration,
        estimatedDurationMin: resolvedEstimatedDuration,
        actualDistance: actualDistanceNum > 0 ? toRound2(actualDistanceNum) : null,
        actualDistanceKm: actualDistanceNum > 0 ? toRound2(actualDistanceNum) : null,
        actualDuration: resolvedActualDuration,
        actualDurationMin: resolvedActualDuration,
        rideOtp: booking.startOtp || booking.passenger?.rideOtp || booking.rideOtp || null,
        pickupAddress: booking.pickupAddress,
        pickupLat: booking.pickupLat ? Number(booking.pickupLat) : null,
        pickupLng: booking.pickupLong ? Number(booking.pickupLong) : null,
        dropAddress: booking.dropAddress,
        dropLat: booking.dropLat ? Number(booking.dropLat) : null,
        dropLng: booking.dropLong ? Number(booking.dropLong) : null,
        hasStops: Array.isArray(booking.stops) && booking.stops.length > 0,
        stopsCount: Array.isArray(booking.stops) ? booking.stops.length : 0,
        currentLeg: resolveBookingCurrentLeg(booking),
        stops: Array.isArray(booking.stops)
            ? booking.stops.map((s) => ({
                id: s.id,
                stopId: s.id,
                stopOrder: s.stopOrder,
                order: s.stopOrder,
                address: s.address,
                latitude: Number(s.latitude),
                longitude: Number(s.longitude),
                status: s.status,
                arrivedAt: s.arrivedAt ? new Date(s.arrivedAt).toISOString() : null,
                completedAt: s.completedAt ? new Date(s.completedAt).toISOString() : null,
            }))
            : [],
        paymentMethod: booking.paymentMethod,
        paymentStatus: booking.paymentStatus,
        cashCollectionStatus: booking.cashCollectionStatus || null,
        cashCollectedAt: booking.cashCollectedAt || null,
        cashCollectedBy: booking.cashCollectedBy || null,
        ratingByPassengerBoolean: Boolean(booking.ratingByPassengerBoolean),
        ratingByPassenger: booking.ratingByPassenger || null,
        subtotal: toRound2(booking.subtotal),
        finalFare: toRound2(booking.finalFare),
        discount: toRound2(booking.discount),
        appliedRewardCoins: Number(booking.appliedRewardCoins || 0),
        rewardDiscount: toRound2(booking.rewardDiscountAmount),
        rewardDiscountAmount: toRound2(booking.rewardDiscountAmount),
        tipAmount: toRound2(booking.tipAmount),
        advanceAmount,
        advancePaymentStatus,
        advancePaid,
        payableAmount: remainingFare,
        remainingAmount: remainingFare,
        remainingPayable: remainingFare,
        amountToPay: remainingFare,
        amountToCollect,
        advancePayment: {
            required: Boolean(advanceAmount > 0),
            advanceAmount,
            advancePaymentStatus,
            isAdvancePaid,
            remainingAmount: remainingFare,
        },
        paymentInfo: {
            paymentMethod: booking.paymentMethod || 'CASH',
            paymentStatus: isFullyPaid ? 'PAID' : (booking.paymentStatus || 'PENDING'),
            cashCollectionStatus: isFullyPaid || booking.cashCollectionStatus === 'SETTLED' ? 'SETTLED' : (booking.cashCollectionStatus || 'UNSETTLED'),
            totalFare: finalFare,
            advancePaid,
            payableAmount: remainingFare,
            remainingAmount: remainingFare,
            amountToCollect,
            isPaid: isFullyPaid,
            paidInstruction: isFullyPaid
                ? 'Paid on this order (Coins / Prepaid). Do not collect cash from passenger.'
                : (!isCash
                    ? `Passenger will pay remaining ₹${remainingFare} online. Do not collect cash.`
                    : (advancePaid > 0
                        ? `Collect remaining ₹${remainingFare} in cash from passenger (₹${advancePaid} advance already paid).`
                        : `Collect ₹${remainingFare} in cash from passenger.`)),
        },
        scheduledAt: booking.scheduledAt,
        bookedFor: booking.bookedFor,
        bookedForName: booking.bookedForName,
        bookedForPhone: booking.bookedForPhone,
        pricingRuleId: booking.pricingRuleId || null,
        pricingScope: booking.pricingScope || null,
        pricingVersion: booking.pricingVersion ?? null,
        pricingSnapshot: booking.pricingSnapshot || null,
        revenueSnapshot: booking.pricingSnapshot?.revenue || null,
        fareBreakdownSnapshot: booking.fareBreakdownSnapshot || (resolvedDistance ? {
            baseFare: toRound2(booking.fare || booking.subtotal || 0),
            distanceCharge: 0,
            subtotal: toRound2(booking.subtotal || booking.finalFare || 0),
            discount: toRound2(booking.discount || 0),
            finalFare: toRound2(booking.finalFare || 0),
            distanceKm: resolvedDistance,
            durationMin: resolvedDuration,
        } : null),
        createdAt: booking.createdAt,
        updatedAt: booking.updatedAt,
        appliedPromo: booking.promoCode
            ? {
                id: booking.promoCode.id,
                code: booking.promoCode.code,
                title: booking.promoCode.title,
                discountType: booking.promoCode.discountType,
                discountValue: booking.promoCode.discountValue ? Number(booking.promoCode.discountValue) : 0,
                maxDiscountAmount: booking.promoCode.maxDiscountAmount ? Number(booking.promoCode.maxDiscountAmount) : null,
            }
            : null,
        driver: bookingDriverResponseFormatter(booking.driver, booking),
        vehicleCategory: booking.vehicleCategory
            ? {
                id: booking.vehicleCategory.id,
                name: booking.vehicleCategory.name,
                icon: booking.vehicleCategory.icon,
                capacity: booking.vehicleCategory.capacity,
                superType: booking.vehicleCategory.superType,
                trackingIcon: booking.vehicleCategory.trackingIcon || (booking.vehicleIcons ? resolveTrackingVehicleIcon(booking.vehicleCategory.superType, booking.vehicleIcons) : null),
            }
            : null,
        trackingToken: booking.trackingToken || null,
        trackingUrl: booking.trackingToken
            ? buildTrackingUrl(booking.trackingToken, booking.merchant?.platformSettings?.trackingDomain)
            : null,
        shareTracking: buildShareTrackingObject(booking),
    };
};

export const bookingListResponseFormatter = (bookings = []) =>
    bookings.map((booking) => bookingResponseFormatter(booking));

