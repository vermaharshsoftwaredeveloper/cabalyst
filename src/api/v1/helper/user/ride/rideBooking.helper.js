import crypto from 'crypto';
import { z } from 'zod';
import prisma from '../../../config/db.js';
import { Role } from '@prisma/client';
import { returnFormatter } from '../../../formatters/common.formatter.js';
import { sendPushNotification } from '../../../services/pushNotification.service.js';
import { getReverseGeocode } from '../../../utils/geospatial.js';
import { generateUniqueBookingDisplayId } from '../../../utils/displayId.util.js';
import { toRound2 } from '../../../utils/currency.js';
import { getExpiryLookupThreshold, isExpiryDateExpired } from '../../../utils/dateRange.util.js';
import {
    calculatePromoDiscount,
    promoDecimalTwo,
    promoToNumber,
    validatePromoApplicability,
} from '../../../utils/promoCode.js';
import {
    applyRewardRedemptionToBooking,
    markRewardRedemptionAppliedForBooking,
    releaseRewardRedemptionForBooking,
} from '../../common/reward/reward.helper.js';

import { createBookingStatusLogHelper } from './rideTimeline.helper.js';

import {
    createBookingFormatter,
    bookingDetailsFormatter,
    bookingHistoryFormatter,
    activeBookingFormatter,
    cancelBookingFormatter,
    bookingResponseFormatter,
    bookingListResponseFormatter,
} from '../../../formatters/user/ride/rideBooking.formatter.js';
import { bookingUiRulesFormatter } from '../../../formatters/user/bookingUiRules.formatter.js';
import { dispatchBookingToDrivers } from '../../common/dispatch/bookingDispatch.helper.js';
import { syncDriverAvailability } from '../../common/dispatch/driverMatcher.helper.js';
import { closeOpenBookingRequests } from '../../common/dispatch/bookingRequestState.helper.js';
import { buildBookingCancellationPayload } from '../../common/bookingCancellation.helper.js';
import realtimeService from '../../../services/realtime.service.js';
import { assertPaymentMethodEnabled, isPlatformFeatureEnabled } from '../../common/platformFeature.helper.js';
import {
    getRevenueSettlementSnapshot,
    settleBookingCommission,
} from '../../common/settlement/platformSettlement.helper.js';

import {
    rideBookedSuccessfullyMessage,
    activeBookingFetchedSuccessfullyMessage,
    bookingDetailsFetchedSuccessfullyMessage,
    bookingStatusFetchedSuccessfullyMessage,
    bookingCancelledSuccessfullyMessage,
    bookingHistoryFetchedSuccessfullyMessage,
    bookingNotFoundMessage,
    activeBookingNotFoundMessage,
    invalidBookingPayloadMessage,
    passengerProfileNotFoundMessage,
    invalidBookingStatusMessage,
    bookingCreationFailedMessage,
    bookingCancellationFailedMessage,
    bookingFetchFailedMessage,
    bookingHistoryFetchFailedMessage,
    bookingIdRequiredMessage,
    scheduledRideFetchedSuccessfullyMessage,
    scheduledRideFetchFailedMessage,
    driverRatedSuccessfullyMessage,
    ratingSkippedSuccessfullyMessage,
    ratingFailedMessage,
    promoCodeAppliedSuccessfullyMessage,
    promoCodeInvalidMessage,
    promoCodeExpiredMessage,
    promoCodeLocationMismatchMessage,
    driverLocationFetchedSuccessfullyMessage,
    driverLocationFetchFailedMessage,
    paymentInitiatedSuccessfullyMessage,
    paymentInitiationFailedMessage,
    promoRemovedSuccessfullyMessage,
    promoRemoveFailedMessage,
    rewardAppliedSuccessfullyMessage,
    rewardApplyFailedMessage,
    rewardRemovedSuccessfullyMessage,
    rewardRemoveFailedMessage,
    serviceCurrentlyDisabledMessage,
    bookingFeatureDisabledMessage,
    promoCodeDisabledMessage,
    paymentMethodDisabledMessage,
    pricingNotConfiguredMessage,
} from '../../../constants/userMessage.constant.js';

const resolveUserId = (user) => user?.uid ?? null;

const bookRideSchema = z.object({
    pickupAddress: z.string().min(1),
    pickupLat: z.number(),
    pickupLng: z.number(),
    dropAddress: z.string().min(1),
    dropLat: z.number(),
    dropLng: z.number(),
    vehicleCategoryId: z.string().min(1),
    paymentMethod: z.enum(['CASH', 'ONLINE', 'CASHFREE', 'WALLET', 'CARD', 'UPI']).default('CASH'),
    finalFare: z.number().nonnegative(),
    subtotal: z.number().nonnegative().default(0),
    discount: z.number().nonnegative().default(0),
    promoCode: z.string().optional(),
    promoCodeId: z.string().optional(),
    tipAmount: z.number().nonnegative().default(0),
    bookedFor: z.enum(['SELF', 'OTHER']).default('SELF'),
    bookedForName: z.string().optional(),
    bookedForPhone: z.string().optional(),
    scheduledAt: z.string().datetime().optional(),
    pricingRuleId: z.string().optional(),
    pricingScope: z.string().optional(),
    pricingVersion: z.coerce.number().int().optional(),
    pricingSnapshot: z.any().optional(),
    fareBreakdownSnapshot: z.any().optional(),
    estimatedDistance: z.coerce.number().optional(),
    bookingDuration: z.coerce.number().optional(),
    taxPercentage: z.coerce.number().optional(),
    taxAmount: z.coerce.number().optional(),
    skipDispatch: z.boolean().optional(),
    stops: z.array(z.object({
        address: z.string().min(1),
        latitude: z.coerce.number(),
        longitude: z.coerce.number(),
        order: z.coerce.number().optional(),
        stopOrder: z.coerce.number().optional(),
        stopId: z.string().optional(),
    })).max(3).optional().default([]),
});

