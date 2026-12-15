

import { z } from 'zod';
import prisma from '../../../config/db.js';
import { returnFormatter } from '../../../formatters/common.formatter.js';

import {
    createReviewFormatter,
    createSkippedReviewFormatter,
    bookingLookupFormatter,
    existingReviewLookupFormatter,
    reviewsByTargetFormatter,
    reviewResponseFormatter,
    reviewListResponseFormatter,
    ratingSummaryFormatter,
    driverRatingUpdateFormatter,
    passengerRatingUpdateFormatter,
} from '../../../formatters/user/ride/review.formatter.js';

import {
    validationFailedMessage,
    bookingIdRequiredMessage,
    bookingNotFoundMessage,
    reviewTargetNotSupportedMessage,
    rideNotCompletedMessage,
    targetNotFoundMessage,
    reviewAlreadySubmittedMessage,
    reviewSubmittedSuccessfullyMessage,
    reviewSkippedSuccessfullyMessage,
    failedToSubmitReviewMessage,
    failedToSkipReviewMessage,
    failedToFetchReviewsMessage,
    reviewsFetchedSuccessfullyMessage,
    unauthorizedReviewerMessage,
} from '../../../constants/commonMessage.constant.js';

const reviewTagEnumValues = [
    'CLEAN_CAR',
    'GOOD_MUSIC',
    'SAFE_DRIVING',
    'FRIENDLY',
    'ON_TIME',
    'COMFORTABLE',
    'PROFESSIONAL',
    'GREAT_ROUTE',
];

const submitReviewSchema = z.object({
    bookingId: z.string().min(1),
    targetType: z.enum(['DRIVER', 'PASSENGER', 'RIDE', 'VEHICLE', 'SERVICE']).optional().default('DRIVER'),
    rating: z.number().int().min(1).max(5),
    reviewTags: z.array(
        z.enum([
            'CLEAN_CAR',
            'GOOD_MUSIC',
            'SAFE_DRIVING',
            'FRIENDLY',
            'ON_TIME',
            'COMFORTABLE',
            'PROFESSIONAL',
            'GREAT_ROUTE',
        ]),
    ).optional().default([]),
    comment: z.string().max(1000).optional(),
});

const skipReviewSchema = z.object({
    bookingId: z.string().min(1),
    targetType: z.enum(['DRIVER', 'PASSENGER', 'RIDE', 'VEHICLE', 'SERVICE']).optional().default('DRIVER'),
});

const getReviewsSchema = z.object({
    targetId: z.string().min(1),
    targetType: z.enum(['DRIVER', 'PASSENGER', 'RIDE', 'VEHICLE', 'SERVICE']),
});

const resolveTargetFromBooking = (booking, targetType, reviewerId, reviewerRole) => {
    if (!booking) {
        return { error: bookingNotFoundMessage };
    }

    const isPassengerReviewer =
        booking.passenger?.passengerId === reviewerId || booking.passengerId === reviewerId;
    const isDriverReviewer =
        booking.driver?.driverId === reviewerId || booking.driverId === reviewerId;

    if (!isPassengerReviewer && !isDriverReviewer) {
        return { error: unauthorizedReviewerMessage };
    }

    if (targetType === 'DRIVER') {
        const driverId = booking.driver?.driverId || booking.driverId;
        if (!driverId) {
            return { error: targetNotFoundMessage };
        }
        return { targetId: driverId };
    }

    if (targetType === 'PASSENGER') {
        const passengerId = booking.passenger?.passengerId || booking.passengerId;
        if (!passengerId) {
            return { error: targetNotFoundMessage };
        }
        return { targetId: passengerId };
    }

    if (targetType === 'RIDE') {
        return { targetId: booking.bookingId };
    }

    return { error: reviewTargetNotSupportedMessage };
};

