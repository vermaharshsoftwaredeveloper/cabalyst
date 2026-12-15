import { toRound2 } from "../../../utils/currency.js";
import { resolveIsCancelable } from "../../user/bookingUiRules.formatter.js";

const bookingTypes = ["NORMAL", "RENTAL", "OUTSTATION", "PARCEL", "AIRPORT"];
const rideStatuses = [
    "SEARCHING",
    "WAITING",
    "ACCEPTED",
    "ARRIVED",
    "IN_PROGRESS",
    "COMPLETED",
    "CANCELED",
    "NO_DRIVER_FOUND",
    "SCHEDULED",
    "SCHEDULED_CONFIRMED"
];

const normalizeNullableString = (value) => {
    if (value === undefined) return undefined;
    if (value === null) return null;

    const trimmed = String(value).trim();
    return trimmed || null;
};

const normalizeRequiredString = (value) => {
    if (value === undefined || value === null) return undefined;
    return String(value).trim();
};

const normalizeDate = (value) => {
    if (value === undefined || value === null || value === "") return undefined;
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? undefined : parsed;
};

const normalizeInteger = (value, fallback) => {
    const parsed = Number(value);
    return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
};

const normalizeDecimal = (value) => {
    if (value === undefined) return undefined;
    if (value === null || value === "") return null;

    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : undefined;
};

const normalizeLocation = (value) => {
    if (!value) return undefined;

    const latitude = normalizeDecimal(value.latitude);
    const longitude = normalizeDecimal(value.longitude);
    const address = value.address !== undefined ? String(value.address || '') : undefined;

    if (latitude === undefined && longitude === undefined && address === undefined) {
        return undefined;
    }

    return {
        latitude,
        longitude,
        address,
    };
};

const normalizeBoolean = (value) => {
    if (value === undefined || value === null || value === "") return undefined;
    if (typeof value === "boolean") return value;
    const normalized = String(value).trim().toLowerCase();
    return ["true", "1", "yes", "y"].includes(normalized) ? true : ["false", "0", "no", "n"].includes(normalized) ? false : undefined;
};

const toNumber = (value) => toRound2(value);

export const bookingListFormatter = (query) => ({
    page: normalizeInteger(query?.page, 1),
    limit: normalizeInteger(query?.limit, 10),
    search: query?.search?.trim() || "",
    type: query?.type?.trim()?.toUpperCase() || "ALL",
    status: query?.status?.trim()?.toUpperCase() || "ALL",
    assigned: query?.assigned?.trim()?.toUpperCase() || "ALL",
    isScheduled: normalizeBoolean(query?.isScheduled),
    fromDate: normalizeDate(query?.fromDate),
    toDate: normalizeDate(query?.toDate),
    sortBy: query?.sortBy?.trim() || "createdAt",
    sortOrder: query?.sortOrder?.trim()?.toLowerCase() === "asc" ? "asc" : "desc",
});

export const bookingExportFormatter = (query) => ({
    ...bookingListFormatter(query),
    view: query?.view?.trim()?.toLowerCase() || "all",
});