const generateBookingId = () => `BK${Date.now()}`;

const ratingSchema = z.object({
    bookingId: z.string().min(1),
    rating: z.number().int().min(1).max(5),
    feedback: z.string().trim().max(500).optional(),
});

const applyPromoSchema = z.object({
    bookingId: z.string().min(1),
    promoCode: z.string().optional(),
    promoCodeId: z.string().optional(),
}).refine((data) => data.promoCode || data.promoCodeId, {
    message: 'promoCode or promoCodeId is required',
});

const onlinePaySchema = z.object({
    bookingId: z.string().min(1),
    paymentMethod: z.enum(['ONLINE', 'CASHFREE', 'CARD', 'UPI', 'WALLET']).optional(),
    paymentTransactionId: z.string().trim().min(1).optional(),
});

const removePromoSchema = z.object({
    bookingId: z.string().min(1),
});
const applyRewardSchema = z.object({
    bookingId: z.string().min(1),
    coins: z.coerce.number().int().positive(),
});
const removeRewardSchema = z.object({
    bookingId: z.string().min(1),
});
const DRIVER_RELEASE_ON_PASSENGER_CANCEL_STATUSES = ['ACCEPTED', 'SCHEDULED_CONFIRMED', 'ARRIVED'];
const LOCAL_RIDE_SCHEDULED_TITLE = 'Ride scheduled';
const LOCAL_RIDE_SCHEDULED_DESCRIPTION = 'Your ride has been scheduled successfully.';
const LOCAL_RIDE_SEARCH_STARTED_TITLE = 'Ride search started';
const LOCAL_RIDE_SEARCH_STARTED_DESCRIPTION = 'We are searching for a nearby driver.';
const LOCAL_RIDE_CANCELLED_TITLE = 'Ride cancelled';
const LOCAL_RIDE_CANCELLED_DESCRIPTION = 'Ride cancelled by passenger.';

const getStateIdFromPickup = async (pickupLat, pickupLng) => {
    const reverseGeo = await getReverseGeocode(pickupLat, pickupLng);

    if (!reverseGeo?.stateName) {
        return null;
    }

    const state = await prisma.state.findFirst({
        where: {
            name: {
                equals: reverseGeo.stateName,
                mode: 'insensitive',
            },
        },
    });

    return state?.id || null;
};

export const resolveRidePromoFareData = async ({
    userId = null,
    promoCode = null,
    promoCodeId = null,
    merchantId = null,
    stateId = null,
    cityId = null,
    subtotal = 0,
    tipAmount = 0,
}) => {
    const promoIdentifier = promoCode || promoCodeId;
    if (!promoIdentifier) {
        return {
            promoCodeId: null,
            discount: 0,
            finalFare: promoDecimalTwo(Number(subtotal || 0) + Number(tipAmount || 0)),
            promo: null,
            passengerUsageCount: 0,
        };
    }

    const promoExpiryThreshold = getExpiryLookupThreshold();
    const promo = await prisma.promoCode.findFirst({
        where: {
            ...(merchantId ? { merchantId } : {}),
            isEnabled: true,
            expiryDate: { gte: promoExpiryThreshold },
            OR: [
                { id: promoIdentifier },
                { code: { equals: promoIdentifier, mode: 'insensitive' } },
            ],
        },
        include: {
            _count: {
                select: {
                    usages: true,
                },
            },
        },
    });

    if (!promo) {
        const rawCouponRecord = await prisma.coupon.findFirst({
            where: {
                ...(merchantId ? { merchantId } : {}),
                isUsed: false,
                expiryDate: { gte: promoExpiryThreshold },
                OR: [
                    { id: promoIdentifier },
                    { couponCode: { equals: promoIdentifier, mode: 'insensitive' } },
                ],
                ...(userId ? { passengerId: userId } : {}),
            },
        });
        const couponRecord = rawCouponRecord && !isExpiryDateExpired(rawCouponRecord.expiryDate) ? rawCouponRecord : null;

        if (couponRecord) {
            const baseAmount = Number(subtotal || 0);
            const discount = promoDecimalTwo(Math.min(baseAmount, promoToNumber(couponRecord.discountValue)));
            const finalFare = promoDecimalTwo(Math.max(0, baseAmount + Number(tipAmount || 0) - discount));
            return {
                couponId: couponRecord.id,
                coupon: couponRecord,
                promoCodeId: null,
                discount,
                finalFare,
                promo: null,
                isCoupon: true,
                passengerUsageCount: 0,
            };
        }

        return { errorMessage: promoCodeInvalidMessage };
    }

    const localServiceType = await prisma.serviceTypeMaster.findFirst({
        where: {
            code: 'LOCAL',
            isActive: true,
        },
        select: {
            id: true,
        },
    });

    const passengerUsageCount = userId
        ? await prisma.adminPromoUsage.count({
            where: {
                promoCodeId: promo.id,
                passengerId: userId,
            },
        })
        : 0;

    const applicability = validatePromoApplicability({
        promoCode: promo,
        serviceTypeId: localServiceType?.id || promo.serviceTypeId,
        bookingStateId: stateId,
        bookingCityId: cityId,
        orderAmount: Number(subtotal || 0),
        usedCount: promo._count?.usages || 0,
        usedByPassengerCount: passengerUsageCount,
    });

    if (!applicability.valid) {
        const message = applicability.message === 'Promo code is not valid for this location.'
            ? promoCodeLocationMismatchMessage
            : applicability.message;

        if (message === 'Promo code expired.') {
            return { errorMessage: promoCodeExpiredMessage };
        }

        return { errorMessage: message || promoCodeInvalidMessage };
    }

    const baseAmount = Number(subtotal || 0);
    const discount = calculatePromoDiscount({
        promoCode: promo,
        amount: baseAmount,
    });
    const finalFare = promoDecimalTwo(Math.max(0, baseAmount + Number(tipAmount || 0) - discount));

    return {
        promoCodeId: promo.id,
        discount,
        finalFare,
        promo,
        passengerUsageCount,
    };
};

