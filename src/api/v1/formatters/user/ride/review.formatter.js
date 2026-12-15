



export const createReviewFormatter = ({
    bookingId,
    reviewerId,
    reviewerRole,
    targetId,
    targetType,
    rating,
    reviewTags,
    comment,
}) => ({
    bookingId,
    reviewerId,
    reviewerRole,
    targetId,
    targetType,
    rating,
    reviewTags,
    comment: comment || null,
    isSkipped: false,
    status: 'SUBMITTED',
});

export const createSkippedReviewFormatter = ({
    bookingId,
    reviewerId,
    reviewerRole,
    targetId,
    targetType,
}) => ({
    bookingId,
    reviewerId,
    reviewerRole,
    targetId,
    targetType,
    rating: null,
    reviewTags: [],
    comment: null,
    isSkipped: true,
    status: 'SKIPPED',
});

export const bookingLookupFormatter = (bookingId) => ({
    where: { bookingId: bookingId },
    include: {
        passenger: true,
        driver: true,
    },
});

export const existingReviewLookupFormatter = ({
    bookingId,
    reviewerId,
    targetId,
    targetType,
}) => ({
    where: {
        bookingId,
        reviewerId,
        targetId,
        targetType,
    },
});

export const reviewsByTargetFormatter = ({ targetId, targetType }) => ({
    where: {
        targetId,
        targetType,
        isSkipped: false,
        status: 'SUBMITTED',
    },
    orderBy: {
        createdAt: 'desc',
    },
});

export const reviewResponseFormatter = (review) => ({
    id: review.id,
    bookingId: review.bookingId,
    reviewerId: review.reviewerId,
    reviewerRole: review.reviewerRole,
    targetId: review.targetId,
    targetType: review.targetType,
    rating: review.rating,
    reviewTags: review.reviewTags,
    comment: review.comment,
    isSkipped: review.isSkipped,
    status: review.status,
    createdAt: review.createdAt,
});

export const reviewListResponseFormatter = (reviews) =>
    reviews.map((review) => reviewResponseFormatter(review));

export const ratingSummaryFormatter = (reviews) => {
    const validReviews = reviews.filter(
        (item) => !item.isSkipped && item.status === 'SUBMITTED' && item.rating > 0,
    );

    const totalRatings = validReviews.length;
    const averageRating =
        totalRatings > 0
            ? Number(
                  (
                      validReviews.reduce((sum, item) => sum + item.rating, 0) / totalRatings
                  ).toFixed(2),
              )
            : 0;

    return {
        averageRating,
        totalRatings,
    };
};

export const driverRatingUpdateFormatter = ({ averageRating, totalRatings }) => ({
});

export const passengerRatingUpdateFormatter = ({ averageRating, totalRatings }) => ({
});