export const bookingDetailFormatter = (booking, options = {}) => {
    const includeEarnedCommission = Boolean(options?.includeEarnedCommission);
    const earnedCommissionValue = toNumber(options?.earnedCommission ?? booking?.earnedCommission ?? 0);
    let serviceDetails = {};
    if (booking.bookingType === "AIRPORT" && booking.airportRideDetail) {
        const detail = booking.airportRideDetail;
        serviceDetails = {
            tripType: detail.tripType,
            airportId: detail.airportId || null,
            airportName: detail.airportName || null,
            terminalId: detail.terminalId || null,
            terminal: detail.terminal || null,
            flightNumber: detail.flightNumber || null,
            scheduledDate: detail.scheduledDate,
            tipAmount: toNumber(detail.tipAmount),
            currentStage: detail.currentStage,
        };
    } else if (booking.bookingType === "AIRPORT") {
        serviceDetails = {
            tripType: "DROP_TO_AIRPORT",
            airportId: null,
            airportName: null,
            terminalId: null,
            terminal: null,
            flightNumber: null,
            scheduledDate: booking.scheduledAt || null,
            tipAmount: toNumber(booking.tipAmount),
            currentStage: booking.status ? String(booking.status).toUpperCase() : "BOOKED",
        };
    } else if (booking.bookingType === "RENTAL" && booking.rentalRideDetail) {
        const detail = booking.rentalRideDetail;
        const pricingConfig = booking.fareBreakdownSnapshot?.pricingRule?.pricingConfig
            || booking.pricingSnapshot?.pricingConfig
            || {};
        const resolvedPackageName = detail.packageName
            || pricingConfig.packageName
            || (detail.packageHours && detail.packageKms ? `${detail.packageHours} Hours ${detail.packageKms} KMs` : null);

        serviceDetails = {
            packageName: resolvedPackageName,
            packageHours: detail.packageHours,
            packageKms: detail.packageKms,
            scheduledDate: detail.scheduledDate,
            isScheduledRide: detail.isScheduledRide,
            packageFare: toNumber(detail.packageFare),
            extraKmCharge: toNumber(detail.extraKmCharge),
            extraMinuteCharge: toNumber(detail.extraMinuteCharge),
            packageDescription: detail.packageDescription || pricingConfig.packageDescription || pricingConfig.description || null,
            routeSummary: detail.routeSummary || null,
            currentStage: detail.currentStage,
        };
    } else if (booking.bookingType === "RENTAL") {
        const pricingConfig = booking.fareBreakdownSnapshot?.pricingRule?.pricingConfig
            || booking.pricingSnapshot?.pricingConfig
            || {};
        const hours = Number(pricingConfig.fixedHours || pricingConfig.packageHours || 0);
        const kms = Number(pricingConfig.fixedKm || pricingConfig.packageKms || 0);
        const fallbackName = pricingConfig.packageName || (hours && kms ? `${hours} Hours ${kms} KMs` : null);

        serviceDetails = {
            packageName: fallbackName,
            packageHours: hours,
            packageKms: kms,
            scheduledDate: booking.scheduledAt || null,
            isScheduledRide: Boolean(booking.isScheduled),
            packageFare: toNumber(booking.fare),
            extraKmCharge: 0,
            extraMinuteCharge: 0,
            packageDescription: pricingConfig.packageDescription || pricingConfig.description || null,
            routeSummary: null,
            currentStage: booking.status ? String(booking.status).toUpperCase() : "BOOKED",
        };
    } else if (booking.bookingType === "OUTSTATION" && booking.outstationRideDetail) {
        const detail = booking.outstationRideDetail;
        serviceDetails = {
            tripMode: detail.tripMode,
            originCityName: detail.originCityName || null,
            destinationCityName: detail.destinationCityName || null,
            departureDate: detail.departureDate,
            estimatedDistanceKm: toNumber(detail.estimatedDistanceKm),
            baseFare: toNumber(detail.baseFare),
            nightCharge: toNumber(detail.nightCharge),
            routeSummary: detail.routeSummary || null,
            serviceNotes: detail.serviceNotes || null,
            isPaused: detail.isPaused,
            currentStage: detail.currentStage,
        };
    } else if (booking.bookingType === "OUTSTATION") {
        serviceDetails = {
            tripMode: "ONE_WAY",
            originCityName: booking.pickupCity?.name || null,
            destinationCityName: booking.dropCity?.name || null,
            departureDate: booking.scheduledAt || null,
            estimatedDistanceKm: toNumber(booking.estimatedDistance),
            baseFare: toNumber(booking.fare),
            nightCharge: 0,
            routeSummary: null,
            serviceNotes: null,
            isPaused: false,
            currentStage: booking.status ? String(booking.status).toUpperCase() : "BOOKED",
        };
    } else if (booking.bookingType === "PARCEL" && booking.parcelDetail) {
        const detail = booking.parcelDetail;
        serviceDetails = {
            senderName: detail.senderName,
            senderPhone: detail.senderPhone,
            receiverName: detail.receiverName || null,
            receiverPhone: detail.receiverPhone || null,
            pickupHouseNo: detail.pickupHouseNo || null,
            dropHouseNo: detail.dropHouseNo || null,
            useMyContact: detail.useMyContact,
            parcelCategory: detail.parcelCategory,
            parcelWeightText: detail.parcelWeightText || null,
            actualWeight: detail.actualWeight ? toNumber(detail.actualWeight) : null,
            parcelInstruction: detail.parcelInstruction || null,
            parcelValue: toNumber(detail.parcelValue),
            isFragile: detail.isFragile,
            payAt: detail.payAt,
            currentStage: detail.currentStage,
        };
    } else if (booking.bookingType === "PARCEL") {
        serviceDetails = {
            senderName: booking.passenger?.user?.fullName || null,
            senderPhone: booking.passenger?.user?.phoneNo || null,
            receiverName: null,
            receiverPhone: null,
            pickupHouseNo: null,
            dropHouseNo: null,
            useMyContact: true,
            parcelCategory: "OTHER",
            parcelWeightText: null,
            actualWeight: null,
            parcelInstruction: null,
            parcelValue: 0,
            isFragile: false,
            payAt: "PICKUP",
            currentStage: booking.status ? String(booking.status).toUpperCase() : "BOOKED",
        };
    } else if (booking.bookingType === "NORMAL" || booking.bookingType === "LOCAL_RIDE") {
        serviceDetails = {
            tripType: "DAILY_RIDE",
            bookingMode: booking.isScheduled ? "SCHEDULE" : "BOOK_NOW",
            isScheduledRide: Boolean(booking.isScheduled),
            scheduledDate: booking.scheduledAt || null,
            currentStage: booking.status ? String(booking.status).toLowerCase() : "searching",
        };
    }

    const fb = booking.fareBreakdownSnapshot || {};
    const pc = fb.pricingRule?.pricingConfig || booking.pricingSnapshot?.pricingConfig || {};
    const rd = booking.rentalRideDetail || {};
    const od = booking.outstationRideDetail || {};
    const pd = booking.parcelDetail || {};

    const resolvedBaseFare = fb.baseFare !== undefined && fb.baseFare !== null
        ? toNumber(fb.baseFare)
        : toNumber(od.baseFare ?? pc.baseFare ?? (booking.bookingType === "RENTAL" ? (rd.packageFare ?? pc.packageFare) : 0));
    // Applied charges — ONLY from fareBreakdownSnapshot (actual calculated values, NOT config rates)
    // If booking is new/searching, these are 0 until the ride is completed and snapshot is persisted
    const resolvedExtraKmCharge = toNumber(fb.extraKmCharge);
    const resolvedExtraMinuteCharge = toNumber(fb.extraMinuteCharge);
    let resolvedDistanceCharge = toNumber(fb.distanceCharge);
    let resolvedTimeCharge = toNumber(fb.timeCharge);
    const resolvedWaitingCharge = toNumber(fb.waitingCharge);
    const resolvedNightCharge = toNumber(fb.nightCharge);
    const resolvedPeakHourCharge = toNumber(fb.peakHourCharge);
    const resolvedWeatherCharge = toNumber(fb.weatherCharge);
    const resolvedAirportSurcharge = toNumber(fb.airportSurcharge);
    const resolvedParkingCharge = toNumber(fb.parkingCharge ?? fb.parkingEstimate);
    const resolvedTollEstimate = toNumber(fb.tollEstimate);
    const resolvedDriverAllowance = toNumber(fb.driverAllowance ?? booking.driverAllowance);
    const resolvedHaltCharge = toNumber(fb.haltCharge);
    const resolvedPreviousCancellationFee = toNumber(fb.previousCancellationFee ?? fb.cancellationFeeDetails?.previousCancellationFee ?? booking.previousCancellationFee);
    const resolvedCancellationFee = toNumber(fb.cancellationFee ?? fb.cancellationFeeDetails?.cancellationFee);
    const resolvedCancellationFeeStatus = fb.cancellationFeeStatus || fb.cancellationFeeDetails?.cancellationFeeStatus || null;

    // Fallback for legacy/active Outstation bookings missing distanceCharge in snapshot:
    if (resolvedDistanceCharge === 0 && resolvedTimeCharge === 0 && booking.bookingType === "OUTSTATION") {
        const estDist = toNumber(od.estimatedDistanceKm ?? fb.estimatedDistanceKm ?? booking.estimatedDistance);
        const perKm = toNumber(pc.perKmCharge);
        if (estDist > 0 && perKm > 0) {
            const rawDistCharge = estDist * perKm;
            const sub = toNumber(booking.subtotal ?? booking.fare);
            const nonTransit = resolvedBaseFare + resolvedDriverAllowance + resolvedNightCharge + resolvedParkingCharge + resolvedTollEstimate;
            const remainingTransit = Math.max(0, sub - nonTransit);
            if (remainingTransit >= rawDistCharge) {
                resolvedDistanceCharge = toNumber(rawDistCharge.toFixed(2));
                resolvedTimeCharge = toNumber((remainingTransit - rawDistCharge).toFixed(2));
            } else if (remainingTransit > 0) {
                resolvedDistanceCharge = toNumber(remainingTransit.toFixed(2));
            }
        }
    }
    // Minimum fare & package fare — these are booking-level configured values, safe to fall back to pc
    const resolvedMinimumFare = toNumber(fb.minimumFare ?? pc.minimumFare);
    const resolvedMinimumFareAdjustment = toNumber(fb.minimumFareAdjustment);
    const resolvedPackageFare = toNumber(fb.packageFare ?? rd.packageFare ?? pc.packageFare);
    const resolvedParcelHandlingCharge = toNumber(fb.parcelHandlingCharge);
    const resolvedPlatformFee = toNumber(fb.platformFee ?? fb.revenue?.platformFee ?? booking.pricingSnapshot?.revenue?.platformFee ?? 0);
    const resolvedPlatformFeeGst = toNumber(fb.platformFeeGst ?? fb.revenue?.platformFeeGst ?? 0);

    const advanceConfig = booking.fareBreakdownSnapshot?.advancePayment || booking.pricingSnapshot?.advancePayment;
    const hasAdvance = advanceConfig || (booking.advanceAmount && Number(booking.advanceAmount) > 0) || booking.advancePaymentStatus;
    const advanceAmountValue = toNumber(advanceConfig?.advanceAmount ?? booking.advanceAmount);
    const finalFareValue = toNumber(booking.finalFare ?? booking.fare);
    const isAdvancePaidValue = Boolean(advanceConfig?.isAdvancePaid ?? (String(booking.advancePaymentStatus || '').toUpperCase() === 'PAID'));
    const advancePaidValue = isAdvancePaidValue ? advanceAmountValue : 0;
    const remainingDueValue = toNumber(Math.max(0, finalFareValue - advancePaidValue));
    const isCashValue = String(booking.paymentMethod || '').toUpperCase() === 'CASH';
    const isFullyPaidValue = booking.paymentStatus === 'PAID' || (remainingDueValue === 0 && finalFareValue > 0);
    const amountToCollectValue = (isFullyPaidValue || !isCashValue) ? 0 : remainingDueValue;

    const isBookingCompleted = String(booking.status || "").toUpperCase() === "COMPLETED";

    const resolvedEstimatedDistanceKm = (() => {
        const val = booking.estimatedDistance
            ?? fb.estimatedDistanceKm
            ?? fb.distanceKm
            ?? od.estimatedDistanceKm;
        if (val !== undefined && val !== null && Number(val) > 0) return toNumber(val);
        if (booking.bookingType === "RENTAL" && rd.packageKms) return toNumber(rd.packageKms);
        return null;
    })();

    const resolvedEstimatedDuration = (() => {
        const snapEst = fb.estimatedDuration ?? fb.estimatedDurationMin ?? fb.durationMin;
        if (snapEst !== undefined && snapEst !== null && Number(snapEst) > 0) {
            return Math.round(Number(snapEst));
        }
        if (!isBookingCompleted && booking.bookingDuration !== undefined && booking.bookingDuration !== null && Number(booking.bookingDuration) > 0) {
            return Math.round(Number(booking.bookingDuration));
        }
        if (booking.bookingType === "RENTAL") {
            const hours = Number(rd.packageHours || pc.fixedHours || pc.packageHours || 0);
            if (hours > 0) return Math.round(hours * 60);
        }
        return null;
    })();

    const resolvedActualDistanceKm = isBookingCompleted
        ? (() => {
            const val = booking.actualDistance ?? fb.actualDistanceKm ?? fb.actualDistance;
            return val !== undefined && val !== null && Number(val) > 0 ? toNumber(val) : null;
        })()
        : (booking.actualDistance !== undefined && booking.actualDistance !== null && Number(booking.actualDistance) > 0
            ? toNumber(booking.actualDistance)
            : null);

    const resolvedActualDuration = isBookingCompleted
        ? (() => {
            const val = fb.actualDuration ?? fb.actualDurationMin ?? fb.actualDurationMinutes ?? booking.bookingDuration;
            return val !== undefined && val !== null && Number(val) > 0 ? Math.round(Number(val)) : null;
        })()
        : null;

    const isCancelable = resolveIsCancelable(booking);

    return {
        bookingId: booking.bookingId,
        displayId: booking.displayId,
        status: booking.status,
        bookingType: booking.bookingType === "NORMAL" ? "LOCAL_RIDE" : booking.bookingType,
        ...(includeEarnedCommission ? { earnedCommission: earnedCommissionValue } : {}),
        isCancelable,
        advanceAmount: advanceAmountValue,
        advancePaid: advancePaidValue,
        advancePaymentStatus: booking.advancePaymentStatus || null,
        payableAmount: remainingDueValue,
        remainingAmount: remainingDueValue,
        remainingPayable: remainingDueValue,
        amountToPay: remainingDueValue,
        amountToCollect: amountToCollectValue,
        startOtp: booking.startOtp || null,
        rideOtp: booking.startOtp || null,
        hasStops: Array.isArray(booking.stops) && booking.stops.length > 0,
        stopsCount: Array.isArray(booking.stops) ? booking.stops.length : 0,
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
        createdAt: booking.createdAt,
        updatedAt: booking.updatedAt,
        common: {
            vehicleCategory: booking.vehicleCategory
                ? {
                    id: booking.vehicleCategory.id,
                    name: booking.vehicleCategory.name,
                    superType: booking.vehicleCategory.superType,
                }
                : null,
            vehicle: booking.vehicle
                ? {
                    id: booking.vehicle.vehicleId,
                    plateNumber: booking.vehicle.vehiclePlateNo,
                    rcNo: booking.vehicle.rcNo,
                }
                : null,
            pickupLocation: {
                address: booking.pickupAddress || null,
                latitude: toNumber(booking.pickupLat),
                longitude: toNumber(booking.pickupLong),
                city: booking.pickupCity?.name || null,
            },
            hasStops: Array.isArray(booking.stops) && booking.stops.length > 0,
            stopsCount: Array.isArray(booking.stops) ? booking.stops.length : 0,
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
            dropLocation: booking.bookingType !== "RENTAL" && (booking.dropAddress || booking.dropLat) ? {
                address: booking.dropAddress || null,
                latitude: booking.dropLat ? toNumber(booking.dropLat) : null,
                longitude: booking.dropLong ? toNumber(booking.dropLong) : null,
                city: booking.dropCity?.name || null,
            } : null,
            payment: {
                method: booking.paymentMethod || null,
                status: booking.paymentStatus || null,
                cashCollectionStatus: booking.cashCollectionStatus || null,
                fare: toNumber(booking.fare),
                subtotal: toNumber(booking.subtotal),
                discount: toNumber(booking.discount),
                appliedRewardCoins: Number(booking.appliedRewardCoins || 0),
                rewardDiscount: toNumber(booking.rewardDiscountAmount),
                rewardDiscountAmount: toNumber(booking.rewardDiscountAmount),
                finalFare: finalFareValue,
                advancePaid: advancePaidValue,
                payableAmount: remainingDueValue,
                remainingAmount: remainingDueValue,
                remainingPayable: remainingDueValue,
                amountToPay: remainingDueValue,
                amountToCollect: amountToCollectValue,
                advancePayment: hasAdvance ? {
                    isAdvancePaid: isAdvancePaidValue,
                    advanceAmount: advanceAmountValue,
                    paymentMethod: advanceConfig?.paymentMethod ?? booking.advancePaymentMethod ?? booking.paymentMethod ?? "CASH",
                    status: advanceConfig?.status ?? booking.advancePaymentStatus ?? "PAID",
                    remainingAmount: remainingDueValue,
                } : null,
                tipAmount: toNumber(booking.tipAmount),
                driverAllowance: resolvedDriverAllowance,
                taxAmount: toNumber(booking.taxAmount),
                taxPercentage: toNumber(booking.taxPercentage),
                platformFee: resolvedPlatformFee,
                platformFeeGst: resolvedPlatformFeeGst,
                ...(includeEarnedCommission ? { earnedCommission: earnedCommissionValue } : {}),
                baseFare: resolvedBaseFare,
                extraKmCharge: resolvedExtraKmCharge,
                extraMinuteCharge: resolvedExtraMinuteCharge,
                distanceCharge: resolvedDistanceCharge,
                timeCharge: resolvedTimeCharge,
                waitingCharge: resolvedWaitingCharge,
                nightCharge: resolvedNightCharge,
                peakHourCharge: resolvedPeakHourCharge,
                weatherCharge: resolvedWeatherCharge,
                airportSurcharge: resolvedAirportSurcharge,
                parkingCharge: resolvedParkingCharge,
                tollEstimate: resolvedTollEstimate,
                haltCharge: resolvedHaltCharge,
                previousCancellationFee: resolvedPreviousCancellationFee,
                cancellationFee: resolvedCancellationFee,
                cancellationFeeStatus: resolvedCancellationFeeStatus,
                minimumFare: resolvedMinimumFare,
                minimumFareAdjustment: resolvedMinimumFareAdjustment,
                packageFare: resolvedPackageFare,
                parcelHandlingCharge: resolvedParcelHandlingCharge,
            },
            rider: booking.passenger
                ? {
                    id: booking.passenger.passengerId,
                    displayId: booking.passenger.user?.displayId || booking.passenger.passengerId,
                    name: booking.passenger.user?.fullName || [booking.passenger.firstName, booking.passenger.lastName].filter(Boolean).join(" ") || null,
                    phone: booking.passenger.user?.phoneNo || null,
                    email: booking.passenger.user?.email || null,
                    profilePic: booking.passenger.profilePic || booking.passenger.user?.profileImage || null,
                }
                : null,
            driver: booking.driver
                ? {
                    id: booking.driver.driverId,
                    displayId: booking.driver.user?.displayId || booking.driver.driverId,
                    name: booking.driver.user?.fullName || [booking.driver.firstName, booking.driver.lastName].filter(Boolean).join(" ") || null,
                    phone: booking.driver.user?.phoneNo || null,
                    email: booking.driver.user?.email || null,
                    profilePic: booking.driver.profilePic || booking.driver.user?.profileImage || null,
                    rating: booking.driver.rating !== undefined && booking.driver.rating !== null ? Number(booking.driver.rating) : null,
                }
                : null,
            isScheduled: booking.isScheduled ?? false,
            scheduledAt: booking.scheduledAt ?? null,
            bookedFor: booking.bookedFor ?? "SELF",
            bookedForName: booking.bookedForName || null,
            bookedForPhone: booking.bookedForPhone || null,
            bookingDuration: booking.bookingDuration ? toNumber(booking.bookingDuration) : null,
            distance: booking.actualDistance ? toNumber(booking.actualDistance) : (booking.estimatedDistance ? toNumber(booking.estimatedDistance) : null),
            estimatedDistance: resolvedEstimatedDistanceKm,
            estimatedDistanceKm: resolvedEstimatedDistanceKm,
            estimatedDuration: resolvedEstimatedDuration,
            estimatedDurationMin: resolvedEstimatedDuration,
            actualDistance: resolvedActualDistanceKm,
            actualDistanceKm: resolvedActualDistanceKm,
            actualDuration: resolvedActualDuration,
            actualDurationMin: resolvedActualDuration,
            appliedRewardCoins: Number(booking.appliedRewardCoins || 0),
            rewardDiscount: toNumber(booking.rewardDiscountAmount),
            rewardDiscountAmount: toNumber(booking.rewardDiscountAmount),
            isCancelable,
            startOtp: booking.startOtp || null,
            rideOtp: booking.startOtp || null,
        },
        serviceDetails: {
            ...serviceDetails,
            ...(resolvedEstimatedDistanceKm !== null && serviceDetails.estimatedDistanceKm === undefined ? { estimatedDistanceKm: resolvedEstimatedDistanceKm } : {}),
            ...(resolvedEstimatedDuration !== null && serviceDetails.estimatedDuration === undefined ? { estimatedDuration: resolvedEstimatedDuration } : {}),
            ...(isBookingCompleted ? {
                actualDistanceKm: resolvedActualDistanceKm,
                actualDurationMin: resolvedActualDuration,
            } : {}),
        },
        statusLogs: (booking.statusLogs || []).map((log) => ({
            status: log.status,
            title: log.title,
            description: log.description,
            source: log.source,
            createdAt: log.createdAt,
        })),
    };
};