const recalculateTargetSummary = async (tx, targetId, targetType) => {
    if (targetType !== 'DRIVER' && targetType !== 'PASSENGER') {
        return;
    }

    const reviews = await tx.review.findMany({
        where: {
            targetId,
            targetType,
            isSkipped: false,
            status: 'SUBMITTED',
        },
        select: {
            rating: true,
            isSkipped: true,
            status: true,
        },
    });

    const summary = ratingSummaryFormatter(reviews);

    if (targetType === 'DRIVER') {
        const driverRatingData = driverRatingUpdateFormatter(summary);

        if (Object.keys(driverRatingData).length > 0) {
            await tx.driverProfile.update({
                where: { driverId: targetId },
                data: driverRatingData,
            });
        }
    }

    if (targetType === 'PASSENGER') {
        const passengerRatingData = passengerRatingUpdateFormatter(summary);

        if (Object.keys(passengerRatingData).length > 0) {
            await tx.passengerProfile.update({
                where: { passengerId: targetId },
                data: passengerRatingData,
            });
        }
    }
};

export const submitReviewHelper = async (user, body) => {
    try {
        const validationResult = submitReviewSchema.safeParse(body);

        if (!validationResult.success) {
            return returnFormatter(false, validationFailedMessage, validationResult.error.issues);
        }

        const { bookingId, targetType, rating, reviewTags, comment } = validationResult.data;

        const booking = await prisma.booking.findUnique(
            bookingLookupFormatter(bookingId),
        );

        if (!booking) {
            return returnFormatter(false, bookingNotFoundMessage, null);
        }

        if (booking.status !== 'COMPLETED') {
            return returnFormatter(false, rideNotCompletedMessage, null);
        }

        const targetResolution = resolveTargetFromBooking(
            booking,
            targetType,
            user.uid,
            user.userRole,
        );

        if (targetResolution.error) {
            return returnFormatter(false, targetResolution.error, null);
        }

        const { targetId } = targetResolution;

        const isPassenger =
            booking.passenger?.passengerId === user.uid ||
            booking.passengerId === user.uid ||
            targetType === 'DRIVER';

        const existingReview = await prisma.review.findFirst(
            existingReviewLookupFormatter({
                bookingId,
                reviewerId: user.uid,
                targetId,
                targetType,
            }),
        );

        if (existingReview) {
            // If the review was previously marked skipped, upgrade it to a submitted review with ratings!
            if (existingReview.isSkipped || existingReview.status === 'SKIPPED') {
                const updatedReview = await prisma.$transaction(async (tx) => {
                    const review = await tx.review.update({
                        where: { id: existingReview.id },
                        data: {
                            rating,
                            reviewTags,
                            comment: comment || null,
                            isSkipped: false,
                            status: 'SUBMITTED',
                        },
                    });

                    await tx.booking.update({
                        where: { bookingId },
                        data: isPassenger
                            ? {
                                  ratingByPassenger: rating,
                                  ratingByPassengerBoolean: true,
                                  feedbackByPassenger: comment || null,
                                  ...(booking.paymentMethod === 'CASH' && booking.paymentStatus === 'PAID'
                                      ? { cashCollectionStatus: 'SETTLED' }
                                      : {}),
                              }
                            : {
                                  ratingByDriver: rating,
                                  ratingByDriverBoolean: true,
                                  feedbackByDriver: comment || null,
                              },
                    });

                    await recalculateTargetSummary(tx, targetId, targetType);

                    return review;
                });

                return returnFormatter(
                    true,
                    reviewSubmittedSuccessfullyMessage,
                    reviewResponseFormatter(updatedReview),
                );
            }

            // Self-healing: ensure booking rating boolean is true so ride does not stay stuck in active list
            await prisma.booking.update({
                where: { bookingId },
                data: isPassenger
                    ? {
                          ratingByPassengerBoolean: true,
                          ...(booking.paymentMethod === 'CASH' && booking.paymentStatus === 'PAID'
                              ? { cashCollectionStatus: 'SETTLED' }
                              : {}),
                      }
                    : { ratingByDriverBoolean: true },
            }).catch(() => null);

            return returnFormatter(false, reviewAlreadySubmittedMessage, null);
        }

        const createdReview = await prisma.$transaction(async (tx) => {
            const review = await tx.review.create({
                data: createReviewFormatter({
                    bookingId,
                    reviewerId: user.uid,
                    reviewerRole: user.userRole,
                    targetId,
                    targetType,
                    rating,
                    reviewTags,
                    comment,
                }),
            });

            await tx.booking.update({
                where: { bookingId },
                data: isPassenger
                    ? {
                          ratingByPassenger: rating,
                          ratingByPassengerBoolean: true,
                          feedbackByPassenger: comment || null,
                          ...(booking.paymentMethod === 'CASH' && booking.paymentStatus === 'PAID'
                              ? { cashCollectionStatus: 'SETTLED' }
                              : {}),
                      }
                    : {
                          ratingByDriver: rating,
                          ratingByDriverBoolean: true,
                          feedbackByDriver: comment || null,
                      },
            });

            await recalculateTargetSummary(tx, targetId, targetType);

            return review;
        });

        return returnFormatter(
            true,
            reviewSubmittedSuccessfullyMessage,
            reviewResponseFormatter(createdReview),
        );
    } catch (error) {
        console.error('submitReviewHelper error :', error);
        return returnFormatter(false, failedToSubmitReviewMessage, error);
    }
};

