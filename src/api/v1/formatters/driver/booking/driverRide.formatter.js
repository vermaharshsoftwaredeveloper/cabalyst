import { toRound2 } from '../../../utils/currency.js';
import { resolveBookingCurrentLeg } from '../../user/ride/rideBooking.formatter.js';
import { formatDriverAirportDetail, formatDriverEarningVisibility } from './driverBooking.formatter.js';

export const isRideStartable = (status) =>
    ['ACCEPTED', 'SCHEDULED_CONFIRMED', 'ARRIVED'].includes(String(status || '').toUpperCase());

export const isRideCompletable = (status) =>
    String(status || '').toUpperCase() === 'IN_PROGRESS';

export const driverRideCleanFormatter = (booking) => {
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

    const isBookedForOther = String(booking.bookedFor || '').toUpperCase() === 'OTHER' || Boolean(booking.bookedForName || booking.bookedForPhone);
    const primaryPassengerName = [booking.passenger?.firstName, booking.passenger?.lastName]
        .filter(Boolean)
        .join(' ')
        .trim();
    const otherName = booking.bookedForName ? String(booking.bookedForName).trim() : null;
    const passengerName = isBookedForOther && otherName
        ? otherName
        : (primaryPassengerName || otherName || 'Passenger');

    const otherPhone = booking.bookedForPhone ? String(booking.bookedForPhone).trim() : null;
    const passengerPhone = isBookedForOther && otherPhone
        ? otherPhone
        : (booking.passenger?.user?.phoneNo || booking.passenger?.phoneNo || otherPhone || null);

    return {
        bookingId: booking.bookingId,
        displayId: booking.displayId || null,
        bookingType: booking.bookingType,
        status: booking.status,
        statusLabel: String(booking.status || '').replaceAll('_', ' '),
        isStartable: isRideStartable(booking.status),
        isCompletable: isRideCompletable(booking.status),
        isCancelable: ['ACCEPTED', 'SCHEDULED_CONFIRMED', 'ARRIVED'].includes(String(booking.status || '').toUpperCase()),
        startOtp: booking.startOtp || null,
        requiresOtp: Boolean(booking.startOtp),
        pickup: {
            address: booking.pickupAddress || null,
            latitude: booking.pickupLat !== null && booking.pickupLat !== undefined ? Number(booking.pickupLat) : null,
            longitude: booking.pickupLong !== null && booking.pickupLong !== undefined ? Number(booking.pickupLong) : null,
        },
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
        drop: {
            address: booking.dropAddress || null,
            latitude: booking.dropLat !== null && booking.dropLat !== undefined ? Number(booking.dropLat) : null,
            longitude: booking.dropLong !== null && booking.dropLong !== undefined ? Number(booking.dropLong) : null,
        },
        passenger: {
            passengerId: booking.passengerId || null,
            name: passengerName,
            phoneNo: passengerPhone,
            contactPhone: passengerPhone,
            bookedFor: booking.bookedFor || (isBookedForOther ? 'OTHER' : 'SELF'),
            bookedForName: booking.bookedForName || null,
            bookedForPhone: booking.bookedForPhone || null,
            isBookedForOther,
            bookedBy: isBookedForOther && primaryPassengerName
                ? {
                    passengerId: booking.passengerId || null,
                    name: primaryPassengerName,
                    phoneNo: booking.passenger?.user?.phoneNo || booking.passenger?.phoneNo || null,
                }
                : null,
            profilePic: booking.passenger?.profilePic || booking.passenger?.user?.profileImage || null,
        },
        vehicle: booking.vehicle || booking.vehicleCategory
            ? {
                  vehicleId: booking.vehicle?.vehicleId || null,
                  vehicleNumber: booking.vehicle?.vehiclePlateNo || booking.vehicle?.vehicleNumber || null,
                  vehiclePlateNo: booking.vehicle?.vehiclePlateNo || null,
                  category: booking.vehicleCategory?.name || null,
                  brand: booking.vehicle?.brandName || null,
                  model: booking.vehicle?.vehicleModel || booking.vehicle?.modelName || null,
                  vehicleModel: booking.vehicle?.vehicleModel || null,
                  color: booking.vehicle?.color || null,
              }
            : null,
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
        fare: {
            amount: toRound2(booking.finalFare ?? booking.fare ?? 0),
            totalAmount: finalFare,
            totalRideAmount: earningVisibility.totalRideAmount,
            passengerPayableAmount: earningVisibility.passengerPayableAmount,
            walletCreditAmount: earningVisibility.walletCreditAmount,
            earningMessage: earningVisibility.earningMessage,
            advanceAmount,
            advancePaid,
            payableAmount: remainingFare,
            remainingAmount: remainingFare,
            subtotal: toRound2(booking.subtotal ?? booking.fare ?? 0),
            discount: toRound2(booking.discount ?? 0),
            appliedRewardCoins: Number(booking.appliedRewardCoins || 0),
            rewardDiscount: toRound2(booking.rewardDiscountAmount),
            rewardDiscountAmount: toRound2(booking.rewardDiscountAmount),
            platformFee: toRound2(booking.fareBreakdownSnapshot?.platformFee ?? booking.fareBreakdownSnapshot?.revenue?.platformFee ?? booking.pricingSnapshot?.revenue?.platformFee ?? 0),
            platformFeeGst: toRound2(booking.fareBreakdownSnapshot?.platformFeeGst ?? booking.fareBreakdownSnapshot?.revenue?.platformFeeGst ?? 0),
            paymentMethod: booking.paymentMethod || 'CASH',
            paymentStatus: isFullyPaid ? 'PAID' : (booking.paymentStatus || 'PENDING'),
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
        schedule: {
            isScheduled: Boolean(booking.isScheduled),
            scheduledAt: booking.scheduledAt || null,
            acceptedAt: booking.acceptedAt || null,
            startedAt: booking.startedAt || null,
            completedAt: booking.completedAt || null,
            createdAt: booking.createdAt || null,
        },
        airportDetail: formatDriverAirportDetail(booking),
    };
};

export const driverRidesListFormatter = (bookings = []) => ({
    total: bookings.length,
    rides: bookings.map(driverRideCleanFormatter).filter(Boolean),
});