export const bookingListItemFormatter = (booking) => {
    const riderName = booking.passenger?.user?.fullName
        || [booking.passenger?.firstName, booking.passenger?.lastName].filter(Boolean).join(" ")
        || booking.passenger?.passengerId
        || null;

    const driverName = booking.driver?.user?.fullName
        || [booking.driver?.firstName, booking.driver?.lastName].filter(Boolean).join(" ")
        || booking.driver?.driverId
        || null;

    return {
        bookingId: booking.bookingId,
        displayId: booking.displayId,
        rider: riderName,
        driver: driverName,
        route: [booking.pickupAddress, booking.dropAddress].filter(Boolean).join(" -> ") || booking.pickupAddress || "",
        type: booking.bookingType === "NORMAL" ? "LOCAL_RIDE" : booking.bookingType,
        fare: toRound2(booking.finalFare ?? booking.fare ?? 0),
        status: booking.status,
        scheduledAt: booking.scheduledAt,
        createdAt: booking.createdAt,
        paymentMethod: booking.paymentMethod || null,
        assigned: Boolean(booking.driverId),
        vehicle: booking.vehicle?.vehiclePlateNo || null,
    };
};

export const bookingCreateFormatter = (body) => {
    const common = body?.common || (body?.bookingType || body?.vehicleCategoryId || body?.pickupLocation ? body : {});
    const serviceDetails = body?.serviceDetails
        || body?.airportRideDetail
        || body?.rentalRideDetail
        || body?.outstationRideDetail
        || body?.parcelDetail
        || {};

    let bookingType = normalizeRequiredString(common.bookingType)?.toUpperCase();
    if (bookingType === "LOCAL_RIDE" || bookingType === "LOCAL") {
        bookingType = "NORMAL";
    }
    const pickupLocation = normalizeLocation(common.pickupLocation);
    const dropLocation = normalizeLocation(common.dropLocation);
    const scheduledAt = normalizeDate(common.scheduledAt);

    const advanceAmount = normalizeDecimal(common.advanceAmount ?? common.advancePaidAmount ?? body?.advanceAmount ?? body?.advancePaidAmount);
    const advancePaymentMethod = normalizeRequiredString(common.advancePaymentMethod ?? body?.advancePaymentMethod)?.toUpperCase();
    const advancePaymentStatus = normalizeRequiredString(common.advancePaymentStatus ?? body?.advancePaymentStatus)?.toUpperCase();

    const formattedPayload = {
        bookingType,
        vehicleCategoryId: normalizeRequiredString(common.vehicleCategoryId ?? body?.vehicleCategoryId),
        passengerId: normalizeNullableString(common.passengerId ?? body?.passengerId),
        driverId: normalizeNullableString(common.driverId ?? body?.driverId),
        bookingId: normalizeNullableString(common.bookingId ?? body?.bookingId),
        displayId: normalizeNullableString(common.displayId ?? body?.displayId),
        pickupLocation,
        dropLocation,
        paymentMethod: normalizeRequiredString(common.paymentMethod ?? body?.paymentMethod)?.toUpperCase() || "CASH",
        advanceAmount,
        advancePaidAmount: advanceAmount,
        advancePaymentMethod,
        advancePaymentStatus,
        discount: normalizeDecimal(common.discount ?? body?.discount),
        tipAmount: normalizeDecimal(common.tipAmount ?? body?.tipAmount),
        bookingDuration: normalizeDecimal(common.bookingDuration ?? body?.bookingDuration),
        driverAllowance: normalizeDecimal(common.driverAllowance ?? body?.driverAllowance),
        status: normalizeRequiredString(common.status ?? body?.status)?.toUpperCase(),
        isScheduled: normalizeBoolean(common.isScheduled ?? body?.isScheduled),
        scheduledAt,
        bookedFor: normalizeRequiredString(common.bookedFor ?? body?.bookedFor)?.toUpperCase(),
        bookedForName: normalizeNullableString(common.bookedForName ?? body?.bookedForName),
        bookedForPhone: normalizeNullableString(common.bookedForPhone ?? body?.bookedForPhone),
    };

    if (bookingType === "AIRPORT") {
        formattedPayload.airportRideDetail = serviceDetails;
    } else if (bookingType === "RENTAL") {
        formattedPayload.rentalRideDetail = serviceDetails;
    } else if (bookingType === "OUTSTATION") {
        formattedPayload.outstationRideDetail = serviceDetails;
    } else if (bookingType === "PARCEL") {
        formattedPayload.parcelDetail = serviceDetails;
    }

    return formattedPayload;
};