export const skipReviewHelper = async (user, body) => {
    try {
        const validationResult = skipReviewSchema.safeParse(body);

        if (!validationResult.success) {
            return returnFormatter(false, validationFailedMessage, validationResult.error.issues);
        }

        const { bookingId, targetType } = validationResult.data;

        const booking = await prisma.booking.findUnique(
            bookingLookupFormatter(bookingId),
        );

        if (!booking) {
            return returnFormatter(false, bookingNotFoundMessage, null);
        }

        if (booking.status !== 'COMPLETED') {
            return returnFormatter(false, rideNotCompletedMessage, null);
        }

        const targetResolution = resolveTargetFromBooking(
            booking,
            targetType,
            user.uid,
            user.userRole,
        );

        if (targetResolution.error) {
            return returnFormatter(false, targetResolution.error, null);
        }

        const { targetId } = targetResolution;

        const isPassenger =
            booking.passenger?.passengerId === user.uid ||
            booking.passengerId === user.uid ||
            targetType === 'DRIVER';

        const existingReview = await prisma.review.findFirst(
            existingReviewLookupFormatter({
                bookingId,
                reviewerId: user.uid,
                targetId,
                targetType,
            }),
        );

        if (existingReview) {
            // Self-healing: if review was already skipped or submitted, ensure booking flag is updated
            await prisma.booking.update({
                where: { bookingId },
                data: isPassenger
                    ? {
                          ratingByPassengerBoolean: true,
                          ...(booking.paymentMethod === 'CASH' && booking.paymentStatus === 'PAID'
                              ? { cashCollectionStatus: 'SETTLED' }
                              : {}),
                      }
                    : { ratingByDriverBoolean: true },
            }).catch(() => null);

            return returnFormatter(true, reviewSkippedSuccessfullyMessage, null);
        }

        await prisma.$transaction(async (tx) => {
            await tx.review.create({
                data: createSkippedReviewFormatter({
                    bookingId,
                    reviewerId: user.uid,
                    reviewerRole: user.userRole,
                    targetId,
                    targetType,
                }),
            });

            await tx.booking.update({
                where: { bookingId },
                data: isPassenger
                    ? {
                          ratingByPassengerBoolean: true,
                          ...(booking.paymentMethod === 'CASH' && booking.paymentStatus === 'PAID'
                              ? { cashCollectionStatus: 'SETTLED' }
                              : {}),
                      }
                    : { ratingByDriverBoolean: true },
            });
        });

        return returnFormatter(true, reviewSkippedSuccessfullyMessage, null);
    } catch (error) {
        console.error('skipReviewHelper error :', error);
        return returnFormatter(false, failedToSkipReviewMessage, error);
    }
};

export const getReviewsByTargetHelper = async (params) => {
    try {
        const validationResult = getReviewsSchema.safeParse(params);

        if (!validationResult.success) {
            return returnFormatter(false, validationFailedMessage, validationResult.error.issues);
        }

        const { targetId, targetType } = validationResult.data;

        const reviews = await prisma.review.findMany(
            reviewsByTargetFormatter({ targetId, targetType }),
        );

        return returnFormatter(
            true,
            reviewsFetchedSuccessfullyMessage,
            reviewListResponseFormatter(reviews),
        );
    } catch (error) {
        console.error('getReviewsByTargetHelper error :', error);
        return returnFormatter(false, failedToFetchReviewsMessage, error);
    }
};


