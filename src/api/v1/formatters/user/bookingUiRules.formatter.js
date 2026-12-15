const DRIVER_REVEAL_WINDOW_MS = 30 * 60 * 1000;

const scheduledStatuses = ['SCHEDULED', 'SCHEDULED_CONFIRMED'];
const activeTrackingStatuses = ['SEARCHING', 'WAITING', 'ACCEPTED', 'ARRIVED', 'IN_PROGRESS', 'RETURN_IN_PROGRESS'];
const pauseEligibleStatuses = ['IN_PROGRESS'];
export const cancellableStatuses = ['SEARCHING', 'WAITING', 'ACCEPTED', 'ARRIVED', 'SCHEDULED', 'SCHEDULED_CONFIRMED'];

export const resolveIsCancelable = (booking) => {
    if (!booking || !booking.status) return false;
    const status = String(booking.status || '').toUpperCase();
    if (!cancellableStatuses.includes(status)) {
        return false;
    }

    const bookingType = String(booking.bookingType || '').toUpperCase();

    if (bookingType === 'AIRPORT') {
        const airportStage = String(booking.airportRideDetail?.currentStage || '').toUpperCase();
        const cancellableAirportStages = [
            'BOOKED',
            'SCHEDULED',
            'SEARCHING_DRIVER',
            'DRIVER_ASSIGNED',
            'DRIVER_EN_ROUTE',
            'DRIVER_ARRIVED_PICKUP',
        ];
        if (airportStage && !cancellableAirportStages.includes(airportStage)) {
            return false;
        }
    } else if (bookingType === 'PARCEL') {
        const parcelStage = String(booking.parcelDetail?.currentStage || booking.parcelStage || '').toUpperCase();
        const cancellableParcelStages = [
            'BOOKED',
            'SCHEDULED',
            'SEARCHING_DRIVER',
            'DRIVER_ASSIGNED',
            'DRIVER_EN_ROUTE',
            'DRIVER_ARRIVED_PICKUP',
        ];
        if (parcelStage && !cancellableParcelStages.includes(parcelStage)) {
            return false;
        }
    } else if (bookingType === 'RENTAL') {
        const rentalStage = String(booking.rentalRideDetail?.currentStage || '').toUpperCase();
        const nonCancellableRentalStages = ['IN_PROGRESS', 'COMPLETED', 'CANCELLED', 'FAILED'];
        if (rentalStage && nonCancellableRentalStages.includes(rentalStage)) {
            return false;
        }
    } else if (bookingType === 'OUTSTATION') {
        const outstationStage = String(booking.outstationRideDetail?.currentStage || '').toUpperCase();
        const isPaused = Boolean(booking.outstationRideDetail?.isPaused);
        const nonCancellableOutstationStages = ['IN_PROGRESS', 'PAUSED', 'RETURN_IN_PROGRESS', 'COMPLETED', 'CANCELLED', 'FAILED'];
        if (isPaused || (outstationStage && nonCancellableOutstationStages.includes(outstationStage))) {
            return false;
        }
    }

    return true;
};

export const shouldShowScheduledDriverDetails = (booking) => {
    if (!booking?.scheduledAt) return true;
    if (!scheduledStatuses.includes(booking.status)) return true;

    const scheduledTime = new Date(booking.scheduledAt).getTime();
    const now = Date.now();
    return now >= (scheduledTime - DRIVER_REVEAL_WINDOW_MS) && now <= (scheduledTime + 60 * 60 * 1000);
};

export const bookingUiRulesFormatter = (booking) => {
    const showDriverDetails = shouldShowScheduledDriverDetails(booking);
    const isOutstation = booking?.bookingType === 'OUTSTATION';
    const isPaused = Boolean(booking?.outstationRideDetail?.isPaused);
    const isRoundTrip = Boolean(booking?.isRoundTrip);
    const hasDriver = Boolean(booking?.driverId || booking?.driver);
    const trackingEnabled =
        activeTrackingStatuses.includes(booking?.status) ||
        (scheduledStatuses.includes(booking?.status) && showDriverDetails && hasDriver);

    return {
        showDriverDetails,
        trackingEnabled: trackingEnabled && !isPaused,
        canPauseRide: isOutstation && pauseEligibleStatuses.includes(booking?.status) && !isPaused,
        canResumeRide: isOutstation && isPaused,
        canStartReturnTrip: isOutstation && isRoundTrip && booking?.status === 'IN_PROGRESS' && !isPaused,
        isPaused,
        isCancelable: resolveIsCancelable(booking),
        driverRevealAt: booking?.scheduledAt && scheduledStatuses.includes(booking?.status)
            ? new Date(new Date(booking.scheduledAt).getTime() - DRIVER_REVEAL_WINDOW_MS)
            : null,
    };
};

export const isBookingChatEligible = (booking) => {
    const activeChatStatuses = ['ACCEPTED', 'SCHEDULED_CONFIRMED', 'ARRIVED', 'IN_PROGRESS', 'RETURN_IN_PROGRESS'];
    return Boolean(booking?.driverId) && activeChatStatuses.includes(booking?.status);
};

export const bookingDriverResponseFormatter = (driver, booking) => {
    const uiRules = bookingUiRulesFormatter(booking);

    if (!driver || !uiRules.showDriverDetails) {
        return null;
    }

    const vehicle = driver.vehicle
        ? {
            ...driver.vehicle,
            modelName: driver.vehicle.modelName || driver.vehicle.vehicleModel || null,
            plateNumber: driver.vehicle.plateNumber || driver.vehicle.vehiclePlateNo || null,
        }
        : null;

    const canChat = isBookingChatEligible(booking);

    return {
        driverId: driver.driverId,
        displayName: [driver.firstName, driver.lastName].filter(Boolean).join(' ').trim() || driver.user?.fullName || null,
        firstName: driver.firstName,
        lastName: driver.lastName,
        profilePic: driver.profilePic,
        rating: driver.rating || 0,
        totalTrips: driver.totalTrips || 0,
        isNewDriver: Boolean(!driver.totalTrips || driver.totalTrips === 0),
        phoneNo: driver.user?.phoneNo || null,
        contactPhone: driver.user?.phoneNo || null,
        isOnline: driver.isOnline,
        latitude: driver.latitude ?? driver.locationLat ?? null,
        longitude: driver.longitude ?? driver.locationLong ?? null,
        canCall: Boolean(driver.user?.phoneNo),
        canChat,
        vehicle,
    };
};
