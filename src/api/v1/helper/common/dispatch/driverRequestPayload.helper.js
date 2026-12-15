import prisma from "../../../config/db.js";
import { toRound2 } from "../../../utils/currency.js";

const parsePositiveNumber = (value, fallback, minimum = 1) => {
    const parsed = Number(value);
    if (!Number.isFinite(parsed) || parsed < minimum) {
        return fallback;
    }

    return parsed;
};

export const bookingRequestTtlSeconds = parsePositiveNumber(
    process.env.BOOKING_REQUEST_TTL_SECONDS,
    20,
    5,
);
export const scheduledDispatchLeadMinutes = parsePositiveNumber(
    process.env.SCHEDULED_DISPATCH_LEAD_MINUTES,
    30,
    5,
);
export const scheduledDriverActionWindowMinutes = parsePositiveNumber(
    process.env.SCHEDULED_DRIVER_ACTION_WINDOW_MINUTES,
    scheduledDispatchLeadMinutes,
    5,
);
export const scheduledRequestExpiryBufferMinutes = Math.min(
    parsePositiveNumber(process.env.SCHEDULED_REQUEST_EXPIRY_BUFFER_MINUTES, 10, 1),
    Math.max(scheduledDispatchLeadMinutes - 1, 1),
);

const toNumber = (value) => toRound2(value);

const addSeconds = (date, seconds) => new Date(new Date(date).getTime() + seconds * 1000);
const addMinutes = (date, minutes) => new Date(new Date(date).getTime() + minutes * 60 * 1000);

export const getLiveBookingRequestCutoff = () =>
    new Date(Date.now() - bookingRequestTtlSeconds * 1000);

export const getBookingRequestExpiresAt = (request) => {
    if (!request?.createdAt) return null;

    if (request?.booking?.isScheduled && request?.booking?.scheduledAt) {
        const scheduledAt = new Date(request.booking.scheduledAt);
        const preBufferExpiry = addMinutes(
            scheduledAt,
            -scheduledRequestExpiryBufferMinutes,
        );
        const createdAtMs = new Date(request.createdAt).getTime();

        if (createdAtMs < preBufferExpiry.getTime()) {
            return preBufferExpiry;
        }

        const waveExpiry = addSeconds(request.createdAt, bookingRequestTtlSeconds);
        return waveExpiry.getTime() <= scheduledAt.getTime() ? waveExpiry : scheduledAt;
    }

    return addSeconds(request.createdAt, bookingRequestTtlSeconds);
};

export const isBookingRequestExpired = (request, now = new Date()) => {
    const expiresAt = getBookingRequestExpiresAt(request);

    if (!expiresAt) {
        return true;
    }

    return new Date(expiresAt).getTime() <= now.getTime();
};

export const getScheduledDispatchWindowStart = (scheduledAt) =>
    scheduledAt ? addMinutes(new Date(scheduledAt), -scheduledDispatchLeadMinutes) : null;

export const getScheduledDriverActionWindowStart = (scheduledAt) =>
    scheduledAt ? addMinutes(new Date(scheduledAt), -scheduledDriverActionWindowMinutes) : null;

export const isBookingReadyForDispatch = (booking, now = new Date()) => {
    if (!booking?.isScheduled || !booking?.scheduledAt) {
        return true;
    }

    const dispatchWindowStart = getScheduledDispatchWindowStart(booking.scheduledAt);
    return dispatchWindowStart ? now.getTime() >= dispatchWindowStart.getTime() : true;
};

export const getBookingRequestBookingInclude = () => ({
    passenger: {
        include: {
            user: {
                select: {
                    fullName: true,
                    profileImage: true,
                },
            },
        },
    },
    vehicleCategory: true,
    promoCode: true,
    vehicle: true,
    stops: {
        orderBy: { stopOrder: "asc" },
    },
    airportRideDetail: {
        include: {
            airport: true,
            airportTerminal: true,
        },
    },
    parcelDetail: true,
    rentalRideDetail: true,
    outstationRideDetail: true,
});

export const getDriverBookingRequestInclude = () => ({
    booking: {
        include: getBookingRequestBookingInclude(),
    },
    driver: {
        include: {
            user: {
                select: {
                    fullName: true,
                    profileImage: true,
                },
            },
            vehicle: {
                include: {
                    vehicleCategory: true,

                },
            },
            city: true,
        },
    },
});