export const bookRideHelper = async (user, body) => {
    try {
        const userId = resolveUserId(user);
        const validation = bookRideSchema.safeParse(body);

        if (!validation.success) {
            return returnFormatter(false, invalidBookingPayloadMessage, validation.error.issues);
        }

        const passengerProfile = await prisma.passengerProfile.findUnique({
            where: { passengerId: userId },
        });

        if (!passengerProfile) {
            return returnFormatter(false, passengerProfileNotFoundMessage, null);
        }

        const payload = validation.data;
        if (payload.pricingRuleId) {
            const pricingRule = await prisma.pricingRule.findFirst({
                where: {
                    pricingRuleId: payload.pricingRuleId,
                    merchantId: user?.merchantId || null,
                    isActive: true,
                },
                select: {
                    pricingRuleId: true,
                    pricingConfig: true,
                },
            });

            if (!pricingRule) {
                return returnFormatter(false, pricingNotConfiguredMessage, null);
            }

            const maxKmLimit = pricingRule.pricingConfig?.maxKmLimit !== undefined && pricingRule.pricingConfig?.maxKmLimit !== null
                ? Number(pricingRule.pricingConfig.maxKmLimit)
                : null;

            const estDistance = Number(payload.estimatedDistance || 0);
            if (maxKmLimit !== null && !Number.isNaN(maxKmLimit) && maxKmLimit > 0 && estDistance >= maxKmLimit) {
                return returnFormatter(
                    false,
                    `Local ride booking must be under ${maxKmLimit} km. Your trip distance is ${toRound2(estDistance)} km.`,
                    { distance: estDistance, maxKmLimit }
                );
            }
        }

        const localRideEnabled = await isPlatformFeatureEnabled('service.local_rides', true);
        if (!localRideEnabled) {
            return returnFormatter(false, serviceCurrentlyDisabledMessage, null);
        }

        // if (payload.scheduledAt) {
        //     const scheduledRideEnabled = await isPlatformFeatureEnabled('booking.book_for_later', false);
        //     if (!scheduledRideEnabled) {
        //         return returnFormatter(false, bookingFeatureDisabledMessage, null);
        //     }
        // }

        if (payload.bookedFor === 'OTHER') {
            const bookForSomeoneElseEnabled = await isPlatformFeatureEnabled('booking.book_for_someone_else', false);
            if (!bookForSomeoneElseEnabled) {
                return returnFormatter(false, bookingFeatureDisabledMessage, null);
            }
        }

        const paymentGate = await assertPaymentMethodEnabled(payload.paymentMethod, paymentMethodDisabledMessage);
        if (!paymentGate.status) {
            return paymentGate;
        }

        let vehicleCategory = await prisma.vehicleCategory.findFirst({
            where: {
                id: payload.vehicleCategoryId,
                isActive: true,
            },
        });

        let effectiveVehicleCategoryId = payload.vehicleCategoryId;

        if (!vehicleCategory) {
            const masterCategory = await prisma.vehicleCategoryMaster.findUnique({
                where: { id: payload.vehicleCategoryId },
            });

            if (masterCategory) {
                let legacyMatch = await prisma.vehicleCategory.findFirst({
                    where: {
                        name: { equals: masterCategory.name, mode: 'insensitive' },
                        isActive: true,
                    },
                });

                if (!legacyMatch) {
                    try {
                        legacyMatch = await prisma.vehicleCategory.create({
                            data: {
                                name: masterCategory.name,
                                superType: masterCategory.vehicleType === 'TWO_WHEELER' ? 'BIKE' : (masterCategory.vehicleType === 'THREE_WHEELER' ? 'AUTO' : 'CAR'),
                                isActive: true,
                            },
                        });
                    } catch (err) {
                        console.error('Failed to auto-create legacy vehicle category:', err);
                    }
                }

                vehicleCategory = masterCategory;
                if (legacyMatch) {
                    effectiveVehicleCategoryId = legacyMatch.id;
                }
            }
        }

        if (!vehicleCategory) {
            return returnFormatter(false, bookingNotFoundMessage, 'Vehicle category not found');
        }

        const stateId = await getStateIdFromPickup(payload.pickupLat, payload.pickupLng);
        const promoFareData = await resolveRidePromoFareData({
            userId,
            promoCode: payload.promoCode || payload.promoCodeId || null,
            promoCodeId: payload.promoCodeId || payload.promoCode || null,
            merchantId: user?.merchantId || null,
            stateId,
            cityId: null,
            subtotal: payload.subtotal || payload.finalFare || 0,
            tipAmount: payload.tipAmount || 0,
        });

        if (promoFareData.errorMessage) {
            return returnFormatter(false, promoFareData.errorMessage, null);
        }

        const effectiveSubtotal = toRound2(payload.subtotal || payload.finalFare || 0);
        const effectiveDiscount = promoFareData.discount;
        const effectiveFinalFare = promoFareData.finalFare;
        const effectivePromoCodeId = promoFareData.promoCodeId;

        const revenueSnapshot = await getRevenueSettlementSnapshot(prisma);
        const pricingSnapshot = payload.pricingSnapshot && typeof payload.pricingSnapshot === 'object'
            ? { ...payload.pricingSnapshot, merchantId: user?.merchantId || null, revenue: revenueSnapshot }
            : { merchantId: user?.merchantId || null, revenue: revenueSnapshot };

        const validStops = Array.isArray(payload.stops)
            ? payload.stops
                .filter((s) => s && s.latitude && s.longitude)
                .map((s, idx) => ({
                    stopOrder: Number(s.stopOrder || s.order || idx + 1),
                    address: s.address || `Stop ${idx + 1}`,
                    latitude: Number(s.latitude),
                    longitude: Number(s.longitude),
                    status: 'PENDING',
                }))
                .sort((a, b) => a.stopOrder - b.stopOrder)
                .slice(0, 3)
            : [];

        const bookingData = createBookingFormatter({
            bookingId: generateBookingId(),
            displayId: await generateUniqueBookingDisplayId('LOCAL_RIDE', prisma),
            passengerId: userId,
            merchantId: user?.merchantId || null,
            vehicleCategoryId: effectiveVehicleCategoryId,
            pickupAddress: payload.pickupAddress,
            pickupLat: payload.pickupLat,
            pickupLng: payload.pickupLng,
            dropAddress: payload.dropAddress,
            dropLat: payload.dropLat,
            dropLng: payload.dropLng,
            stateId,
            paymentMethod: payload.paymentMethod,
            subtotal: effectiveSubtotal,
            finalFare: effectiveFinalFare,
            discount: effectiveDiscount,
            promoCodeId: effectivePromoCodeId,
            tipAmount: payload.tipAmount,
            bookedFor: payload.bookedFor,
            bookedForName: payload.bookedForName,
            bookedForPhone: payload.bookedForPhone,
            scheduledAt: payload.scheduledAt ? new Date(payload.scheduledAt) : null,
            pricingRuleId: payload.pricingRuleId || null,
            pricingScope: payload.pricingScope || null,
            pricingVersion: payload.pricingVersion ?? null,
            pricingSnapshot,
            fareBreakdownSnapshot: payload.fareBreakdownSnapshot || null,
            advancePaymentStatus: payload.advancePaymentStatus || null,
            estimatedDistance: payload.estimatedDistance,
            bookingDuration: payload.bookingDuration,
            taxPercentage: payload.taxPercentage,
            taxAmount: payload.taxAmount,
        });

        if (validStops.length > 0) {
            bookingData.stops = {
                create: validStops,
            };
        }

        const booking = await prisma.booking.create({
            data: bookingData,
            include: {
                driver: true,
                vehicleCategory: true,
                promoCode: true,
                stops: {
                    orderBy: { stopOrder: 'asc' },
                },
            },
        });

        if (promoFareData.couponId) {
            await prisma.coupon.update({
                where: { id: promoFareData.couponId },
                data: { isUsed: true, usedAt: new Date() },
            }).catch((err) => console.error('coupon update error in bookRideHelper:', err));
        } else if (effectivePromoCodeId && userId) {
            await prisma.adminPromoUsage.upsert({
                where: { bookingId: booking.bookingId },
                create: {
                    promoCodeId: effectivePromoCodeId,
                    passengerId: userId,
                    bookingId: booking.bookingId,
                    discountAmount: effectiveDiscount,
                },
                update: {
                    promoCodeId: effectivePromoCodeId,
                    passengerId: userId,
                    discountAmount: effectiveDiscount,
                    usedAt: new Date(),
                },
            }).catch((err) => console.error('adminPromoUsage upsert error in bookRideHelper:', err));
        }

        await createBookingStatusLogHelper({
            bookingId: booking.bookingId,
            status: booking.status,
            title: payload.scheduledAt ? LOCAL_RIDE_SCHEDULED_TITLE : LOCAL_RIDE_SEARCH_STARTED_TITLE,
            description: payload.scheduledAt
                ? LOCAL_RIDE_SCHEDULED_DESCRIPTION
                : LOCAL_RIDE_SEARCH_STARTED_DESCRIPTION,
            source: 'PASSENGER',
        });

        if (!payload.skipDispatch && booking.status !== 'PAYMENT_REQUIRED') {
            await dispatchBookingToDrivers(booking.bookingId);
        }

        return returnFormatter(true, rideBookedSuccessfullyMessage, bookingResponseFormatter(booking));
    } catch (error) {
        console.error('bookRideHelper error:', error);
        return returnFormatter(false, bookingCreationFailedMessage, error);
    }
};

