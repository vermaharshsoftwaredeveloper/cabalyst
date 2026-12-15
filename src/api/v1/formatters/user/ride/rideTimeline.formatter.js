
import { toRound2 } from '../../../utils/currency.js';
import {
    bookingDriverResponseFormatter,
    bookingUiRulesFormatter,
    resolveIsCancelable,
} from '../bookingUiRules.formatter.js';

const TIMELINE_TITLE_BY_STATUS = {
    BOOKED: 'Ride booked',
    SEARCHING: 'Ride search started',
    WAITING: 'Awaiting driver response',
    ACCEPTED: 'Driver assigned',
    SCHEDULED: 'Ride scheduled',
    SCHEDULED_CONFIRMED: 'Driver assigned',
    ARRIVED: 'Driver arrived',
    IN_PROGRESS: 'Trip started',
    RETURN_IN_PROGRESS: 'Return trip started',
    COMPLETED: 'Trip completed',
    CANCELED: 'Ride cancelled',
    CANCELLED: 'Ride cancelled',
    PAUSED: 'Ride paused',
};

const normalizeTimelineSource = (source) => {
    if (!source) return 'SYSTEM';
    if (source === 'USER') return 'PASSENGER';
    return source;
};

export const normalizeBookingTimelineEntry = (item = {}) => {
    const normalizedSource = normalizeTimelineSource(item.source || item.updatedByType);
    const description = item.description || item.note || null;
    const status = item.status || null;

    return {
        id: item.id,
        bookingId: item.bookingId,
        status,
        title: item.title || TIMELINE_TITLE_BY_STATUS[status] || 'Booking updated',
        description,
        source: normalizedSource,
        createdAt: item.createdAt,
    };
};

export const bookingTimelineFormatter = (bookingId) => ({
    where: {
        bookingId,
    },
    orderBy: {
        createdAt: 'asc',
    },
});

export const bookingTimelineResponseFormatter = (logs = []) =>
    logs.map((item) => normalizeBookingTimelineEntry(item));

export const bookingActivityResponseFormatter = (booking) => ({
    ...bookingUiRulesFormatter(booking),
    bookingId: booking.bookingId,
    displayId: booking.displayId,
    serviceType: booking.serviceType || 'RIDE',
    bookingType: booking.bookingType,
    status: booking.status,
    statusLabel: booking.status?.replaceAll('_', ' '),
    pickupAddress: booking.pickupAddress,
    dropAddress: booking.dropAddress,
    finalFare: toRound2(booking.finalFare),
    paymentMethod: booking.paymentMethod,
    paymentStatus: booking.paymentStatus,
    scheduledAt: booking.scheduledAt,
    createdAt: booking.createdAt,
    updatedAt: booking.updatedAt,
    vehicleCategory: booking.vehicleCategory
        ? {
            id: booking.vehicleCategory.id,
            name: booking.vehicleCategory.name,
            icon: booking.vehicleCategory.icon,
        }
        : null,
    driver: bookingDriverResponseFormatter(booking.driver, booking),
    canCancel: resolveIsCancelable(booking),
    canReview: booking.status === 'COMPLETED',
    canTip: booking.status === 'COMPLETED',
    canTrack: bookingUiRulesFormatter(booking).trackingEnabled,
});

export const bookingActivityListResponseFormatter = (bookings = []) =>
    bookings.map((booking) => bookingActivityResponseFormatter(booking));

export const reviewEligibilityResponseFormatter = (booking) => ({
    bookingId: booking.bookingId,
    status: booking.status,
    canReview: booking.status === 'COMPLETED',
    canTip: booking.status === 'COMPLETED',
    alreadyReviewed: Boolean(booking.reviews && booking.reviews.length),
});