const getRideModeLabel = (booking) => {
    if (!booking) return "Ride";

    switch (booking.bookingType) {
        case "AIRPORT":
            if (booking.airportRideDetail?.tripType === "DROP_TO_AIRPORT") return "Airport Drop";
            if (booking.airportRideDetail?.tripType === "PICKUP_FROM_AIRPORT") return "Airport Pickup";
            return "Airport Ride";
        case "PARCEL":
            return "Parcel Delivery";
        case "RENTAL":
            return "Rental Ride";
        case "OUTSTATION":
            return "Outstation Ride";
        case "NORMAL":
        default:
            return "Local Ride";
    }
};

const formatScheduledDisplay = (scheduledAt) => {
    if (!scheduledAt) return null;

    const date = new Date(scheduledAt);
    return date.toLocaleString("en-US", {
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
        hour12: true,
    });
};

const getShortServiceMeta = (booking) => {
    if (!booking) return null;

    switch (booking.bookingType) {
        case "AIRPORT":
            return (
                booking.airportRideDetail?.terminal ||
                booking.airportRideDetail?.airportTerminal?.name ||
                booking.airportRideDetail?.airportName ||
                booking.airportRideDetail?.airport?.name ||
                null
            );
        case "PARCEL":
            return booking.parcelDetail?.parcelWeightText || booking.parcelDetail?.parcelCategory || null;
        case "RENTAL": {
            const hours = booking.rentalRideDetail?.packageHours;
            const kms = booking.rentalRideDetail?.packageKms;
            if (!hours && !kms) return null;
            if (hours && kms) return `${hours} hr / ${kms} km`;
            return hours ? `${hours} hr` : `${kms} km`;
        }
        case "OUTSTATION":
            return booking.outstationRideDetail?.tripMode || null;
        case "NORMAL":
        default:
            return null;
    }
};

const buildServiceSpecificDetails = (booking) => {
    if (!booking) return {};

    switch (booking.bookingType) {
        case "AIRPORT":
            return {
                tripType: booking.airportRideDetail?.tripType || null,
                airportName:
                    booking.airportRideDetail?.airportName ||
                    booking.airportRideDetail?.airport?.name ||
                    null,
                terminal:
                    booking.airportRideDetail?.terminal ||
                    booking.airportRideDetail?.airportTerminal?.name ||
                    null,
                flightNumber: booking.airportRideDetail?.flightNumber || null,
                scheduledDate: booking.airportRideDetail?.scheduledDate || booking.scheduledAt || null,
                bookedFor: booking.bookedFor || 'SELF',
                bookedForName: booking.bookedForName || null,
                bookedForPhone: booking.bookedForPhone || null,
            };
        case "PARCEL":
            return {
                senderName: booking.parcelDetail?.senderName || null,
                senderPhone: booking.parcelDetail?.senderPhone || null,
                receiverName: booking.parcelDetail?.receiverName || null,
                receiverPhone: booking.parcelDetail?.receiverPhone || null,
                parcelCategory: booking.parcelDetail?.parcelCategory || null,
                parcelWeightText: booking.parcelDetail?.parcelWeightText || null,
                parcelInstruction: booking.parcelDetail?.parcelInstruction || null,
                parcelValue: toNumber(booking.parcelDetail?.parcelValue),
                isFragile: Boolean(booking.parcelDetail?.isFragile),
                payAt: booking.parcelDetail?.payAt || null,
                bookedFor: booking.bookedFor || 'SELF',
                bookedForName: booking.bookedForName || null,
                bookedForPhone: booking.bookedForPhone || null,
            };
        case "RENTAL": {
            const pricingSnapshot = typeof booking.pricingSnapshot === 'object' && booking.pricingSnapshot !== null
                ? booking.pricingSnapshot
                : {};
            const pricingConfig = pricingSnapshot.pricingConfig || pricingSnapshot || {};

            return {
                packageName: booking.rentalRideDetail?.packageName || (booking.rentalRideDetail?.packageHours && booking.rentalRideDetail?.packageKms ? `${booking.rentalRideDetail.packageHours} hr / ${booking.rentalRideDetail.packageKms} km package` : null),
                packageHours: booking.rentalRideDetail?.packageHours || null,
                packageKms: booking.rentalRideDetail?.packageKms || null,
                packageFare: toNumber(booking.rentalRideDetail?.packageFare || booking.fare),
                packageDescription: booking.rentalRideDetail?.packageDescription || null,
                extraKmChargeRate: toNumber(pricingConfig.rateAfterFixedKm),
                extraHourChargeRate: toNumber(pricingConfig.rateAfterFixedTime),
                scheduledDate: booking.rentalRideDetail?.scheduledDate || booking.scheduledAt || null,
                bookedFor: booking.bookedFor || 'SELF',
                bookedForName: booking.bookedForName || null,
                bookedForPhone: booking.bookedForPhone || null,
            };
        }
        case "OUTSTATION":
            return {
                tripMode: booking.outstationRideDetail?.tripMode || null,
                isRoundTrip: Boolean(booking.isRoundTrip || String(booking.outstationRideDetail?.tripMode || '').toUpperCase() === 'ROUND_TRIP'),
                departureDate: booking.outstationRideDetail?.departureDate || booking.scheduledAt || null,
                driverAllowance: toNumber(booking.driverAllowance),
                nightCharge: toNumber(booking.outstationRideDetail?.nightCharge),
                bookedFor: booking.bookedFor || 'SELF',
                bookedForName: booking.bookedForName || null,
                bookedForPhone: booking.bookedForPhone || null,
            };
        case "NORMAL":
        default:
            return {
                bookedFor: booking.bookedFor || null,
                bookedForName: booking.bookedForName || null,
                bookedForPhone: booking.bookedForPhone || null,
            };
    }
};