export const getActiveBookingHelper = async (user) => {
    try {
        const userId = resolveUserId(user);
        const booking = await prisma.booking.findFirst(
            activeBookingFormatter(userId, user?.merchantId),
        );

        if (!booking) {
            return returnFormatter(false, activeBookingNotFoundMessage, null);
        }

        return returnFormatter(true, activeBookingFetchedSuccessfullyMessage, bookingResponseFormatter(booking));
    } catch (error) {
        console.error('getActiveBookingHelper error:', error);
        return returnFormatter(false, bookingFetchFailedMessage, error);
    }
};

export const getBookingDetailsHelper = async (user, bookingId, merchantId = null) => {
    try {
        const userId = resolveUserId(user);
        if (!bookingId) {
            return returnFormatter(false, bookingIdRequiredMessage, null);
        }

        const effectiveMerchantId = merchantId || user?.merchantId || null;
        const booking = await prisma.booking.findFirst(
            bookingDetailsFormatter(bookingId, userId, effectiveMerchantId),
        );

        if (!booking) {
            return returnFormatter(false, bookingNotFoundMessage, null);
        }

        return returnFormatter(true, bookingDetailsFetchedSuccessfullyMessage, bookingResponseFormatter(booking));
    } catch (error) {
        console.error('getBookingDetailsHelper error:', error);
        return returnFormatter(false, bookingFetchFailedMessage, error);
    }
};

