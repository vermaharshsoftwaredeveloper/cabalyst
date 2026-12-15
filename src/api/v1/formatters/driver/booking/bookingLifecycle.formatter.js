import { toRound2 } from '../../../utils/currency.js';
import {
    formatDriverParcelPayment,
    formatDriverParcelDetail,
    formatDriverPassengerSection,
    formatDriverRentalDetail,
    formatDriverAirportDetail,
    formatDriverEarningVisibility,
} from './driverBooking.formatter.js';
import { resolveBookingCurrentLeg } from '../../user/ride/rideBooking.formatter.js';

export const driverBookingLifecycleIncludeFormatter = () => ({
    driver: {
        select: {
            driverId: true,
            isMerchantOwned: true,
        },
    },
    passenger: {
        include: {
            user: true,
        },
    },
    vehicleCategory: true,
    promoCode: true,
    vehicle: true,
    outstationRideDetail: true,
    parcelDetail: true,
    rentalRideDetail: true,
    airportRideDetail: {
        include: {
            airport: true,
            airportTerminal: true,
        },
    },
    stops: {
        orderBy: { stopOrder: 'asc' },
    },
});

const getAllowedActions = (booking) => {
    if (booking?.outstationRideDetail?.isPaused) {
        return ["RIDE_PAUSED"];
    }
    const currentStage = booking?.outstationRideDetail?.currentStage || booking?.status;
    const isParcel = booking?.bookingType === "PARCEL";
    const isCash = String(booking?.paymentMethod || "").toUpperCase() === "CASH";
    const finalFare = toRound2(booking?.finalFare ?? booking?.fare ?? 0);
    const advancePaid = (String(booking?.advancePaymentStatus || '').toUpperCase() === 'PAID')
        ? toRound2(Number(booking?.advanceAmount || 0))
        : 0;
    const remainingFare = toRound2(Math.max(0, finalFare - advancePaid));
    const isCashUnsettled = isCash && booking?.cashCollectionStatus !== "SETTLED" && (booking?.paymentStatus !== "PAID" || remainingFare > 0) && remainingFare > 0;
    const isParcelPickupCash = isParcel && String(booking?.parcelDetail?.payAt || "").toUpperCase() === "PICKUP";

    switch (booking?.status) {
        case "ACCEPTED":
        case "SCHEDULED_CONFIRMED":
            return ["ARRIVED", "CANCEL"];
        case "ARRIVED":
            return isCashUnsettled && isParcelPickupCash
                ? ["VERIFY_OTP", "COLLECT_CASH", "SWITCH_PAY_AT_DROP", "CANCEL", "NO_SHOW"]
                : ["VERIFY_OTP", "CANCEL", "NO_SHOW"];
        case "IN_PROGRESS":
            if (booking?.bookingType === "OUTSTATION" && booking?.isRoundTrip && currentStage !== "RETURN_IN_PROGRESS") {
                return ["START_RETURN"];
            }
            if (Array.isArray(booking?.stops) && booking.stops.length > 0) {
                const activeStop = booking.stops.find((s) => s.status !== "COMPLETED");
                if (activeStop) {
                    return ["ARRIVE_STOP"];
                }
            }
            return isCashUnsettled && isParcelPickupCash
                ? ["COLLECT_CASH", "SWITCH_PAY_AT_DROP", "COMPLETE"]
                : ["COMPLETE"];
        case "RETURN_IN_PROGRESS":
            return ["COMPLETE"];
        case "COMPLETED":
            if (isCashUnsettled) {
                return ["COLLECT_CASH"];
            }
            if (!booking?.ratingByDriverBoolean) {
                return ["RATE_PASSENGER"];
            }
            return [];
        default:
            return [];
    }
};

export const getDriverBookingLifecycleByIdFormatter = (bookingId, driverId) => ({
    where: {
        bookingId: bookingId,
        driverId,
    },
    include: driverBookingLifecycleIncludeFormatter(),
});