const getPassengerName = (passenger) =>
    passenger?.user?.fullName ||
    [passenger?.firstName, passenger?.lastName].filter(Boolean).join(" ").trim() ||
    null;

const buildPassengerSection = ({ booking, passengerStats }) => {
    const isBookedForOther = String(booking?.bookedFor || '').toUpperCase() === 'OTHER' || Boolean(booking?.bookedForName || booking?.bookedForPhone);
    const primaryName = getPassengerName(booking?.passenger);
    const otherName = booking?.bookedForName ? String(booking.bookedForName).trim() : null;
    const displayName = isBookedForOther && otherName
        ? otherName
        : (primaryName || otherName || null);

    const otherPhone = booking?.bookedForPhone ? String(booking.bookedForPhone).trim() : null;
    const resolvedPhone = isBookedForOther && otherPhone
        ? otherPhone
        : (booking?.passenger?.user?.phoneNo || otherPhone || null);

    return {
        id: booking?.passenger?.passengerId || booking?.passengerId || null,
        name: displayName,
        phoneNo: resolvedPhone,
        contactPhone: resolvedPhone,
        bookedFor: booking?.bookedFor || (isBookedForOther ? 'OTHER' : 'SELF'),
        bookedForName: booking?.bookedForName || null,
        bookedForPhone: booking?.bookedForPhone || null,
        isBookedForOther,
        bookedBy: isBookedForOther && primaryName
            ? {
                name: primaryName,
                phoneNo: booking?.passenger?.user?.phoneNo || null,
            }
            : null,
        profileImage: booking?.passenger?.profilePic || booking?.passenger?.user?.profileImage || null,
        rating: passengerStats?.rating ?? 0,
        completedTrips: passengerStats?.completedTrips ?? 0,
    };
};

const buildVehicleCategorySection = (booking) =>
    booking?.vehicleCategory
        ? {
            id: booking.vehicleCategory.id,
            name: booking.vehicleCategory.name,
            icon: booking.vehicleCategory.icon || null,
            superType: booking.vehicleCategory.superType || null,
        }
        : null;

export const getPassengerStatsForRequest = async (passengerId, tx = prisma) => {
    if (!passengerId) {
        return {
            rating: 0,
            completedTrips: 0,
        };
    }

    const [completedTrips, aggregate] = await Promise.all([
        tx.booking.count({
            where: {
                passengerId,
                status: "COMPLETED",
            },
        }),
        tx.booking.aggregate({
            where: {
                passengerId,
                ratingByDriver: {
                    not: null,
                },
            },
            _avg: {
                ratingByDriver: true,
            },
        }),
    ]);

    return {
        rating: Number((aggregate._avg?.ratingByDriver || 0).toFixed(1)),
        completedTrips,
    };
};