export const getBookingStatusHelper = async (user, bookingId) => {
    try {
        const userId = resolveUserId(user);
        if (!bookingId) {
            return returnFormatter(false, bookingIdRequiredMessage, null);
        }

        const booking = await prisma.booking.findFirst(
            bookingDetailsFormatter(bookingId, userId, user?.merchantId),
        );

        if (!booking) {
            return returnFormatter(false, bookingNotFoundMessage, null);
        }

        return returnFormatter(true, bookingStatusFetchedSuccessfullyMessage, {
            bookingId: booking.bookingId,
            status: booking.status,
            driverId: bookingUiRulesFormatter(booking).showDriverDetails ? booking.driverId : null,
            paymentStatus: booking.paymentStatus,
            scheduledAt: booking.scheduledAt,
            updatedAt: booking.updatedAt,
        });
    } catch (error) {
        console.error('getBookingStatusHelper error:', error);
        return returnFormatter(false, bookingFetchFailedMessage, error);
    }
};

export const cancelBookingHelper = async (user, bookingId, cancelReason) => {
    try {
        const userId = resolveUserId(user);
        if (!bookingId) {
            return returnFormatter(false, bookingIdRequiredMessage, null);
        }

        const booking = await prisma.booking.findFirst({
            where: {
                bookingId: bookingId,
                passengerId: userId,
                ...(user?.merchantId ? { merchantId: user.merchantId } : {}),
            },
        });

        if (!booking) {
            return returnFormatter(false, bookingNotFoundMessage, null);
        }

        const cancellableStatuses = ['SEARCHING', 'WAITING', 'ACCEPTED', 'ARRIVED', 'SCHEDULED', 'SCHEDULED_CONFIRMED'];

        if (!cancellableStatuses.includes(String(booking.status || '').toUpperCase())) {
            return returnFormatter(false, invalidBookingStatusMessage, null);
        }

        const updatedBooking = await prisma.$transaction(async (tx) => {
            await tx.booking.update({
                where: {
                    bookingId: bookingId,
                },
                data: cancelBookingFormatter(cancelReason),
            });

            await releaseRewardRedemptionForBooking({
                userId: userId,
                bookingId,
                tx,
            });

            await tx.booking.update({
                where: {
                    bookingId: bookingId,
                },
                data: {
                    appliedRewardCoins: 0,
                    rewardDiscountAmount: 0,
                },
            });

            if (
                booking.driverId &&
                DRIVER_RELEASE_ON_PASSENGER_CANCEL_STATUSES.includes(booking.status)
            ) {
                await syncDriverAvailability(booking.driverId, tx);
            }

            return tx.booking.findUnique({
                where: { bookingId: bookingId },
                include: {
                    driver: true,
                    vehicleCategory: true,
                    promoCode: true,
                },
            });
        });

        await closeOpenBookingRequests(bookingId, 'MISSED');
        const cancellationPayload = buildBookingCancellationPayload({
            bookingId,
            bookingType: updatedBooking.bookingType,
            status: updatedBooking.status,
            canceledBy: updatedBooking.canceledBy,
            cancellationReason: updatedBooking.cancellationReason || cancelReason || null,
            cancelledAt: updatedBooking.cancelledAt || null,
            extra: {
                currentStage: null,
                isPaused: false,
            },
        });
        realtimeService.emitToPassenger(userId, 'booking.cancelled', cancellationPayload);
        realtimeService.emitToBooking(bookingId, 'booking.cancelled', cancellationPayload);

        if (updatedBooking.driverId) {
            console.log(`[NotificationTrigger: RideCancelledByPassenger] Notifying driver ${updatedBooking.driverId} for cancelled ride ${updatedBooking.displayId || updatedBooking.bookingId}`);
            sendPushNotification(
                updatedBooking.driverId,
                Role.DRIVER,
                'Ride Cancelled by Passenger',
                `Passenger has cancelled ride ${updatedBooking.displayId || updatedBooking.bookingId}.`,
                {
                    type: 'RIDE_CANCELLED_BY_PASSENGER',
                    bookingId: updatedBooking.bookingId,
                    displayId: updatedBooking.displayId || updatedBooking.bookingId,
                    cancellationReason: updatedBooking.cancellationReason || cancelReason || 'Cancelled by passenger',
                }
            ).then((res) => {
                console.log(`[NotificationTrigger: RideCancelledByPassenger] Push dispatch for driver ${updatedBooking.driverId}:`, res?.sent ? 'SENT' : `NOT_SENT (${res?.reason || res?.error})`);
            }).catch((err) => {
                console.error(`[NotificationTrigger: RideCancelledByPassenger] Error sending to driver ${updatedBooking.driverId}:`, err?.message);
            });
        }

        await createBookingStatusLogHelper({
            bookingId: updatedBooking.bookingId,
            status: updatedBooking.status,
            title: LOCAL_RIDE_CANCELLED_TITLE,
            description: cancelReason || LOCAL_RIDE_CANCELLED_DESCRIPTION,
            source: 'PASSENGER',
        });

        return returnFormatter(true, bookingCancelledSuccessfullyMessage, bookingResponseFormatter(updatedBooking));
    } catch (error) {
        console.error('cancelBookingHelper error:', error);
        return returnFormatter(false, bookingCancellationFailedMessage, error);
    }
};

export const getBookingHistoryHelper = async (user) => {
    try {
        const userId = resolveUserId(user);
        const bookings = await prisma.booking.findMany(
            bookingHistoryFormatter(userId, user?.merchantId),
        );

        return returnFormatter(true, bookingHistoryFetchedSuccessfullyMessage, bookingListResponseFormatter(bookings));
    } catch (error) {
        console.error('getBookingHistoryHelper error:', error);
        return returnFormatter(false, bookingHistoryFetchFailedMessage, error);
    }
};