export const driverBookingLifecycleResponseFormatter = (booking) => {
    if (!booking) return null;

    const earningVisibility = formatDriverEarningVisibility(booking);
    const finalFare = earningVisibility.passengerPayableAmount;
    const advanceAmount = toRound2(Number(booking.advanceAmount || 0));
    const advancePaymentStatus = booking.advancePaymentStatus || null;
    const isAdvancePaid = String(advancePaymentStatus || '').toUpperCase() === 'PAID';
    const advancePaid = isAdvancePaid ? advanceAmount : 0;
    const remainingFare = toRound2(Math.max(0, finalFare - advancePaid));
    const isCash = String(booking.paymentMethod || '').toUpperCase() === 'CASH';
    const isFullyPaid = booking.paymentStatus === 'PAID' || (remainingFare === 0 && finalFare > 0);
    const amountToCollect = (isFullyPaid || !isCash) ? 0 : remainingFare;

    return {
        bookingId: booking.bookingId,
        displayId: booking.displayId,
        passengerId: booking.passengerId,
        driverId: booking.driverId,
        vehicleId: booking.vehicleId,
        vehicleCategoryId: booking.vehicleCategoryId,

        status: booking.status,
        statusLabel: String(booking.status || "").replaceAll("_", " "),
        bookingType: booking.bookingType,
        serviceBadge: booking.bookingType?.toLowerCase?.() || null,
        isRoundTrip: Boolean(booking.isRoundTrip),
        currentStage: booking.outstationRideDetail?.currentStage || booking.status,
        currentStageLabel: String(booking.outstationRideDetail?.currentStage || booking.status || "").replaceAll("_", " "),
        isPaused: Boolean(booking.outstationRideDetail?.isPaused),
        pausedFromStage: booking.outstationRideDetail?.pausedFromStage || null,
        pausedFromStageLabel: String(booking.outstationRideDetail?.pausedFromStage || "").replaceAll("_", " "),
        bookedFor: booking.bookedFor,
        bookedForName: booking.bookedForName,
        bookedForPhone: booking.bookedForPhone,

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

        pickupLat: booking.pickupLat ? Number(booking.pickupLat) : null,
        pickupLong: booking.pickupLong ? Number(booking.pickupLong) : null,
        dropLat: booking.dropLat ? Number(booking.dropLat) : null,
        dropLong: booking.dropLong ? Number(booking.dropLong) : null,

        pickupAddress: booking.pickupAddress,
        dropAddress: booking.dropAddress,

        estimatedDistance: booking.estimatedDistance ? Number(booking.estimatedDistance) : 0,
        estimatedDistanceKm: booking.estimatedDistance ? Number(booking.estimatedDistance) : 0,
        estimatedDuration: (() => {
            const isComp = String(booking.status || "").toUpperCase() === "COMPLETED";
            const est = booking.fareBreakdownSnapshot?.estimatedDuration
                ?? booking.fareBreakdownSnapshot?.estimatedDurationMin
                ?? booking.fareBreakdownSnapshot?.durationMin
                ?? (!isComp ? booking.bookingDuration : null);
            return est && Number(est) > 0 ? Math.round(Number(est)) : null;
        })(),
        actualDistance: booking.actualDistance ? Number(booking.actualDistance) : 0,
        actualDistanceKm: booking.actualDistance ? Number(booking.actualDistance) : 0,
        actualDuration: String(booking.status || "").toUpperCase() === "COMPLETED"
            ? (() => {
                const act = booking.fareBreakdownSnapshot?.actualDuration
                    ?? booking.fareBreakdownSnapshot?.actualDurationMin
                    ?? booking.fareBreakdownSnapshot?.actualDurationMinutes
                    ?? booking.bookingDuration;
                return act && Number(act) > 0 ? Math.round(Number(act)) : null;
            })()
            : null,

        fare: toRound2(booking.fare),
        subtotal: toRound2(booking.subtotal),
        discount: toRound2(booking.discount),
        appliedRewardCoins: Number(booking.appliedRewardCoins || 0),
        rewardDiscount: toRound2(booking.rewardDiscountAmount),
        rewardDiscountAmount: toRound2(booking.rewardDiscountAmount),
        finalFare: toRound2(booking.finalFare),
        totalRideAmount: earningVisibility.totalRideAmount,
        tripTotalAmount: earningVisibility.tripTotalAmount,
        previousCancellationFee: earningVisibility.previousCancellationFee,
        passengerPayableAmount: earningVisibility.passengerPayableAmount,
        walletCreditAmount: earningVisibility.walletCreditAmount,
        earningMessage: earningVisibility.earningMessage,
        fareBreakdownSnapshot: booking.fareBreakdownSnapshot || null,
        advanceAmount,
        advancePaymentStatus,
        advancePaid,
        remainingFare,
        payableAmount: remainingFare,
        remainingAmount: remainingFare,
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
            amountToCollect,
            totalFare: finalFare,
            totalRideAmount: earningVisibility.totalRideAmount,
            tripTotalAmount: earningVisibility.tripTotalAmount,
            previousCancellationFee: earningVisibility.previousCancellationFee,
            passengerPayableAmount: earningVisibility.passengerPayableAmount,
            discountAmount: earningVisibility.discountAmount,
            walletCreditAmount: earningVisibility.walletCreditAmount,
            advancePaid,
            payableAmount: remainingFare,
            remainingAmount: remainingFare,
            isPaid: isFullyPaid,
            earningMessage: earningVisibility.earningMessage,
            paidInstruction: isFullyPaid
                ? 'Paid on this order (Coins / Prepaid). Do not collect cash from passenger.'
                : (!isCash
                    ? `Passenger will pay remaining ₹${remainingFare} online. Do not collect cash.`
                    : (advancePaid > 0
                        ? `Collect remaining ₹${remainingFare} in cash from passenger (₹${advancePaid} advance already paid).`
                        : `Collect ₹${remainingFare} in cash from passenger.`)),
        },
        tipAmount: toRound2(booking.tipAmount),
        taxAmount: toRound2(booking.taxAmount),
        taxPercentage: booking.taxPercentage ? Number(booking.taxPercentage) : 0,

        acceptedAt: booking.acceptedAt,
        arrivedAt: null,
        startedAt: booking.startedAt,
        completedAt: booking.completedAt,
        cancelledAt: booking.cancelledAt,
        cancellationReason: booking.cancellationReason || null,
        createdAt: booking.createdAt,
        updatedAt: booking.updatedAt,
        routeText: [booking.pickupAddress, booking.dropAddress].filter(Boolean).join(" -> ") || null,
        isCancelable: getAllowedActions(booking).includes("CANCEL"),
        allowedActions: getAllowedActions(booking),
        allowedActionLabels: getAllowedActions(booking).map((action) => action.replaceAll("_", " ").toLowerCase()),
        tripMode: booking.outstationRideDetail?.tripMode || null,

        ratingByPassenger: booking.ratingByPassenger ?? null,
        ratingByPassengerBoolean: Boolean(booking.ratingByPassengerBoolean),
        feedbackByPassenger: booking.feedbackByPassenger || null,
        ratingByDriver: booking.ratingByDriver ?? null,
        ratingByDriverBoolean: Boolean(booking.ratingByDriverBoolean),
        feedbackByDriver: booking.feedbackByDriver || null,

        parcelPayment: formatDriverParcelPayment(booking),
        parcelDetail: formatDriverParcelDetail(booking),
        rentalDetail: formatDriverRentalDetail(booking),
        airportDetail: formatDriverAirportDetail(booking),

        passenger: formatDriverPassengerSection(booking),

        vehicleCategory: booking.vehicleCategory
            ? {
                id: booking.vehicleCategory.id,
                name: booking.vehicleCategory.name,
                image: booking.vehicleCategory.image,
                baseFare: booking.vehicleCategory.baseFare
                    ? Number(booking.vehicleCategory.baseFare)
                    : 0,
            }
            : null,

        vehicle: booking.vehicle
            ? {
                vehicleId: booking.vehicle.vehicleId,
                vehiclePlateNo: booking.vehicle.vehiclePlateNo || null,
                vehicleNumber: booking.vehicle.vehiclePlateNo || booking.vehicle.vehicleNumber || null,
                vehicleModel: booking.vehicle.vehicleModel || null,
                modelName: booking.vehicle.vehicleModel || booking.vehicle.modelName || null,
                brandName: booking.vehicle.brandName || null,
                color: booking.vehicle.color || null,
                fuelType: booking.vehicle.fuelType || null,
                rcNo: booking.vehicle.rcNo || null,
            }
            : null,
    };
};

