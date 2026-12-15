import { toRound2 } from '../../../utils/currency.js';
import { scheduledDriverActionWindowMinutes } from '../../../helper/common/dispatch/driverRequestPayload.helper.js';
import { resolveBookingCurrentLeg } from '../../user/ride/rideBooking.formatter.js';

export const driverBookingIncludeFormatter = () => ({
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

const formatCurrencyNumber = (value) => {
    const rounded = toRound2(value || 0);
    return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2);
};

/**
 * Builds transparent gross fare, passenger payable, merchant wallet subsidy,
 * and human-readable earning visibility messaging for driver-facing responses.
 */
export const formatDriverEarningVisibility = (booking) => {
    const passengerPayableAmount = toRound2(booking?.finalFare ?? booking?.fare ?? 0);
    const promoDiscountAmount = toRound2(Math.max(0, Number(booking?.discount ?? 0)));
    const rewardDiscountAmount = toRound2(Math.max(0, Number(booking?.rewardDiscountAmount ?? 0)));
    const discountAmount = toRound2(promoDiscountAmount + rewardDiscountAmount);
    const totalRideAmount = toRound2(passengerPayableAmount + discountAmount);
    const previousCancellationFee = toRound2(Math.max(0, Number(
        booking?.fareBreakdownSnapshot?.previousCancellationFee ??
        booking?.previousCancellationFee ??
        0
    )));
    const tripTotalAmount = toRound2(Math.max(0, totalRideAmount - previousCancellationFee));

    const advanceAmount = toRound2(Math.max(0, Number(booking?.advanceAmount || 0)));
    const isAdvancePaid = String(booking?.advancePaymentStatus || '').toUpperCase() === 'PAID';
    const advancePaid = isAdvancePaid ? advanceAmount : 0;
    const remainingFare = toRound2(Math.max(0, passengerPayableAmount - advancePaid));

    const isCash = String(booking?.paymentMethod || '').toUpperCase() === 'CASH';
    const isFullyPaid = booking?.paymentStatus === 'PAID' || (remainingFare === 0 && passengerPayableAmount > 0);
    const isCompleted = String(booking?.status || '').toUpperCase() === 'COMPLETED';
    const isMerchantOwned = Boolean(booking?.driver?.isMerchantOwned);
    const walletCreditAmount = !isMerchantOwned && promoDiscountAmount > 0 ? promoDiscountAmount : 0;

    const p = formatCurrencyNumber(passengerPayableAmount);
    const w = formatCurrencyNumber(walletCreditAmount);
    const d = formatCurrencyNumber(discountAmount);
    const t = formatCurrencyNumber(totalRideAmount);
    const c = formatCurrencyNumber(previousCancellationFee);
    const modeLabel = isCash && !isFullyPaid ? ' in cash' : ' online';
    const cancellationNote = previousCancellationFee > 0 ? ` Includes ₹${c} pending cancellation fee.` : '';

    let earningMessage;
    if (walletCreditAmount > 0) {
        if (isCompleted) {
            earningMessage = `₹${p} will be paid by passenger${isCash ? ' in cash' : ' online'} and ₹${w} credited to your wallet by merchant (Total ride: ₹${t}).${cancellationNote}`;
        } else if (isFullyPaid) {
            earningMessage = `₹${p} paid by passenger online and ₹${w} will be credited to your wallet by merchant (Total ride: ₹${t}).${cancellationNote}`;
        } else {
            earningMessage = `₹${p} to be paid by passenger${modeLabel} and ₹${w} will be credited to your wallet by merchant (Total ride: ₹${t}).${cancellationNote}`;
        }
    } else if (discountAmount > 0) {
        const prefix = isCompleted || isFullyPaid ? `₹${p} paid by passenger` : `₹${p} to be paid by passenger`;
        const suffix = isMerchantOwned
            ? `(Discount: ₹${d}, Total ride: ₹${t}; company fleet ride)`
            : `(Reward discount: ₹${d}, Total ride: ₹${t})`;
        earningMessage = `${prefix}${isCompleted ? (isCash ? ' in cash' : ' online') : modeLabel} ${suffix}.${cancellationNote}`;
    } else {
        const prefix = isCompleted || isFullyPaid ? `₹${p} paid by passenger` : `₹${p} to be paid by passenger`;
        earningMessage = `${prefix}${isCompleted ? (isCash ? ' in cash' : ' online') : modeLabel} (Total ride: ₹${t}).${cancellationNote}`;
    }

    return {
        totalRideAmount,
        tripTotalAmount,
        previousCancellationFee,
        passengerPayableAmount,
        promoDiscountAmount,
        rewardDiscountAmount,
        discountAmount,
        walletCreditAmount,
        earningMessage,
    };
};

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

export const getDriverActiveBookingFormatter = (driverId, now = new Date()) => {
    const actionWindowCutoff = new Date(now.getTime() + scheduledDriverActionWindowMinutes * 60 * 1000);

    return {
        where: {
            driverId,
            OR: [
                {
                    status: {
                        in: ["ARRIVED", "IN_PROGRESS"],
                    },
                },
                {
                    status: "ACCEPTED",
                    isScheduled: false,
                },
                {
                    status: {
                        in: ["ACCEPTED", "SCHEDULED_CONFIRMED"],
                    },
                    isScheduled: true,
                    scheduledAt: {
                        lte: actionWindowCutoff,
                    },
                },
                {
                    status: "COMPLETED",
                    paymentStatus: {
                        not: "REFUNDED",
                    },
                    OR: [
                        {
                            paymentStatus: {
                                not: "PAID",
                            },
                        },
                        {
                            ratingByDriverBoolean: false,
                        },
                    ],
                },
            ],
        },
        include: driverBookingIncludeFormatter(),
        orderBy: {
            acceptedAt: "asc",
        },
    };
};

const ACTIVE_BOOKING_PRIORITY = {
    IN_PROGRESS: 1,
    RETURN_IN_PROGRESS: 1,
    ARRIVED: 2,
    COMPLETED: 3,
    ACCEPTED: 4,
    SCHEDULED_CONFIRMED: 5,
};

export const prioritizeDriverActiveBookings = (bookings = []) => {
    if (!Array.isArray(bookings) || bookings.length === 0) {
        return { activeBooking: null, queuedBooking: null };
    }

    const sorted = [...bookings].sort((a, b) => {
        const rankA = ACTIVE_BOOKING_PRIORITY[a.status] || 99;
        const rankB = ACTIVE_BOOKING_PRIORITY[b.status] || 99;
        if (rankA !== rankB) return rankA - rankB;
        if (a.status === "COMPLETED" && b.status === "COMPLETED") {
            const compA = new Date(a.completedAt || a.updatedAt || a.createdAt || 0).getTime();
            const compB = new Date(b.completedAt || b.updatedAt || b.createdAt || 0).getTime();
            return compB - compA;
        }
        const timeA = new Date(a.acceptedAt || a.createdAt || 0).getTime();
        const timeB = new Date(b.acceptedAt || b.createdAt || 0).getTime();
        return timeA - timeB;
    });

    const activeBooking = sorted[0] || null;
    const queuedBooking = sorted.slice(1).find((b) => ["ACCEPTED", "SCHEDULED_CONFIRMED"].includes(b.status)) || null;
    return { activeBooking, queuedBooking };
};

export const getDriverBookingByIdFormatter = (bookingId, driverId) => ({
    where: {
        bookingId: bookingId,
        driverId,
    },
    include: driverBookingIncludeFormatter(),
});

export const formatDriverParcelPayment = (booking) => {
    if (booking?.bookingType !== "PARCEL" || !booking?.parcelDetail) {
        return null;
    }

    const payAt = String(booking.parcelDetail.payAt || "PICKUP").toUpperCase();
    const isCash = String(booking.paymentMethod || "").toUpperCase() === "CASH";
    const finalFare = toRound2(booking.finalFare ?? booking.fare);
    const isSettled = booking.cashCollectionStatus === "SETTLED" || booking.paymentStatus === "PAID" || finalFare === 0;
    const senderName = booking.parcelDetail.senderName || "Sender";
    const receiverName = booking.parcelDetail.receiverName || "Receiver";

    if (!isCash || finalFare === 0) {
        return {
            payAt,
            paymentLocation: "PREPAID",
            collectFrom: "NONE",
            collectorContactName: null,
            collectorContactPhone: null,
            amountToCollect: 0,
            paymentRequiredNow: false,
            instruction: finalFare === 0
                ? "Paid on this order (Coins / Prepaid). Do not collect cash from anyone."
                : "Paid online. Do not collect cash from anyone.",
        };
    }

    if (isSettled) {
        return {
            payAt,
            paymentLocation: payAt,
            collectFrom: payAt === "PICKUP" ? "SENDER" : "RECEIVER",
            collectorContactName: payAt === "PICKUP" ? senderName : receiverName,
            collectorContactPhone: payAt === "PICKUP" ? booking.parcelDetail.senderPhone : booking.parcelDetail.receiverPhone,
            amountToCollect: 0,
            paymentRequiredNow: false,
            instruction: `Cash payment of ₹${finalFare} has been collected and settled.`,
        };
    }

    if (payAt === "PICKUP") {
        const isAtPickup = booking.status === "ARRIVED" || booking.status === "IN_PROGRESS";
        return {
            payAt: "PICKUP",
            paymentLocation: "PICKUP",
            collectFrom: "SENDER",
            collectorContactName: senderName,
            collectorContactPhone: booking.parcelDetail.senderPhone || null,
            amountToCollect: finalFare,
            paymentRequiredNow: isAtPickup,
            instruction: isAtPickup
                ? `Collect ₹${finalFare} in CASH from Sender (${senderName}) at Pickup.`
                : `Cash to be collected from Sender at Pickup (₹${finalFare}).`,
        };
    }

    // DROP / COD
    const isAtDrop = booking.status === "COMPLETED";
    return {
        payAt: "DROP",
        paymentLocation: "DROP",
        collectFrom: "RECEIVER",
        collectorContactName: receiverName,
        collectorContactPhone: booking.parcelDetail.receiverPhone || null,
        amountToCollect: finalFare,
        paymentRequiredNow: isAtDrop,
        instruction: isAtDrop
            ? `Collect ₹${finalFare} in CASH from Receiver (${receiverName}) at Drop.`
            : `CASH ON DELIVERY (COD). Do NOT collect at pickup. Collect ₹${finalFare} from Receiver at Drop.`,
    };
};

export const formatDriverParcelDetail = (booking) => {
    if (!booking?.parcelDetail) {
        return null;
    }

    return {
        payAt: booking.parcelDetail.payAt || "PICKUP",
        parcelCategory: booking.parcelDetail.parcelCategory,
        parcelWeightText: booking.parcelDetail.parcelWeightText,
        actualWeight: booking.parcelDetail.actualWeight ? Number(booking.parcelDetail.actualWeight) : null,
        parcelInstruction: booking.parcelDetail.parcelInstruction || null,
        parcelValue: toRound2(booking.parcelDetail.parcelValue),
        isFragile: Boolean(booking.parcelDetail.isFragile),
        currentStage: booking.parcelDetail.currentStage || null,
        sender: {
            name: booking.parcelDetail.senderName || null,
            phone: booking.parcelDetail.senderPhone || null,
            houseNo: booking.parcelDetail.pickupHouseNo || null,
            address: booking.pickupAddress,
        },
        receiver: {
            name: booking.parcelDetail.receiverName || null,
            phone: booking.parcelDetail.receiverPhone || null,
            houseNo: booking.parcelDetail.dropHouseNo || null,
            address: booking.dropAddress,
        },
    };
};

export const formatDriverRentalDetail = (booking) => {
    if (!booking?.rentalRideDetail) return null;
    const r = booking.rentalRideDetail;
    const pricingSnapshot = typeof booking.pricingSnapshot === "object" && booking.pricingSnapshot !== null
        ? booking.pricingSnapshot
        : {};
    const pricingConfig = pricingSnapshot.pricingConfig || pricingSnapshot || {};

    return {
        packageName: r.packageName || `${r.packageHours} hr / ${r.packageKms} km package`,
        packageHours: Number(r.packageHours || 0),
        packageKms: Number(r.packageKms || 0),
        packageFare: toRound2(r.packageFare),
        packageDescription: r.packageDescription || `${r.packageHours} hr / ${r.packageKms} km package`,
        extraKmCharge: toRound2(r.extraKmCharge || 0),
        extraMinuteCharge: toRound2(r.extraMinuteCharge || 0),
        extraKmChargeRate: Number(pricingConfig.rateAfterFixedKm || 0),
        extraHourChargeRate: Number(pricingConfig.rateAfterFixedTime || 0),
        scheduledDate: r.scheduledDate || booking.scheduledAt || null,
        currentStage: r.currentStage || booking.status,
    };
};

export const formatDriverAirportDetail = (booking) => {
    if (!booking?.airportRideDetail) return null;
    const a = booking.airportRideDetail;

    return {
        tripType: a.tripType || null,
        airportId: a.airportId || null,
        airportName: a.airportName || a.airport?.name || null,
        airportCode: a.airport?.code || null,
        terminalId: a.terminalId || null,
        terminal: a.terminal || a.airportTerminal?.name || null,
        terminalCode: a.airportTerminal?.code || null,
        flightNumber: a.flightNumber || null,
        scheduledDate: a.scheduledDate || booking.scheduledAt || null,
        isScheduledRide: Boolean(a.isScheduledRide),
        tipAmount: toRound2(a.tipAmount || 0),
        currentStage: a.currentStage || booking.status,
        airport: a.airport
            ? {
                id: a.airport.id,
                name: a.airport.name,
                code: a.airport.code,
                city: a.airport.city || null,
                address: a.airport.address || null,
            }
            : null,
        airportTerminal: a.airportTerminal
            ? {
                id: a.airportTerminal.id,
                name: a.airportTerminal.name,
                code: a.airportTerminal.code || null,
                description: a.airportTerminal.description || null,
            }
            : null,
    };
};

export const formatDriverPassengerSection = (booking) => {
    if (!booking) return null;

    const isBookedForOther = String(booking.bookedFor || '').toUpperCase() === 'OTHER' || Boolean(booking.bookedForName || booking.bookedForPhone);
    const primaryPassengerName = [booking.passenger?.firstName, booking.passenger?.lastName]
        .filter(Boolean)
        .join(' ')
        .trim();
    const otherPassengerName = booking.bookedForName ? String(booking.bookedForName).trim() : null;
    const resolvedPassengerName = isBookedForOther && otherPassengerName
        ? otherPassengerName
        : (primaryPassengerName || otherPassengerName || 'Passenger');

    const otherPhone = booking.bookedForPhone ? String(booking.bookedForPhone).trim() : null;
    const resolvedContactPhone = isBookedForOther && otherPhone
        ? otherPhone
        : (booking.passenger?.user?.phoneNo || booking.passenger?.phoneNo || otherPhone || null);

    const otherNameParts = otherPassengerName ? otherPassengerName.split(' ') : [];
    const resolvedFirstName = isBookedForOther && otherPassengerName
        ? otherNameParts[0]
        : (booking.passenger?.firstName || otherNameParts[0] || null);
    const resolvedLastName = isBookedForOther && otherPassengerName
        ? (otherNameParts.slice(1).join(' ') || null)
        : (booking.passenger?.lastName || (otherNameParts.slice(1).join(' ') || null));

    if (!booking.passenger && !isBookedForOther) {
        return null;
    }

    return {
        passengerId: booking.passenger?.passengerId || booking.passengerId || null,
        firstName: resolvedFirstName,
        lastName: resolvedLastName,
        name: resolvedPassengerName,
        phoneNo: resolvedContactPhone,
        contactPhone: resolvedContactPhone,
        profilePic: booking.passenger?.profilePic || booking.passenger?.user?.profileImage || null,
        bookedFor: booking.bookedFor || (isBookedForOther ? 'OTHER' : 'SELF'),
        bookedForName: booking.bookedForName || null,
        bookedForPhone: booking.bookedForPhone || null,
        isBookedForOther,
        bookedBy: isBookedForOther && primaryPassengerName
            ? {
                passengerId: booking.passenger?.passengerId || booking.passengerId || null,
                name: primaryPassengerName,
                phoneNo: booking.passenger?.user?.phoneNo || booking.passenger?.phoneNo || null,
            }
            : null,
    };
};

export const driverBookingResponseFormatter = (booking) => {
    if (!booking) return null;

    const earningVisibility = formatDriverEarningVisibility(booking);
    const finalFare = earningVisibility.passengerPayableAmount;
    const advanceAmount = toRound2(Number(booking.advanceAmount || 0));
    const advancePaymentStatus = booking.advancePaymentStatus || null;
    const isAdvancePaid = String(advancePaymentStatus || '').toUpperCase() === 'PAID';
    const advancePaid = isAdvancePaid ? advanceAmount : 0;
    const remainingFare = toRound2(Math.max(0, finalFare - advancePaid));
    const isCash = String(booking.paymentMethod || "").toUpperCase() === "CASH";
    const isFullyPaid = booking.paymentStatus === "PAID" || (remainingFare === 0 && finalFare > 0);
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
        isRoundTrip: Boolean(booking.isRoundTrip || String(booking.outstationRideDetail?.tripMode || '').toUpperCase() === 'ROUND_TRIP'),
        currentStage: booking.outstationRideDetail?.currentStage || booking.status,
        currentStageLabel: String(booking.outstationRideDetail?.currentStage || booking.status || "").replaceAll("_", " "),
        isPaused: Boolean(booking.outstationRideDetail?.isPaused),
        pausedFromStage: booking.outstationRideDetail?.pausedFromStage || null,
        pausedFromStageLabel: String(booking.outstationRideDetail?.pausedFromStage || "").replaceAll("_", " "),
        bookedFor: booking.bookedFor,
        bookedForName: booking.bookedForName,
        bookedForPhone: booking.bookedForPhone,

        isScheduled: booking.isScheduled,
        scheduledAt: booking.scheduledAt,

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
        platformFee: toRound2(booking.fareBreakdownSnapshot?.platformFee ?? booking.fareBreakdownSnapshot?.revenue?.platformFee ?? booking.pricingSnapshot?.revenue?.platformFee ?? 0),
        platformFeeGst: toRound2(booking.fareBreakdownSnapshot?.platformFeeGst ?? booking.fareBreakdownSnapshot?.revenue?.platformFeeGst ?? 0),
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
            paymentMethod: booking.paymentMethod || "CASH",
            paymentStatus: isFullyPaid ? "PAID" : (booking.paymentStatus || "PENDING"),
            cashCollectionStatus: isFullyPaid || booking.cashCollectionStatus === "SETTLED" ? "SETTLED" : (booking.cashCollectionStatus || "UNSETTLED"),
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
                ? "Paid on this order (Coins / Prepaid). Do not collect cash from passenger."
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