export const getScheduledRideHelper = async (user) => {
    try {
        const userId = resolveUserId(user);
        const bookings = await prisma.booking.findMany({
            where: {
                passengerId: userId,
                isScheduled: true,
                status: {
                    in: ['SCHEDULED', 'SCHEDULED_CONFIRMED'],
                },
                ...(user?.merchantId ? { merchantId: user.merchantId } : {}),
            },
            include: {
                driver: true,
                vehicleCategory: true,
                promoCode: true,
            },
            orderBy: {
                scheduledAt: 'asc',
            },
        });

        return returnFormatter(true, scheduledRideFetchedSuccessfullyMessage, bookingListResponseFormatter(bookings));
    } catch (error) {
        console.error('getScheduledRideHelper error:', error);
        return returnFormatter(false, scheduledRideFetchFailedMessage, error);
    }
};

export const rateDriverHelper = async (user, body) => {
    try {
        const userId = resolveUserId(user);
        const validation = ratingSchema.safeParse(body);

        if (!validation.success) {
            return returnFormatter(false, 'Validation failed', validation.error.issues);
        }

        const { bookingId, rating, feedback } = validation.data;

        const booking = await prisma.booking.findFirst({
            where: {
                bookingId: bookingId,
                passengerId: userId,
                ...(user?.merchantId ? { merchantId: user.merchantId } : {}),
            },
        });

        if (!booking) {
            return returnFormatter(false, bookingNotFoundMessage, null);
        }

        const updated = await prisma.booking.update({
            where: { bookingId: bookingId },
            data: {
                ratingByPassenger: rating,
                ratingByPassengerBoolean: true,
                feedbackByPassenger: feedback || null,
            },
            include: {
                driver: true,
                vehicleCategory: true,
                promoCode: true,
            },
        });

        return returnFormatter(true, driverRatedSuccessfullyMessage, bookingResponseFormatter(updated));
    } catch (error) {
        console.error('rateDriverHelper error:', error);
        return returnFormatter(false, ratingFailedMessage, error);
    }
};

export const skipRatingHelper = async (user, bookingId) => {
    try {
        const userId = resolveUserId(user);
        if (!bookingId) {
            return returnFormatter(false, bookingIdRequiredMessage, null);
        }

        const booking = await prisma.booking.findFirst({
            where: {
                bookingId: bookingId,
                passengerId: userId,
                ...(user?.merchantId ? { merchantId: user.merchantId } : {}),
            },
        });

        if (!booking) {
            return returnFormatter(false, bookingNotFoundMessage, null);
        }

        await prisma.booking.update({
            where: { bookingId: bookingId },
            data: {
                ratingByPassengerBoolean: true,
            },
        });

        return returnFormatter(true, ratingSkippedSuccessfullyMessage, null);
    } catch (error) {
        console.error('skipRatingHelper error:', error);
        return returnFormatter(false, ratingFailedMessage, error);
    }
};