export const bookingUpdateFormatter = (body) => {
    const payload = {};

    if (body?.bookingId !== undefined) payload.bookingId = normalizeRequiredString(body.bookingId);
    if (body?.passengerId !== undefined) payload.passengerId = normalizeNullableString(body.passengerId);
    if (body?.driverId !== undefined) payload.driverId = normalizeNullableString(body.driverId);
    if (body?.vehicleCategoryId !== undefined) payload.vehicleCategoryId = normalizeRequiredString(body.vehicleCategoryId);
    if (body?.vehicleId !== undefined) payload.vehicleId = normalizeNullableString(body.vehicleId);
    if (body?.bookingType !== undefined) {
        let bType = normalizeRequiredString(body.bookingType)?.toUpperCase();
        payload.bookingType = (bType === "LOCAL_RIDE" || bType === "LOCAL") ? "NORMAL" : bType;
    }
    if (body?.pickupLocation !== undefined) payload.pickupLocation = normalizeLocation(body.pickupLocation);
    if (body?.dropLocation !== undefined) payload.dropLocation = normalizeLocation(body.dropLocation);
    if (body?.paymentMethod !== undefined) payload.paymentMethod = normalizeRequiredString(body.paymentMethod)?.toUpperCase();
    if (body?.fare !== undefined) payload.fare = normalizeDecimal(body.fare);
    if (body?.subtotal !== undefined) payload.subtotal = normalizeDecimal(body.subtotal);
    if (body?.finalFare !== undefined) payload.finalFare = normalizeDecimal(body.finalFare);
    if (body?.discount !== undefined) payload.discount = normalizeDecimal(body.discount);
    if (body?.tipAmount !== undefined) payload.tipAmount = normalizeDecimal(body.tipAmount);
    if (body?.bookingDuration !== undefined) payload.bookingDuration = normalizeDecimal(body.bookingDuration);
    if (body?.driverAllowance !== undefined) payload.driverAllowance = normalizeDecimal(body.driverAllowance);
    if (body?.status !== undefined) payload.status = normalizeRequiredString(body.status)?.toUpperCase();
    if (body?.isScheduled !== undefined) payload.isScheduled = normalizeBoolean(body.isScheduled);
    if (body?.scheduledAt !== undefined) payload.scheduledAt = normalizeDate(body.scheduledAt);
    if (body?.bookedFor !== undefined) payload.bookedFor = normalizeRequiredString(body.bookedFor)?.toUpperCase();
    if (body?.bookedForName !== undefined) payload.bookedForName = normalizeNullableString(body.bookedForName);
    if (body?.bookedForPhone !== undefined) payload.bookedForPhone = normalizeNullableString(body.bookedForPhone);
    if (body?.airportRideDetail !== undefined) payload.airportRideDetail = body.airportRideDetail;
    if (body?.rentalRideDetail !== undefined) payload.rentalRideDetail = body.rentalRideDetail;
    if (body?.outstationRideDetail !== undefined) payload.outstationRideDetail = body.outstationRideDetail;
    if (body?.parcelDetail !== undefined) payload.parcelDetail = body.parcelDetail;

    return payload;
};

