export const buildBookingCancellationPayload = ({
    bookingId,
    bookingType,
    status,
    canceledBy,
    cancellationReason,
    cancelledAt = null,
    extra = {},
}) => ({
    bookingId,
    bookingType,
    status,
    cancellation: {
        canceledBy: canceledBy || 'NOT_CANCELED',
        cancellationReason: cancellationReason || null,
        cancelledAt,
    },
    ...extra,
});