export const applyPromoCodeHelper = async (user, body) => {
    try {
        if (!(await isPlatformFeatureEnabled('promo.code', true))) {
            return returnFormatter(false, promoCodeDisabledMessage, null);
        }

        const validation = applyPromoSchema.safeParse(body);

        if (!validation.success) {
            return returnFormatter(false, 'Validation failed', validation.error.issues);
        }

        const { bookingId, promoCode, promoCodeId } = validation.data;
        const promoIdentifier = promoCode || promoCodeId;
        const userId = resolveUserId(user);

        const booking = await prisma.booking.findFirst({
            where: {
                bookingId: bookingId,
                passengerId: userId,
                ...(user?.merchantId ? { merchantId: user.merchantId } : {}),
            },
        });

        if (!booking) {
            return returnFormatter(false, bookingNotFoundMessage, null);
        }

        const promoExpiryThreshold = getExpiryLookupThreshold();
        const promo = await prisma.promoCode.findFirst({
            where: {
                ...(booking.merchantId ? { merchantId: booking.merchantId } : {}),
                isEnabled: true,
                expiryDate: { gte: promoExpiryThreshold },
                OR: [
                    { id: promoIdentifier },
                    { code: { equals: promoIdentifier, mode: 'insensitive' } },
                ],
            },
            include: {
                _count: {
                    select: {
                        usages: true,
                    },
                },
            },
        });

        if (!promo) {
            const rawCouponRecord = await prisma.coupon.findFirst({
                where: {
                    ...(booking.merchantId ? { merchantId: booking.merchantId } : {}),
                    isUsed: false,
                    expiryDate: { gte: promoExpiryThreshold },
                    OR: [
                        { id: promoIdentifier },
                        { couponCode: { equals: promoIdentifier, mode: 'insensitive' } },
                    ],
                    ...(userId ? { passengerId: userId } : {}),
                },
            });
            const couponRecord = rawCouponRecord && !isExpiryDateExpired(rawCouponRecord.expiryDate) ? rawCouponRecord : null;

            if (couponRecord) {
                const baseAmount = Number(booking.subtotal || booking.fare || 0);
                const discount = promoDecimalTwo(Math.min(baseAmount, promoToNumber(couponRecord.discountValue)));
                const finalFare = promoDecimalTwo(Math.max(0, baseAmount + Number(booking.tipAmount || 0) - discount));

                const updated = await prisma.$transaction(async (tx) => {
                    await tx.booking.update({
                        where: { bookingId: bookingId },
                        data: {
                            discount,
                            finalFare,
                        },
                    });

                    await tx.coupon.update({
                        where: { id: couponRecord.id },
                        data: { isUsed: true, usedAt: new Date() },
                    });

                    return tx.booking.findUnique({
                        where: { bookingId: bookingId },
                        include: {
                            driver: true,
                            vehicleCategory: true,
                            promoCode: true,
                        },
                    });
                });

                return returnFormatter(true, 'Coupon code applied successfully.', bookingResponseFormatter(updated));
            }

            return returnFormatter(false, promoCodeInvalidMessage, null);
        }

        const localServiceType = await prisma.serviceTypeMaster.findFirst({
            where: {
                code: 'LOCAL',
                isActive: true,
            },
            select: {
                id: true,
            },
        });

        const passengerUsageCount = booking.passengerId
            ? await prisma.adminPromoUsage.count({
                where: {
                    promoCodeId: promo.id,
                    passengerId: booking.passengerId,
                },
            })
            : 0;

        const applicability = validatePromoApplicability({
            promoCode: promo,
            serviceTypeId: localServiceType?.id || promo.serviceTypeId,
            bookingStateId: booking.stateId || null,
            bookingCityId: booking.pickupCityId || null,
            orderAmount: Number(booking.subtotal || booking.fare || 0),
            usedCount: promo._count?.usages || 0,
            usedByPassengerCount: passengerUsageCount,
        });

        if (!applicability.valid) {
            const message = applicability.message === 'Promo code is not valid for this location.'
                ? promoCodeLocationMismatchMessage
                : applicability.message;

            if (message === 'Promo code expired.') {
                return returnFormatter(false, promoCodeExpiredMessage, null);
            }

            return returnFormatter(false, message || promoCodeInvalidMessage, null);
        }

        const baseAmount = Number(booking.subtotal || booking.fare || 0);
        const discount = calculatePromoDiscount({
            promoCode: promo,
            amount: baseAmount,
        });
        const finalFare = promoDecimalTwo(baseAmount + Number(booking.tipAmount || 0) - discount);

        const updated = await prisma.$transaction(async (tx) => {
            await tx.booking.update({
                where: { bookingId: bookingId },
                data: {
                    promoCodeId: promo.id,
                    discount,
                    finalFare,
                },
            });

            if (booking.passengerId) {
                await tx.adminPromoUsage.upsert({
                    where: { bookingId },
                    create: {
                        promoCodeId: promo.id,
                        passengerId: booking.passengerId,
                        bookingId,
                        discountAmount: discount,
                    },
                    update: {
                        promoCodeId: promo.id,
                        passengerId: booking.passengerId,
                        discountAmount: discount,
                        usedAt: new Date(),
                    },
                });
            }

            return tx.booking.findUnique({
                where: { bookingId: bookingId },
                include: {
                    driver: true,
                    vehicleCategory: true,
                    promoCode: true,
                },
            });
        });

        return returnFormatter(true, promoCodeAppliedSuccessfullyMessage, bookingResponseFormatter(updated));
    } catch (error) {
        console.error('applyPromoCodeHelper error:', error);
        return returnFormatter(false, promoCodeInvalidMessage, error);
    }
};

export const applyRewardCoinsHelper = async (user, body) => {
    try {
        const userId = resolveUserId(user);
        const validation = applyRewardSchema.safeParse(body);

        if (!validation.success) {
            return returnFormatter(false, 'Validation failed', validation.error.issues);
        }

        const { bookingId, coins } = validation.data;
        const booking = await prisma.booking.findFirst({
            where: {
                bookingId: bookingId,
                passengerId: userId,
                ...(user?.merchantId ? { merchantId: user.merchantId } : {}),
            },
            include: {
                driver: true,
                vehicleCategory: true,
                promoCode: true,
            },
        });

        if (!booking) {
            return returnFormatter(false, bookingNotFoundMessage, null);
        }

        const updated = await prisma.$transaction(async (tx) => {
            await releaseRewardRedemptionForBooking({
                userId: userId,
                bookingId,
                tx,
            });

            const rewardResult = await applyRewardRedemptionToBooking({
                userId: userId,
                bookingId,
                requestedCoins: coins,
                bookingSubtotal: Number(booking.subtotal || booking.fare || 0),
                promoDiscount: Number(booking.discount || 0),
                tipAmount: Number(booking.tipAmount || 0),
                merchantId: booking.merchantId || null,
                tx,
            });

            if (!rewardResult.status) {
                throw Object.assign(new Error(rewardResult.message), {
                    rewardResult,
                });
            }

            await tx.booking.update({
                where: { bookingId: bookingId },
                data: {
                    appliedRewardCoins: rewardResult.data.allowedCoins,
                    rewardDiscountAmount: rewardResult.data.rewardDiscountAmount,
                    finalFare: rewardResult.data.finalFare,
                },
            });

            return tx.booking.findUnique({
                where: { bookingId: bookingId },
                include: {
                    driver: true,
                    vehicleCategory: true,
                    promoCode: true,
                },
            });
        });

        return returnFormatter(true, rewardAppliedSuccessfullyMessage, bookingResponseFormatter(updated));
    } catch (error) {
        if (error?.rewardResult) {
            return error.rewardResult;
        }

        console.error('applyRewardCoinsHelper error:', error);
        return returnFormatter(false, rewardApplyFailedMessage, error);
    }
};