export const bookingStatusActionFormatter = (body) => ({
    bookingId: normalizeRequiredString(body?.bookingId),
    status: normalizeRequiredString(body?.status)?.toUpperCase(),
    note: normalizeNullableString(body?.note),
});

export const bookingDriverActionFormatter = (body) => ({
    bookingId: normalizeRequiredString(body?.bookingId),
    driverId: normalizeRequiredString(body?.driverId),
    note: normalizeNullableString(body?.note),
});

export const bookingCancelFormatter = (body) => ({
    bookingId: normalizeRequiredString(body?.bookingId),
    cancellationReason: normalizeNullableString(body?.cancellationReason),
});

const buildTypeMeta = (booking) => {
    if (booking.bookingType === "AIRPORT" && booking.airportRideDetail) {
        return {
            airport: {
                tripType: booking.airportRideDetail.tripType,
                airportId: booking.airportRideDetail.airportId || null,
                airportName: booking.airportRideDetail.airportName || null,
                terminalId: booking.airportRideDetail.terminalId || null,
                terminal: booking.airportRideDetail.terminal || null,
                flightNumber: booking.airportRideDetail.flightNumber || null,
                scheduledDate: booking.airportRideDetail.scheduledDate,
                tipAmount: booking.airportRideDetail.tipAmount ?? 0,
                currentStage: booking.airportRideDetail.currentStage,
            },
        };
    }

    if (booking.bookingType === "RENTAL" && booking.rentalRideDetail) {
        return {
            rental: {
                packageName: booking.rentalRideDetail.packageName || null,
                packageHours: booking.rentalRideDetail.packageHours,
                packageKms: booking.rentalRideDetail.packageKms,
                scheduledDate: booking.rentalRideDetail.scheduledDate,
                isScheduledRide: booking.rentalRideDetail.isScheduledRide,
                packageFare: booking.rentalRideDetail.packageFare ?? 0,
                extraKmCharge: booking.rentalRideDetail.extraKmCharge ?? 0,
                extraMinuteCharge: booking.rentalRideDetail.extraMinuteCharge ?? 0,
                packageDescription: booking.rentalRideDetail.packageDescription || null,
                routeSummary: booking.rentalRideDetail.routeSummary || null,
                currentStage: booking.rentalRideDetail.currentStage,
            },
        };
    }

    if (booking.bookingType === "OUTSTATION" && booking.outstationRideDetail) {
        return {
            outstation: {
                tripMode: booking.outstationRideDetail.tripMode,
                originCityName: booking.outstationRideDetail.originCityName || null,
                destinationCityName: booking.outstationRideDetail.destinationCityName || null,
                departureDate: booking.outstationRideDetail.departureDate,
                estimatedDistanceKm: booking.outstationRideDetail.estimatedDistanceKm ?? 0,
                baseFare: booking.outstationRideDetail.baseFare ?? 0,
                nightCharge: booking.outstationRideDetail.nightCharge ?? 0,
                routeSummary: booking.outstationRideDetail.routeSummary || null,
                serviceNotes: booking.outstationRideDetail.serviceNotes || null,
                isPaused: booking.outstationRideDetail.isPaused,
                currentStage: booking.outstationRideDetail.currentStage,
            },
        };
    }

    if (booking.bookingType === "PARCEL" && booking.parcelDetail) {
        return {
            parcel: {
                senderName: booking.parcelDetail.senderName,
                senderPhone: booking.parcelDetail.senderPhone,
                receiverName: booking.parcelDetail.receiverName || null,
                receiverPhone: booking.parcelDetail.receiverPhone || null,
                pickupHouseNo: booking.parcelDetail.pickupHouseNo || null,
                dropHouseNo: booking.parcelDetail.dropHouseNo || null,
                useMyContact: booking.parcelDetail.useMyContact,
                parcelCategory: booking.parcelDetail.parcelCategory,
                parcelWeightText: booking.parcelDetail.parcelWeightText || null,
                actualWeight: booking.parcelDetail.actualWeight ?? null,
                parcelInstruction: booking.parcelDetail.parcelInstruction || null,
                parcelValue: booking.parcelDetail.parcelValue ?? 0,
                isFragile: booking.parcelDetail.isFragile,
                payAt: booking.parcelDetail.payAt,
                currentStage: booking.parcelDetail.currentStage,
            },
        };
    }

    return {};
};

export const bookingQueryTypes = {
    bookingTypes,
    rideStatuses,
};