export const buildDriverRequestPayloadFromBooking = async (booking, tx = prisma) => {
    if (!booking) return null;

    const passengerStats = await getPassengerStatsForRequest(booking.passengerId, tx);
    const timingType = booking.isScheduled ? "SCHEDULED" : "NOW";

    let rawStops = booking.stops;
    if (!Array.isArray(rawStops) && booking.bookingId) {
        try {
            rawStops = await tx.bookingStop.findMany({
                where: { bookingId: booking.bookingId },
                orderBy: { stopOrder: "asc" },
            });
        } catch {
            rawStops = [];
        }
    }

    const stopsList = Array.isArray(rawStops)
        ? rawStops.map((s) => ({
            id: s.id,
            stopId: s.id,
            stopOrder: s.stopOrder,
            order: s.stopOrder,
            address: s.address,
            lat: toNumber(s.latitude),
            lng: toNumber(s.longitude),
            latitude: toNumber(s.latitude),
            longitude: toNumber(s.longitude),
            status: s.status,
            arrivedAt: s.arrivedAt ? new Date(s.arrivedAt).toISOString() : null,
            completedAt: s.completedAt ? new Date(s.completedAt).toISOString() : null,
        }))
        : [];

    const stopAddresses = stopsList.map((s) => s.address).filter(Boolean);
    const routeAddresses = [booking.pickupAddress, ...stopAddresses, booking.dropAddress].filter(Boolean);

    const payableFare = toRound2(booking.finalFare ?? booking.fare ?? 0);
    const promoDiscountAmount = toRound2(Math.max(0, Number(booking.discount || 0)));
    const rewardDiscountAmount = toRound2(Math.max(0, Number(booking.rewardDiscountAmount || 0)));
    const discountAmount = toRound2(promoDiscountAmount + rewardDiscountAmount);
    const previousCancellationFee = toRound2(Math.max(0, Number(
        booking?.fareBreakdownSnapshot?.previousCancellationFee ??
        booking?.previousCancellationFee ??
        0
    )));
    const totalRideAmount = toRound2(payableFare + discountAmount);
    const tripTotalAmount = toRound2(Math.max(0, totalRideAmount - previousCancellationFee));
    const grossFare = toNumber(totalRideAmount) ?? totalRideAmount;

    return {
        bookingId: booking.bookingId,
        displayId: booking.displayId || booking.bookingId,
        bookingType: booking.bookingType,
        isRoundTrip: Boolean(booking.isRoundTrip || String(booking.outstationRideDetail?.tripMode || '').toUpperCase() === 'ROUND_TRIP'),
        tripMode: booking.outstationRideDetail?.tripMode || null,
        rideModeLabel: getRideModeLabel(booking),
        timingType,
        isScheduled: Boolean(booking.isScheduled),
        scheduledAt: booking.scheduledAt || null,
        scheduledDisplay: formatScheduledDisplay(booking.scheduledAt),
        pickup: {
            address: booking.pickupAddress || null,
            lat: toNumber(booking.pickupLat),
            lng: toNumber(booking.pickupLong),
        },
        drop: {
            address: booking.dropAddress || null,
            lat: toNumber(booking.dropLat),
            lng: toNumber(booking.dropLong),
        },
        hasStops: stopsList.length > 0,
        stopsCount: stopsList.length,
        stops: stopsList,
        estimate: {
            fare: grossFare,
            totalAmount: grossFare,
            tripTotalAmount,
            previousCancellationFee,
            payableAmount: payableFare,
            discountAmount,
            distanceKm: toNumber(booking.estimatedDistance),
            durationMin: toNumber(booking.bookingDuration),
        },
        totalFare: grossFare,
        tripTotalAmount,
        previousCancellationFee,
        payableFare,
        discountAmount,
        paymentMethod: booking.paymentMethod || null,
        paymentStatus: booking.paymentStatus || null,
        passenger: buildPassengerSection({ booking, passengerStats }),
        vehicleCategory: buildVehicleCategorySection(booking),
        serviceSpecificDetails: buildServiceSpecificDetails(booking),
        serviceBadge: getRideModeLabel(booking),
        routeText: routeAddresses.join(" -> ") || null,
        fareText: grossFare > 0
            ? `₹${grossFare.toFixed(2)}`
            : null,
        shortServiceMeta: getShortServiceMeta(booking),
        tags: [getRideModeLabel(booking), timingType].filter(Boolean),
    };
};

export const buildDriverRequestPayloadFromRequest = async (request, tx = prisma) => {
    if (!request) return null;

    const bookingPayload = await buildDriverRequestPayloadFromBooking(request.booking, tx);
    const expiresAt = getBookingRequestExpiresAt(request);

    return {
        requestId: request.id,
        driverId: request.driverId,
        status: request.status,
        createdAt: request.createdAt,
        expiresAt,
        isExpired: isBookingRequestExpired(request),
        ...bookingPayload,
    };
};