export const getDriverLocationHelper = async (user, bookingId) => {
    try {
        const userId = resolveUserId(user);
        if (!bookingId) {
            return returnFormatter(false, bookingIdRequiredMessage, null);
        }

        const booking = await prisma.booking.findFirst(bookingDetailsFormatter(bookingId, userId, user?.merchantId));

        if (!booking?.driver || !bookingUiRulesFormatter(booking).showDriverDetails) {
            return returnFormatter(false, driverLocationFetchFailedMessage, null);
        }

        return returnFormatter(true, driverLocationFetchedSuccessfullyMessage, {
            bookingId,
            driverId: booking.driver.driverId,
            driverName: `${booking.driver.firstName || ''} ${booking.driver.lastName || ''}`.trim(),
            latitude: booking.driver.locationLat ? Number(booking.driver.locationLat) : null,
            longitude: booking.driver.locationLong ? Number(booking.driver.locationLong) : null,
        });
    } catch (error) {
        console.error('getDriverLocationHelper error:', error);
        return returnFormatter(false, driverLocationFetchFailedMessage, error);
    }
};

export const onlinePayHelper = async (user, body) => {
    try {
        const validation = onlinePaySchema.safeParse(body);

        if (!validation.success) {
            return returnFormatter(false, 'Validation failed', validation.error.issues);
        }

        const { bookingId, paymentMethod, paymentTransactionId } = validation.data;
        const userId = resolveUserId(user);

        const booking = await prisma.booking.findFirst({
            where: {
                bookingId: bookingId,
                passengerId: userId,
                ...(user?.merchantId ? { merchantId: user.merchantId } : {}),
            },
            include: {
                driver: true,
                vehicleCategory: true,
                promoCode: true,
            },
        });

        if (!booking) {
            return returnFormatter(false, bookingNotFoundMessage, null);
        }

        if (booking.paymentStatus === 'PAID') {
            return returnFormatter(true, paymentInitiatedSuccessfullyMessage, bookingResponseFormatter(booking));
        }

        const updated = await prisma.$transaction(async (tx) => {
            await settleBookingCommission(
                tx,
                booking,
                booking.pricingSnapshot?.revenue || null,
            );

            await tx.booking.update({
                where: { bookingId: bookingId },
                data: {
                    paymentStatus: 'PAID',
                    paymentMethod: paymentMethod || booking.paymentMethod,
                    paymentTransactionId: paymentTransactionId || booking.paymentTransactionId,
                },
            });

            return tx.booking.findUnique({
                where: { bookingId: bookingId },
                include: {
                    driver: true,
                    vehicleCategory: true,
                    promoCode: true,
                },
            });
        });

        return returnFormatter(true, paymentInitiatedSuccessfullyMessage, bookingResponseFormatter(updated));
    } catch (error) {
        console.error('onlinePayHelper error:', error);
        return returnFormatter(false, paymentInitiationFailedMessage, error);
    }
};

export const removePromoCodeHelper = async (user, body) => {
    try {
        const validation = removePromoSchema.safeParse(body);

        if (!validation.success) {
            return returnFormatter(false, 'Validation failed', validation.error.issues);
        }

        const { bookingId } = validation.data;
        const userId = resolveUserId(user);

        const booking = await prisma.booking.findFirst({
            where: {
                bookingId: bookingId,
                passengerId: userId,
                ...(user?.merchantId ? { merchantId: user.merchantId } : {}),
            },
            include: {
                driver: true,
                vehicleCategory: true,
                promoCode: true,
            },
        });

        if (!booking) {
            return returnFormatter(false, bookingNotFoundMessage, null);
        }

        const baseAmount = Number(booking.subtotal || booking.fare || 0);
        const finalFare = promoDecimalTwo(baseAmount + Number(booking.tipAmount || 0));

        const updated = await prisma.$transaction(async (tx) => {
            await tx.booking.update({
                where: { bookingId: bookingId },
                data: {
                    promoCodeId: null,
                    discount: 0,
                    finalFare,
                },
            });

            await tx.adminPromoUsage.deleteMany({
                where: { bookingId },
            });

            return tx.booking.findUnique({
                where: { bookingId: bookingId },
                include: {
                    driver: true,
                    vehicleCategory: true,
                    promoCode: true,
                },
            });
        });

        return returnFormatter(true, promoRemovedSuccessfullyMessage, bookingResponseFormatter(updated));
    } catch (error) {
        console.error('removePromoCodeHelper error:', error);
        return returnFormatter(false, promoRemoveFailedMessage, error);
    }
};

export const removeRewardCoinsHelper = async (user, body) => {
    try {
        const userId = resolveUserId(user);
        const validation = removeRewardSchema.safeParse(body);

        if (!validation.success) {
            return returnFormatter(false, 'Validation failed', validation.error.issues);
        }

        const { bookingId } = validation.data;
        const booking = await prisma.booking.findFirst({
            where: {
                bookingId: bookingId,
                passengerId: userId,
                ...(user?.merchantId ? { merchantId: user.merchantId } : {}),
            },
            include: {
                driver: true,
                vehicleCategory: true,
                promoCode: true,
            },
        });

        if (!booking) {
            return returnFormatter(false, bookingNotFoundMessage, null);
        }

        const updated = await prisma.$transaction(async (tx) => {
            await releaseRewardRedemptionForBooking({
                userId: userId,
                bookingId,
                tx,
            });

            const baseAmount = Number(booking.subtotal || booking.fare || 0);
            const finalFare = promoDecimalTwo(baseAmount + Number(booking.tipAmount || 0) - Number(booking.discount || 0));

            await tx.booking.update({
                where: { bookingId: bookingId },
                data: {
                    appliedRewardCoins: 0,
                    rewardDiscountAmount: 0,
                    finalFare,
                },
            });

            return tx.booking.findUnique({
                where: { bookingId: bookingId },
                include: {
                    driver: true,
                    vehicleCategory: true,
                    promoCode: true,
                },
            });
        });

        return returnFormatter(true, rewardRemovedSuccessfullyMessage, bookingResponseFormatter(updated));
    } catch (error) {
        console.error('removeRewardCoinsHelper error:', error);
        return returnFormatter(false, rewardRemoveFailedMessage, error);
    }
};

