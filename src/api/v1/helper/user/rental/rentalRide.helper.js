import { randomUUID } from 'crypto';
import { z } from 'zod';

import prisma from '../../../config/db.js';
import { returnFormatter } from '../../../formatters/common.formatter.js';
import { getReverseGeocode, haversineDistance } from '../../../utils/geospatial.js';
import { toRound2 } from '../../../utils/currency.js';
import { generateUniqueBookingDisplayId } from '../../../utils/displayId.util.js';
import { calculatePromoDiscount, promoDecimalTwo, promoToNumber, validatePromoApplicability } from '../../../utils/promoCode.js';
import { getExpiryLookupThreshold, isExpiryDateExpired } from '../../../utils/dateRange.util.js';
import {
    applyRewardRedemptionToBooking,
    releaseRewardRedemptionForBooking,
} from '../../common/reward/reward.helper.js';
import {
    buildPricingRuleSnapshot,
    getUserServiceTypeByCode,
    resolveApplicablePricingRule,
} from '../pricing/userPricingResolver.helper.js';
import { calculatePricingBreakdownFromRule } from '../pricing/userPricingCalculator.helper.js';
import {
    rentalRideFareEstimateFormatter,
    createRentalRideBookingFormatter,
    createRentalRideDetailFormatter,
    updateRentalRideBookingFormatter,
    updateRentalRideDetailFormatter,
    rentalRideStatusLogFormatter,
    cancelRentalRideFormatter,
    rentalRideResponseFormatter,
    rentalRideListResponseFormatter,
} from '../../../formatters/user/rental/rentalRide.formatter.js';
import { dispatchBookingToDrivers } from '../../common/dispatch/bookingDispatch.helper.js';
import { syncDriverAvailability } from '../../common/dispatch/driverMatcher.helper.js';
import { closeOpenBookingRequests } from '../../common/dispatch/bookingRequestState.helper.js';
import { buildBookingCancellationPayload } from '../../common/bookingCancellation.helper.js';
import realtimeService from '../../../services/realtime.service.js';
import { assertPaymentMethodEnabled, isPlatformFeatureEnabled } from '../../common/platformFeature.helper.js';
import { resolveActivePlatformFeeConfig } from '../../admin/revenue/revenue.helper.js';
import {
    rentalRideFareEstimatedSuccessfullyMessage,
    rentalRideBookedSuccessfullyMessage,
    rentalRideFetchedSuccessfullyMessage,
    rentalRideHistoryFetchedSuccessfullyMessage,
    rentalRideCancelledSuccessfullyMessage,
    rentalRideUpdatedSuccessfullyMessage,
    rentalRideStatusFetchedSuccessfullyMessage,
    rentalRideTrackingFetchedSuccessfullyMessage,
    rentalRideCreationFailedMessage,
    rentalRideFetchFailedMessage,
    rentalRideHistoryFetchFailedMessage,
    rentalRideCancellationFailedMessage,
    rentalRideUpdateFailedMessage,
    rentalRideStatusFetchFailedMessage,
    rentalRideTrackingFetchFailedMessage,
    rentalRideNotFoundMessage,
    invalidRentalRideStatusMessage,
    rentalRideUpdateNotAllowedMessage,
    rentalRideBookingIdRequiredMessage,
    rentalRideVehicleCategoryRequiredMessage,
    rentalRidePickupRequiredMessage,
    rentalRidePaymentMethodRequiredMessage,
    rentalPackageRequiredMessage,
    invalidRentalScheduleMessage,
    validationFailedMessage,
    passengerProfileNotFoundMessage,
    promoAppliedSuccessfullyMessage,
    promoApplyFailedMessage,
    promoRemovedSuccessfullyMessage,
    promoRemoveFailedMessage,
    invalidPromoCodeMessage,
    promoCodeLocationMismatchMessage,
    rewardAppliedSuccessfullyMessage,
    rewardApplyFailedMessage,
    rewardRemovedSuccessfullyMessage,
    rewardRemoveFailedMessage,
    serviceCurrentlyDisabledMessage,
    promoCodeDisabledMessage,
    paymentMethodDisabledMessage,
} from '../../../constants/userMessage.constant.js';

const resolveUserId = (user) => user?.uid ?? null;

const paymentMethodEnum = ['CASH', 'ONLINE', 'CASHFREE', 'WALLET', 'CARD', 'UPI'];

const locationSchema = z.object({
    latitude: z.coerce.number(),
    longitude: z.coerce.number(),
    address: z.string().min(1),
});

const estimateSchema = z.object({
    vehicleCategoryId: z.string().min(1, rentalRideVehicleCategoryRequiredMessage),
    stateId: z.string().optional(),
    pickupLocation: locationSchema,
    packageHours: z.coerce.number().int().positive(),
    packageKms: z.coerce.number().int().positive(),
    packageName: z.string().optional(),
    packageDescription: z.string().optional(),
    bookingMode: z.enum(['BOOK_NOW', 'SCHEDULE']).optional(),
    isScheduled: z.boolean().optional(),
    scheduledDate: z.string().datetime().optional(),
    promoCode: z.string().optional(),
    promoCodeId: z.string().optional(),
    tipAmount: z.coerce.number().optional().default(0),
    pricingRuleId: z.string().optional(),
    packageId: z.string().optional(),
});

const createSchema = estimateSchema.extend({
    paymentMethod: z.enum(paymentMethodEnum),
    advanceAmount: z.coerce.number().optional(),
    advancePaymentMethod: z.enum(paymentMethodEnum).optional(),
    advancePaymentStatus: z.enum(['PAID', 'PENDING', 'FAILED']).optional(),
    skipDispatch: z.boolean().optional(),
    bookedFor: z.enum(['SELF', 'OTHER']).optional().default('SELF'),
    bookedForName: z.string().optional().nullable(),
    bookedForPhone: z.string().optional().nullable(),
    bookedForEmail: z.string().optional().nullable(),
});

const updateSchema = z.object({
    bookingId: z.string().min(1, rentalRideBookingIdRequiredMessage),
    stateId: z.string().optional(),
    pickupLocation: locationSchema.optional(),
    packageHours: z.coerce.number().int().positive().optional(),
    packageKms: z.coerce.number().int().positive().optional(),
    scheduledDate: z.string().datetime().nullable().optional(),
    paymentMethod: z.enum(paymentMethodEnum).optional(),
    promoCode: z.string().nullable().optional(),
    promoCodeId: z.string().nullable().optional(),
    tipAmount: z.coerce.number().optional(),
});

const bookingIdSchema = z.object({
    bookingId: z.string().min(1, rentalRideBookingIdRequiredMessage),
});

const cancelSchema = bookingIdSchema.extend({
    cancellationReason: z.string().optional(),
    cancelReason: z.string().optional(),
    reason: z.string().optional(),
});

const applyPromoSchema = z.object({
    bookingId: z.string().min(1, rentalRideBookingIdRequiredMessage),
    promoCode: z.string().optional(),
    promoCodeId: z.string().optional(),
});

const removePromoSchema = z.object({
    bookingId: z.string().min(1, rentalRideBookingIdRequiredMessage),
});
const applyRewardSchema = z.object({
    bookingId: z.string().min(1, rentalRideBookingIdRequiredMessage),
    coins: z.coerce.number().int().positive(),
});
const removeRewardSchema = z.object({
    bookingId: z.string().min(1, rentalRideBookingIdRequiredMessage),
});
const PRE_START_CANCELLABLE_BOOKING_STATUSES = ['SEARCHING', 'WAITING', 'ACCEPTED', 'ARRIVED', 'SCHEDULED', 'SCHEDULED_CONFIRMED'];
const DRIVER_RELEASE_ON_PASSENGER_CANCEL_STATUSES = ['ACCEPTED', 'SCHEDULED_CONFIRMED', 'ARRIVED'];
const USER_UPDATE_ALLOWED_BOOKING_STATUSES = ['SEARCHING', 'WAITING', 'SCHEDULED'];
const RENTAL_CREATED_LOG_NOTE = 'Rental ride scheduled successfully.';
const RENTAL_UPDATED_LOG_NOTE = 'Rental ride details updated by passenger.';
const RENTAL_CANCELLED_LOG_NOTE = 'Rental ride cancelled by passenger.';

const decimalTwo = (value) => toRound2(value);
const createRentalRideBookingId = () => `RENTAL_${Date.now()}_${randomUUID().slice(0, 8)}`;

const bookingInclude = {
    vehicleCategory: true,
    promoCode: true,
    rentalRideDetail: true,
    rentalRideLogs: {
        orderBy: {
            createdAt: 'desc',
        },
    },
    driver: {
        select: {
            driverId: true,
            firstName: true,
            lastName: true,
            profilePic: true,
            locationLat: true,
            locationLong: true,
            vehicle: {
                select: {
                    vehiclePlateNo: true,

                },
            },
        },
    },
};

const getRentalServiceTypeId = async () => {
    const serviceType = await prisma.serviceTypeMaster.findFirst({
        where: {
            code: 'RENTAL',
            isActive: true,
        },
        select: {
            id: true,
        },
    });

    return serviceType?.id || null;
};

const validateScheduleDate = (scheduledDate) => {
    if (!scheduledDate) return true;

    const now = new Date();
    const selectedDate = new Date(scheduledDate);
    const minTime = new Date(now.getTime() + 30 * 60 * 1000);
    const maxTime = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);

    return selectedDate >= minTime && selectedDate <= maxTime;
};

const resolveRentalRideStateId = async (location, preferredStateId = null) => {
    try {
        if (preferredStateId) {
            const directState = await prisma.state.findUnique({
                where: { id: preferredStateId },
                select: { id: true },
            });

            if (directState) {
                return directState.id;
            }
        }

        const reverseGeo = await getReverseGeocode(
            Number(location?.latitude),
            Number(location?.longitude),
        );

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
            select: {
                id: true,
            },
        });

        return state?.id || null;
    } catch (error) {
        console.warn('resolveRentalRideStateId failed:', error.message);
        return null;
    }
};

const getPassengerProfile = async (userId) => prisma.passengerProfile.findFirst({
    where: {
        passengerId: userId,
    },
    select: {
        passengerId: true,
    },
});

const calculateRentalFare = ({ packageHours, packageKms, tipAmount = 0, pricingRule = null }) => {
    const pricingBreakdown = calculatePricingBreakdownFromRule({
        pricingRule: pricingRule || { serviceType: { code: 'RENTAL' }, pricingConfig: {} },
        distanceKm: packageKms,
        durationMin: packageHours * 60,
    });
    const packageFare = decimalTwo(pricingBreakdown.packageFare || 0);
    const extraKmCharge = decimalTwo(pricingBreakdown.distanceCharge || 0);
    const extraMinuteCharge = decimalTwo(pricingBreakdown.timeCharge || 0);
    const subtotal = decimalTwo(pricingBreakdown.subtotal);
    const finalFare = decimalTwo(subtotal + decimalTwo(tipAmount));

    return {
        estimatedDistance: decimalTwo(packageKms),
        packageFare,
        extraKmCharge,
        extraMinuteCharge,
        fare: subtotal,
        subtotal,
        finalFare,
        pricingRule: pricingRule ? {
            pricingRuleId: pricingRule.pricingRuleId,
            pricingKey: pricingRule.pricingKey,
            scope: pricingRule.scope,
            version: pricingRule.version,
        } : null,
    };
};

const resolveRentalPromoFareData = async ({
    passengerId,
    promoCode: inputPromoCode,
    promoCodeId,
    merchantId,
    stateId,
    orderAmount,
}) => {
    const promoIdentifier = inputPromoCode || promoCodeId;
    if (!promoIdentifier) {
        return {
            promoCodeId: null,
            promoCode: null,
            discount: 0,
            finalFare: promoDecimalTwo(orderAmount),
        };
    }

    const serviceTypeId = await getRentalServiceTypeId();

    const promoExpiryThreshold = getExpiryLookupThreshold();
    const promoRecord = await prisma.promoCode.findFirst({
        where: {
            ...(merchantId ? { merchantId } : {}),
            isEnabled: true,
            expiryDate: { gte: promoExpiryThreshold },
            OR: [
                { code: { equals: promoIdentifier, mode: 'insensitive' } },
                { id: promoIdentifier },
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

    if (!promoRecord) {
        const rawCouponRecord = await prisma.coupon.findFirst({
            where: {
                ...(merchantId ? { merchantId } : {}),
                isUsed: false,
                expiryDate: { gte: promoExpiryThreshold },
                OR: [
                    { couponCode: { equals: promoIdentifier, mode: 'insensitive' } },
                    { id: promoIdentifier },
                ],
                ...(passengerId ? { passengerId } : {}),
            },
        });
        const couponRecord = rawCouponRecord && !isExpiryDateExpired(rawCouponRecord.expiryDate) ? rawCouponRecord : null;

        if (couponRecord) {
            const discount = promoDecimalTwo(Math.min(orderAmount, promoToNumber(couponRecord.discountValue)));
            return {
                couponId: couponRecord.id,
                coupon: couponRecord,
                promoCodeId: null,
                promoCode: null,
                discount,
                finalFare: promoDecimalTwo(orderAmount - discount),
                isCoupon: true,
            };
        }

        return {
            invalid: true,
            message: 'Invalid promo code.',
        };
    }

    const usedByPassengerCount = passengerId
        ? await prisma.adminPromoUsage.count({
            where: {
                promoCodeId: promoRecord.id,
                passengerId,
            },
        })
        : 0;

    const applicability = validatePromoApplicability({
        promoCode: promoRecord,
        serviceTypeId,
        bookingStateId: stateId,
        orderAmount,
        usedCount: promoRecord?._count?.usages || 0,
        usedByPassengerCount,
    });

    if (!applicability.valid) {
        return {
            invalid: true,
            message: applicability.message,
        };
    }

    const discount = calculatePromoDiscount({
        promoCode: promoRecord,
        amount: orderAmount,
    });

    return {
        promoCodeId: promoRecord.id,
        promoCode: promoRecord,
        discount,
        finalFare: promoDecimalTwo(orderAmount - discount),
    };
};

const upsertPromoUsage = async ({ tx = prisma, promoCodeId, passengerId, bookingId, discountAmount }) => {
    if (!promoCodeId) {
        await tx.adminPromoUsage.deleteMany({
            where: {
                bookingId,
                passengerId,
            },
        });
        return;
    }

    await tx.adminPromoUsage.upsert({
        where: {
            bookingId,
        },
        update: {
            promoCodeId,
            discountAmount,
            usedAt: new Date(),
        },
        create: {
            promoCodeId,
            passengerId,
            bookingId,
            discountAmount,
            usedAt: new Date(),
        },
    });
};

export const rentalRideFareEstimateHelper = async (user, body) => {
    try {
        const userId = resolveUserId(user);
        if (!(await isPlatformFeatureEnabled('service.rental_rides', true))) {
            return returnFormatter(false, serviceCurrentlyDisabledMessage, null);
        }

        const validation = estimateSchema.safeParse(body);

        if (!validation.success) {
            return returnFormatter(false, validationFailedMessage, validation.error.issues);
        }

        const payload = rentalRideFareEstimateFormatter(validation.data);

        if (!payload.pickupLocation) {
            return returnFormatter(false, rentalRidePickupRequiredMessage, null);
        }

        if (!validateScheduleDate(payload.scheduledDate)) {
            return returnFormatter(false, invalidRentalScheduleMessage, null);
        }

        const stateId = await resolveRentalRideStateId(payload.pickupLocation, payload.stateId || null);
        const rentalServiceType = await getUserServiceTypeByCode('RENTAL');

        if (!rentalServiceType) {
            return returnFormatter(false, rentalRideCreationFailedMessage, null);
        }

        const pricingResolution = await resolveApplicablePricingRule({
            merchantId: user?.merchantId || null,
            stateId,
            serviceTypeId: rentalServiceType.id,
            vehicleCategoryId: payload.vehicleCategoryId,
            pricingRuleId: payload.pricingRuleId || payload.packageId || null,
        });

        if (!pricingResolution.status || !pricingResolution.data?.pricingRule) {
            return returnFormatter(false, rentalRideCreationFailedMessage, null);
        }

        const fareData = calculateRentalFare({ ...payload, pricingRule: pricingResolution.data.pricingRule });
        const promoFareData = await resolveRentalPromoFareData({
            passengerId: resolveUserId(user),
            promoCode: payload.promoCode || payload.promoCodeId,
            promoCodeId: payload.promoCodeId || payload.promoCode,
            merchantId: user?.merchantId || null,
            stateId,
            orderAmount: fareData.subtotal,
        });

        if (promoFareData.invalid) {
            return returnFormatter(false, promoFareData.message, null);
        }

        const platformFeeConfig = await resolveActivePlatformFeeConfig();
        const platformFee = platformFeeConfig.isActive && platformFeeConfig.platformFee > 0
            ? toRound2(platformFeeConfig.platformFee)
            : 0;
        const platformFeeGst = platformFee > 0 && platformFeeConfig.gstOnPlatformFee > 0
            ? toRound2((platformFee * platformFeeConfig.gstOnPlatformFee) / 100)
            : 0;
        const totalPlatformFee = toRound2(platformFee + platformFeeGst);

        const calculatedFinalFare = promoDecimalTwo(promoFareData.finalFare + decimalTwo(payload.tipAmount) + totalPlatformFee);

        const rulePricingConfig = pricingResolution.data.pricingRule?.pricingConfig || {};
        const resolvedPackageName = payload.packageName
            || rulePricingConfig.packageName
            || (payload.packageHours && payload.packageKms ? `${payload.packageHours} Hours ${payload.packageKms} KMs` : null);
        const resolvedPackageDescription = payload.packageDescription
            || rulePricingConfig.packageDescription
            || rulePricingConfig.description
            || `${payload.packageHours} hr / ${payload.packageKms} km package`;

        const estimatedDuration = Math.max(1, Math.round(Number(payload.packageHours || 1) * 60));

        return returnFormatter(true, rentalRideFareEstimatedSuccessfullyMessage, {
            ...payload,
            packageName: resolvedPackageName,
            packageDescription: resolvedPackageDescription,
            stateId,
            fare: fareData.fare,
            packageFare: fareData.packageFare,
            extraKmCharge: fareData.extraKmCharge,
            extraMinuteCharge: fareData.extraMinuteCharge,
            estimatedDistance: fareData.estimatedDistance,
            estimatedDuration,
            estimatedDurationMin: estimatedDuration,
            discount: promoFareData.discount,
            promoCodeId: promoFareData.promoCodeId || null,
            couponId: promoFareData.couponId || null,
            subtotal: fareData.subtotal,
            platformFee,
            platformFeeGst,
            finalFare: calculatedFinalFare,
            pricingRuleId: pricingResolution.data.pricingRule.pricingRuleId,
            pricingScope: pricingResolution.data.pricingRule.scope,
            legacyVehicleCategoryId: pricingResolution.data.legacyVehicleCategoryId || null,
            fareBreakdown: {
                ...fareData,
                estimatedDistanceKm: fareData.estimatedDistance,
                estimatedDuration,
                durationMin: estimatedDuration,
                discount: promoFareData.discount,
                platformFee,
                platformFeeGst,
                finalFare: calculatedFinalFare,
                pricingRule: buildPricingRuleSnapshot(pricingResolution.data.pricingRule),
                revenue: {
                    platformFee,
                    gstOnPlatformFee: platformFeeConfig.gstOnPlatformFee,
                    platformFeeGst,
                },
            },
            appliedPromo: promoFareData.promoCode
                ? {
                    id: promoFareData.promoCode.id,
                    code: promoFareData.promoCode.code,
                    title: promoFareData.promoCode.title,
                    discountType: promoFareData.promoCode.discountType,
                    discountValue: Number(promoFareData.promoCode.discountValue || 0),
                    maxDiscountAmount: promoFareData.promoCode.maxDiscountAmount ? Number(promoFareData.promoCode.maxDiscountAmount) : null,
                    discountAmount: promoFareData.discount,
                    isCoupon: false,
                }
                : promoFareData.coupon
                    ? {
                        id: promoFareData.coupon.id,
                        couponId: promoFareData.coupon.id,
                        code: promoFareData.coupon.couponCode,
                        title: promoFareData.coupon.title,
                        discountType: 'FIXED',
                        discountValue: Number(promoFareData.coupon.discountValue || 0),
                        maxDiscountAmount: Number(promoFareData.coupon.discountValue || 0),
                        discountAmount: promoFareData.discount,
                        isCoupon: true,
                    }
                    : null,
        });
    } catch (error) {
        console.error('rentalRideFareEstimateHelper error :', error);
        return returnFormatter(false, rentalRideCreationFailedMessage, error);
    }
};

export const bookRentalRideHelper = async (user, body) => {
    try {
        const userId = resolveUserId(user);
        if (!(await isPlatformFeatureEnabled('service.rental_rides', true))) {
            return returnFormatter(false, serviceCurrentlyDisabledMessage, null);
        }

        const validation = createSchema.safeParse(body);

        if (!validation.success) {
            return returnFormatter(false, validationFailedMessage, validation.error.issues);
        }

        const passenger = await getPassengerProfile(userId);

        if (!passenger) {
            return returnFormatter(false, passengerProfileNotFoundMessage, null);
        }

        const payload = validation.data;
        const isBookNow = payload.bookingMode === 'BOOK_NOW' || payload.isScheduled === false;
        const effectiveScheduledDate = isBookNow ? undefined : payload.scheduledDate;
        const paymentGate = await assertPaymentMethodEnabled(payload.paymentMethod, paymentMethodDisabledMessage);
        if (!paymentGate.status) {
            return paymentGate;
        }
        const estimateResult = await rentalRideFareEstimateHelper(user, {
            ...payload,
            scheduledDate: effectiveScheduledDate,
        });

        if (!estimateResult.status) {
            return estimateResult;
        }


        const estimateData = estimateResult.data;
        const bookingId = createRentalRideBookingId();

        const bookingData = createRentalRideBookingFormatter({
            bookingId,
            displayId: await generateUniqueBookingDisplayId('RENTAL', prisma),
            passengerId: userId,
            merchantId: user?.merchantId || null,
            vehicleCategoryId: estimateData.legacyVehicleCategoryId || payload.vehicleCategoryId,
            pickupLocation: payload.pickupLocation,
            stateId: estimateData.stateId,
            paymentMethod: payload.paymentMethod,
            estimatedDistance: estimateData.estimatedDistance,
            bookingDuration: estimateData.estimatedDuration ?? null,
            fare: estimateData.fare,
            discount: estimateData.discount,
            subtotal: estimateData.subtotal,
            finalFare: estimateData.finalFare,
            promoCodeId: estimateData.promoCodeId || null,
            tipAmount: payload.tipAmount,
            scheduledDate: effectiveScheduledDate,
            pricingRuleId: estimateData.pricingRuleId || null,
            pricingScope: estimateData.pricingScope || null,
            pricingVersion: estimateData.fareBreakdown?.pricingRule?.version ?? null,
            pricingSnapshot: estimateData.fareBreakdown?.pricingRule || null,
            fareBreakdownSnapshot: estimateData.fareBreakdown || null,
            advanceAmount: payload.advanceAmount,
            advancePaymentMethod: payload.advancePaymentMethod,
            advancePaymentStatus: payload.advancePaymentStatus,
            bookedFor: payload.bookedFor || 'SELF',
            bookedForName: payload.bookedForName || null,
            bookedForPhone: payload.bookedForPhone || null,
            bookedForEmail: payload.bookedForEmail || null,
        });

        const rideDetailData = createRentalRideDetailFormatter({
            bookingId,
            packageName: estimateData.packageName || payload.packageName || (payload.packageHours && payload.packageKms ? `${payload.packageHours} Hours ${payload.packageKms} KMs` : null),
            packageHours: payload.packageHours,
            packageKms: payload.packageKms,
            scheduledDate: effectiveScheduledDate,
            packageFare: estimateData.packageFare,
            extraKmCharge: estimateData.extraKmCharge,
            extraMinuteCharge: estimateData.extraMinuteCharge,
            packageDescription: estimateData.packageDescription || payload.packageDescription || `${payload.packageHours} hr / ${payload.packageKms} km package`,
            routeSummary: payload.pickupLocation.address,
        });

        const logData = rentalRideStatusLogFormatter({
            bookingId,
            status: rideDetailData.currentStage,
            note: rideDetailData.currentStage === 'BOOKED' ? 'Rental ride booked successfully.' : RENTAL_CREATED_LOG_NOTE,
            updatedByType: 'PASSENGER',
            updatedById: userId,
        });

        await prisma.$transaction(async (tx) => {
            await tx.booking.create({ data: bookingData });
            await tx.rentalRideDetail.create({ data: rideDetailData });
            await tx.rentalRideStatusLog.create({ data: logData });

            if (estimateData.couponId) {
                await tx.coupon.update({
                    where: { id: estimateData.couponId },
                    data: { isUsed: true, usedAt: new Date() },
                });
            } else {
                await upsertPromoUsage({
                    tx,
                    promoCodeId: estimateData.promoCodeId || null,
                    passengerId: userId,
                    bookingId,
                    discountAmount: estimateData.discount || 0,
                });
            }
        });

        const booking = await prisma.booking.findFirst({
            where: {
                bookingId: bookingId,
                passengerId: userId,
                bookingType: 'RENTAL',
                ...(user?.merchantId ? { merchantId: user.merchantId } : {}),
            },
            include: bookingInclude,
        });

        if (!payload?.skipDispatch) {
            await dispatchBookingToDrivers(booking.bookingId);
        }

        return returnFormatter(true, rentalRideBookedSuccessfullyMessage, rentalRideResponseFormatter(booking));
    } catch (error) {
        console.error('bookRentalRideHelper error :', error);
        return returnFormatter(false, rentalRideCreationFailedMessage, error);
    }
};

export const updateRentalRideHelper = async (user, body) => {
    try {
        const userId = resolveUserId(user);
        const validation = updateSchema.safeParse(body);

        if (!validation.success) {
            return returnFormatter(false, validationFailedMessage, validation.error.issues);
        }

        const payload = validation.data;
        const booking = await prisma.booking.findFirst({
            where: {
                bookingId: payload.bookingId,
                passengerId: userId,
                bookingType: 'RENTAL',
                ...(user?.merchantId ? { merchantId: user.merchantId } : {}),
            },
            include: {
                rentalRideDetail: true,
            },
        });

        if (!booking) {
            return returnFormatter(false, rentalRideNotFoundMessage, null);
        }

        if (
            booking.driverId ||
            !USER_UPDATE_ALLOWED_BOOKING_STATUSES.includes(booking.status)
        ) {
            return returnFormatter(false, rentalRideUpdateNotAllowedMessage, null);
        }

        const mergedPayload = {
            vehicleCategoryId: booking.vehicleCategoryId,
            pickupLocation: payload.pickupLocation || {
                latitude: Number(booking.pickupLat),
                longitude: Number(booking.pickupLong),
                address: booking.pickupAddress,
            },
            packageHours: payload.packageHours ?? booking.rentalRideDetail?.packageHours,
            packageKms: payload.packageKms ?? booking.rentalRideDetail?.packageKms,
            scheduledDate:
                payload.scheduledDate === undefined
                    ? booking.rentalRideDetail?.scheduledDate?.toISOString()
                    : payload.scheduledDate,
            promoCodeId:
                payload.promoCodeId === undefined
                    ? booking.promoCodeId
                    : payload.promoCodeId,
            tipAmount: payload.tipAmount ?? Number(booking.tipAmount || 0),
        };

        const estimateResult = await rentalRideFareEstimateHelper(user, mergedPayload);

        if (!estimateResult.status) {
            return estimateResult;
        }

        const estimateData = estimateResult.data;

        await prisma.$transaction(async (tx) => {
            await tx.booking.update({
                where: {
                    bookingId: payload.bookingId,
                },
                data: {
                    ...updateRentalRideBookingFormatter({
                        ...payload,
                        stateId: estimateData.stateId,
                    }),
                    estimatedDistance: estimateData.estimatedDistance,
                    bookingDuration: estimateData.estimatedDuration ?? null,
                    fare: estimateData.fare,
                    discount: estimateData.discount,
                    subtotal: estimateData.subtotal,
                    finalFare: estimateData.finalFare,
                    pricingRuleId: estimateData.pricingRuleId || booking.pricingRuleId || null,
                    pricingScope: estimateData.pricingScope || booking.pricingScope || null,
                    pricingVersion: estimateData.fareBreakdown?.pricingRule?.version ?? booking.pricingVersion ?? null,
                    pricingSnapshot: estimateData.fareBreakdown?.pricingRule || booking.pricingSnapshot || null,
                    fareBreakdownSnapshot: estimateData.fareBreakdown || booking.fareBreakdownSnapshot || null,
                },
            });

            await tx.rentalRideDetail.update({
                where: {
                    bookingId: payload.bookingId,
                },
                data: updateRentalRideDetailFormatter({
                    ...payload,
                    packageFare: estimateData.packageFare,
                    extraKmCharge: estimateData.extraKmCharge,
                    extraMinuteCharge: estimateData.extraMinuteCharge,
                    routeSummary: mergedPayload.pickupLocation.address,
                    packageDescription: `${mergedPayload.packageHours} hr / ${mergedPayload.packageKms} km package`,
                }),
            });

            await tx.rentalRideStatusLog.create({
                data: rentalRideStatusLogFormatter({
                    bookingId: payload.bookingId,
                    status: mergedPayload.scheduledDate ? 'SCHEDULED' : 'BOOKED',
                    note: RENTAL_UPDATED_LOG_NOTE,
                    updatedByType: 'PASSENGER',
                    updatedById: userId,
                }),
            });

            await upsertPromoUsage({
                tx,
                promoCodeId: mergedPayload.promoCodeId || null,
                passengerId: booking.passengerId,
                bookingId: payload.bookingId,
                discountAmount: estimateData.discount || 0,
            });
        });

        const updatedBooking = await prisma.booking.findFirst({
            where: {
                bookingId: payload.bookingId,
                passengerId: userId,
                bookingType: 'RENTAL',
            },
            include: bookingInclude,
        });

        return returnFormatter(true, rentalRideUpdatedSuccessfullyMessage, rentalRideResponseFormatter(updatedBooking));
    } catch (error) {
        console.error('updateRentalRideHelper error :', error);
        return returnFormatter(false, rentalRideUpdateFailedMessage, error);
    }
};

export const getRentalRideDetailsHelper = async (user, bookingId) => {
    try {
        const userId = resolveUserId(user);
        const validation = bookingIdSchema.safeParse({ bookingId });

        if (!validation.success) {
            return returnFormatter(false, validationFailedMessage, validation.error.issues);
        }

        const booking = await prisma.booking.findFirst({
            where: {
                bookingId: bookingId,
                passengerId: userId,
                bookingType: 'RENTAL',
                ...(user?.merchantId ? { merchantId: user.merchantId } : {}),
            },
            include: bookingInclude,
        });

        if (!booking) {
            return returnFormatter(false, rentalRideNotFoundMessage, null);
        }

        return returnFormatter(true, rentalRideFetchedSuccessfullyMessage, rentalRideResponseFormatter(booking));
    } catch (error) {
        console.error('getRentalRideDetailsHelper error :', error);
        return returnFormatter(false, rentalRideFetchFailedMessage, error);
    }
};

export const getRentalRideHistoryHelper = async (user, query = {}) => {
    try {
        const userId = resolveUserId(user);
        const page = Number(query?.page) || 1;
        const limit = Number(query?.limit) || 10;
        const skip = (page - 1) * limit;
        const search = query?.search?.trim() || "";

        let fromDate = undefined;
        let toDate = undefined;
        if (query?.fromDate) {
            const parsed = new Date(query.fromDate);
            if (!Number.isNaN(parsed.getTime())) {
                fromDate = parsed;
            }
        }
        if (query?.toDate) {
            const parsed = new Date(query.toDate);
            if (!Number.isNaN(parsed.getTime())) {
                const toDateEnd = new Date(parsed);
                toDateEnd.setHours(23, 59, 59, 999);
                toDate = toDateEnd;
            }
        }

        const where = {
            passengerId: userId,
            bookingType: 'RENTAL',
            ...(user?.merchantId ? { merchantId: user.merchantId } : {}),
        };

        if (fromDate || toDate) {
            where.createdAt = {
                ...(fromDate ? { gte: fromDate } : {}),
                ...(toDate ? { lte: toDate } : {}),
            };
        }

        if (search) {
            where.OR = [
                { bookingId: { contains: search, mode: 'insensitive' } },
                { displayId: { contains: search, mode: 'insensitive' } },
                { pickupAddress: { contains: search, mode: 'insensitive' } },
                { dropAddress: { contains: search, mode: 'insensitive' } }
            ];
        }

        const [bookings, total] = await Promise.all([
            prisma.booking.findMany({
                where,
                skip,
                take: limit,
                orderBy: {
                    createdAt: 'desc',
                },
                include: bookingInclude,
            }),
            prisma.booking.count({ where }),
        ]);

        return returnFormatter(
            true,
            rentalRideHistoryFetchedSuccessfullyMessage,
            {
                rows: rentalRideListResponseFormatter(bookings),
                summary: {
                    page,
                    limit,
                    total,
                    totalPages: Math.ceil(total / limit) || 1
                }
            }
        );
    } catch (error) {
        console.error('getRentalRideHistoryHelper error :', error);
        return returnFormatter(false, rentalRideHistoryFetchFailedMessage, error);
    }
};

export const cancelRentalRideHelper = async (user, body) => {
    try {
        const userId = resolveUserId(user);
        const validation = cancelSchema.safeParse(body);

        if (!validation.success) {
            return returnFormatter(false, validationFailedMessage, validation.error.issues);
        }

        const payload = validation.data;
        const resolvedReason = payload.cancellationReason
            || payload.cancelReason
            || payload.reason
            || body?.cancellationReason
            || body?.cancelReason
            || body?.reason
            || 'Cancelled by passenger';
        payload.cancellationReason = resolvedReason;
        payload.cancelReason = resolvedReason;
        payload.reason = resolvedReason;
        const booking = await prisma.booking.findFirst({
            where: {
                bookingId: payload.bookingId,
                passengerId: userId,
                bookingType: 'RENTAL',
                ...(user?.merchantId ? { merchantId: user.merchantId } : {}),
            },
            include: {
                rentalRideDetail: true,
            },
        });

        if (!booking) {
            return returnFormatter(false, rentalRideNotFoundMessage, null);
        }

        if (!PRE_START_CANCELLABLE_BOOKING_STATUSES.includes(booking.status)) {
            return returnFormatter(false, invalidRentalRideStatusMessage, null);
        }

        await prisma.$transaction(async (tx) => {
            await tx.booking.update({
                where: {
                    bookingId: payload.bookingId,
                },
                data: {
                    ...cancelRentalRideFormatter(payload),
                    cancelledAt: new Date(),
                },
            });

            await tx.rentalRideDetail.update({
                where: {
                    bookingId: payload.bookingId,
                },
                data: {
                    currentStage: 'CANCELLED',
                },
            });

            await tx.rentalRideStatusLog.create({
                data: rentalRideStatusLogFormatter({
                    bookingId: payload.bookingId,
                    status: 'CANCELLED',
                    note: payload.cancellationReason || RENTAL_CANCELLED_LOG_NOTE,
                    updatedByType: 'PASSENGER',
                    updatedById: userId,
                }),
            });

            await releaseRewardRedemptionForBooking({
                userId: userId,
                bookingId: payload.bookingId,
                tx,
            });

            await tx.booking.update({
                where: {
                    bookingId: payload.bookingId,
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
        });

        const cancelledBooking = await prisma.booking.findFirst({
            where: {
                bookingId: payload.bookingId,
                passengerId: userId,
                bookingType: 'RENTAL',
                ...(user?.merchantId ? { merchantId: user.merchantId } : {}),
            },
            include: bookingInclude,
        });

        await closeOpenBookingRequests(payload.bookingId, 'MISSED');
        const cancellationPayload = buildBookingCancellationPayload({
            bookingId: payload.bookingId,
            bookingType: cancelledBooking.bookingType,
            status: cancelledBooking.status,
            canceledBy: cancelledBooking.canceledBy,
            cancellationReason: cancelledBooking.cancellationReason || payload.cancellationReason,
            cancelledAt: cancelledBooking.cancelledAt,
            extra: {
                currentStage: cancelledBooking.rentalRideDetail?.currentStage || null,
                isPaused: false,
            },
        });
        realtimeService.emitToPassenger(userId, 'booking.cancelled', cancellationPayload);
        realtimeService.emitToBooking(payload.bookingId, 'booking.cancelled', cancellationPayload);

        return returnFormatter(true, rentalRideCancelledSuccessfullyMessage, rentalRideResponseFormatter(cancelledBooking));
    } catch (error) {
        console.error('cancelRentalRideHelper error :', error);
        return returnFormatter(false, rentalRideCancellationFailedMessage, error);
    }
};

export const getRentalRideStatusHelper = async (user, bookingId) => {
    try {
        const userId = resolveUserId(user);
        const rideResult = await getRentalRideDetailsHelper(user, bookingId);

        if (!rideResult.status) {
            return rideResult;
        }

        const booking = rideResult.data;
        return returnFormatter(true, rentalRideStatusFetchedSuccessfullyMessage, {
            bookingId: booking.bookingId,
            status: booking.status,
            currentStage: booking.rentalRideDetail?.currentStage || null,
            scheduledAt: booking.scheduledAt,
            driver: booking.driver || null,
        });
    } catch (error) {
        console.error('getRentalRideStatusHelper error :', error);
        return returnFormatter(false, rentalRideStatusFetchFailedMessage, error);
    }
};

export const getRentalRideTrackingHelper = async (user, bookingId) => {
    try {
        const userId = resolveUserId(user);
        const rideResult = await getRentalRideDetailsHelper(user, bookingId);

        if (!rideResult.status) {
            return rideResult;
        }

        const booking = rideResult.data;

        return returnFormatter(true, rentalRideTrackingFetchedSuccessfullyMessage, {
            bookingId: booking.bookingId,
            status: booking.status,
            currentStage: booking.rentalRideDetail?.currentStage || null,
            pickup: {
                address: booking.pickupAddress,
                latitude: booking.pickupLat,
                longitude: booking.pickupLong,
            },
            driver: booking.driver || null,
        });
    } catch (error) {
        console.error('getRentalRideTrackingHelper error :', error);
        return returnFormatter(false, rentalRideTrackingFetchFailedMessage, error);
    }
};

export const applyRentalRidePromoHelper = async (user, body) => {
    try {
        const userId = resolveUserId(user);
        if (!(await isPlatformFeatureEnabled('promo.code', true))) {
            return returnFormatter(false, promoCodeDisabledMessage, null);
        }

        const validationResult = applyPromoSchema.safeParse(body);

        if (!validationResult.success) {
            return returnFormatter(false, validationFailedMessage, validationResult.error.issues);
        }

        const { bookingId, promoCode, promoCodeId } = validationResult.data;
        const promoIdentifier = promoCode || promoCodeId;

        if (!promoIdentifier) {
            return returnFormatter(false, invalidPromoCodeMessage, null);
        }

        const booking = await prisma.booking.findFirst({
            where: {
                bookingId: bookingId,
                passengerId: userId,
                bookingType: 'RENTAL',
                ...(user?.merchantId ? { merchantId: user.merchantId } : {}),
            },
        });

        if (!booking) {
            return returnFormatter(false, rentalRideNotFoundMessage, null);
        }

        const promoExpiryThreshold = getExpiryLookupThreshold();
        const promo = await prisma.promoCode.findFirst({
            where: {
                ...(booking.merchantId ? { merchantId: booking.merchantId } : {}),
                isEnabled: true,
                expiryDate: { gte: promoExpiryThreshold },
                OR: [
                    { code: { equals: promoIdentifier, mode: 'insensitive' } },
                    { id: promoIdentifier },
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
                    ...(booking.passengerId ? { passengerId: booking.passengerId } : {}),
                },
            });
            const couponRecord = rawCouponRecord && !isExpiryDateExpired(rawCouponRecord.expiryDate) ? rawCouponRecord : null;

            if (couponRecord) {
                const baseAmount = toRound2(booking.subtotal || booking.fare || 0);
                const discount = promoDecimalTwo(Math.min(baseAmount, promoToNumber(couponRecord.discountValue)));
                const finalFare = promoDecimalTwo(Math.max(0, baseAmount + toRound2(booking.tipAmount || 0) - discount));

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
                        include: bookingInclude,
                    });
                });

                return returnFormatter(true, promoAppliedSuccessfullyMessage, rentalRideResponseFormatter(updated));
            }

            return returnFormatter(false, invalidPromoCodeMessage, null);
        }

        const serviceTypeId = await getRentalServiceTypeId();

        if (!serviceTypeId) {
            return returnFormatter(false, invalidPromoCodeMessage, null);
        }

        const passengerUsageCount = await prisma.adminPromoUsage.count({
            where: {
                promoCodeId: promo.id,
                passengerId: booking.passengerId,
            },
        });

        const applicability = validatePromoApplicability({
            promoCode: promo,
            serviceTypeId,
            bookingStateId: booking.stateId || null,
            bookingCityId: booking.pickupCityId || null,
            orderAmount: toRound2(booking.subtotal || booking.fare || 0),
            usedCount: promo._count?.usages || 0,
            usedByPassengerCount: passengerUsageCount,
        });

        if (!applicability.valid) {
            const message = applicability.message === 'Promo code is not valid for this location.'
                ? promoCodeLocationMismatchMessage
                : applicability.message;

            return returnFormatter(false, message || invalidPromoCodeMessage, null);
        }

        const baseAmount = toRound2(booking.subtotal || booking.fare || 0);
        const discount = calculatePromoDiscount({
            promoCode: promo,
            amount: baseAmount,
        });
        const finalFare = promoDecimalTwo(baseAmount + toRound2(booking.tipAmount || 0) - discount);

        const updated = await prisma.$transaction(async (tx) => {
            await tx.booking.update({
                where: { bookingId: bookingId },
                data: {
                    promoCodeId: promo.id,
                    discount,
                    finalFare,
                },
            });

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

            return tx.booking.findUnique({
                where: { bookingId: bookingId },
                include: bookingInclude,
            });
        });

        return returnFormatter(true, promoAppliedSuccessfullyMessage, rentalRideResponseFormatter(updated));
    } catch (error) {
        console.error('applyRentalRidePromoHelper error :', error);
        return returnFormatter(false, promoApplyFailedMessage, error);
    }
};

export const removeRentalRidePromoHelper = async (user, body) => {
    try {
        const userId = resolveUserId(user);
        const validationResult = removePromoSchema.safeParse(body);

        if (!validationResult.success) {
            return returnFormatter(false, validationFailedMessage, validationResult.error.issues);
        }

        const { bookingId } = validationResult.data;

        const booking = await prisma.booking.findFirst({
            where: {
                bookingId: bookingId,
                passengerId: userId,
                bookingType: 'RENTAL',
                ...(user?.merchantId ? { merchantId: user.merchantId } : {}),
            },
            include: bookingInclude,
        });

        if (!booking) {
            return returnFormatter(false, rentalRideNotFoundMessage, null);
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
                include: bookingInclude,
            });
        });

        return returnFormatter(true, promoRemovedSuccessfullyMessage, rentalRideResponseFormatter(updated));
    } catch (error) {
        console.error('removeRentalRidePromoHelper error :', error);
        return returnFormatter(false, promoRemoveFailedMessage, error);
    }
};

export const applyRentalRideRewardHelper = async (user, body) => {
    try {
        const userId = resolveUserId(user);
        const validationResult = applyRewardSchema.safeParse(body);

        if (!validationResult.success) {
            return returnFormatter(false, validationFailedMessage, validationResult.error.issues);
        }

        const { bookingId, coins } = validationResult.data;

        const booking = await prisma.booking.findFirst({
            where: {
                bookingId: bookingId,
                passengerId: userId,
                bookingType: 'RENTAL',
                ...(user?.merchantId ? { merchantId: user.merchantId } : {}),
            },
            include: bookingInclude,
        });

        if (!booking) {
            return returnFormatter(false, rentalRideNotFoundMessage, null);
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
                include: bookingInclude,
            });
        });

        return returnFormatter(true, rewardAppliedSuccessfullyMessage, rentalRideResponseFormatter(updated));
    } catch (error) {
        if (error?.rewardResult) {
            return error.rewardResult;
        }

        console.error('applyRentalRideRewardHelper error :', error);
        return returnFormatter(false, rewardApplyFailedMessage, error);
    }
};

export const removeRentalRideRewardHelper = async (user, body) => {
    try {
        const userId = resolveUserId(user);
        const validationResult = removeRewardSchema.safeParse(body);

        if (!validationResult.success) {
            return returnFormatter(false, validationFailedMessage, validationResult.error.issues);
        }

        const { bookingId } = validationResult.data;

        const booking = await prisma.booking.findFirst({
            where: {
                bookingId: bookingId,
                passengerId: userId,
                bookingType: 'RENTAL',
                ...(user?.merchantId ? { merchantId: user.merchantId } : {}),
            },
            include: bookingInclude,
        });

        if (!booking) {
            return returnFormatter(false, rentalRideNotFoundMessage, null);
        }

        const updated = await prisma.$transaction(async (tx) => {
            await releaseRewardRedemptionForBooking({
                userId: userId,
                bookingId,
                tx,
            });

            const finalFare = promoDecimalTwo(
                Number(booking.subtotal || booking.fare || 0) +
                Number(booking.tipAmount || 0) -
                Number(booking.discount || 0),
            );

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
                include: bookingInclude,
            });
        });

        return returnFormatter(true, rewardRemovedSuccessfullyMessage, rentalRideResponseFormatter(updated));
    } catch (error) {
        console.error('removeRentalRideRewardHelper error :', error);
        return returnFormatter(false, rewardRemoveFailedMessage, error);
    }
};

export const getRentalPackagesUserHelper = async (query = {}, merchantId = null) => {
    try {
        const resolvedMerchantId = String(merchantId || '').trim();
        const { latitude, longitude, cityId: queryCityId, stateId: queryStateId, vehicleCategoryId } = query;

        let resolvedCityId = queryCityId ? String(queryCityId).trim() : null;
        let resolvedStateId = queryStateId ? String(queryStateId).trim() : null;
        let resolvedCityObj = null;
        let resolvedStateObj = null;
        let resolvedBy = 'GLOBAL';

        // 1. Resolve Location via Lat/Lng if provided
        if (latitude && longitude && !isNaN(Number(latitude)) && !isNaN(Number(longitude))) {
            const userCoords = { latitude: Number(latitude), longitude: Number(longitude) };

            const activeCities = await prisma.city.findMany({
                where: { isActive: true },
                include: { state: true },
            });

            let closestCity = null;
            let minDistance = Infinity;

            for (const city of activeCities) {
                if (city.latitude !== null && city.longitude !== null) {
                    const cityCoords = { latitude: Number(city.latitude), longitude: Number(city.longitude) };
                    const dist = haversineDistance(userCoords, cityCoords);
                    if (dist < minDistance) {
                        minDistance = dist;
                        closestCity = city;
                    }
                }
            }

            // Accept nearest city if within 100km radius
            if (closestCity && minDistance <= 100) {
                resolvedCityId = closestCity.id;
                resolvedStateId = closestCity.stateId;
                resolvedCityObj = { id: closestCity.id, name: closestCity.name };
                resolvedStateObj = closestCity.state ? { id: closestCity.state.id, name: closestCity.state.name } : null;
                resolvedBy = 'LAT_LNG';
            }
        }

        // 2. Resolve City / State details if cityId is provided directly
        if (resolvedCityId && !resolvedCityObj) {
            const city = await prisma.city.findUnique({
                where: { id: resolvedCityId },
                include: { state: true },
            });
            if (city) {
                resolvedCityObj = { id: city.id, name: city.name };
                resolvedStateId = resolvedStateId || city.stateId;
                resolvedStateObj = city.state ? { id: city.state.id, name: city.state.name } : null;
                resolvedBy = resolvedBy === 'GLOBAL' ? 'CITY_ID' : resolvedBy;
            }
        }

        if (resolvedStateId && !resolvedStateObj) {
            const state = await prisma.state.findUnique({
                where: { id: resolvedStateId },
            });
            if (state) {
                resolvedStateObj = { id: state.id, name: state.name };
                resolvedBy = resolvedBy === 'GLOBAL' ? 'STATE_ID' : resolvedBy;
            }
        }

        // 3. Fetch RENTAL pricing rules for merchant
        const whereClause = {
            isActive: true,
            serviceType: { code: 'RENTAL' },
        };

        if (resolvedMerchantId) {
            whereClause.merchantId = resolvedMerchantId;
        }

        if (vehicleCategoryId) {
            whereClause.vehicleCategoryId = String(vehicleCategoryId).trim();
        }

        const pricingRules = await prisma.pricingRule.findMany({
            where: whereClause,
            include: {
                vehicleCategory: {
                    select: {
                        id: true,
                        name: true,
                        vehicleType: true,
                    },
                },
                city: {
                    select: {
                        id: true,
                        name: true,
                    },
                },
                state: {
                    select: {
                        id: true,
                        name: true,
                    },
                },
            },
        });

        // 4. Smart Scope Hierarchy Fallback (CITY -> STATE -> GLOBAL)
        let selectedRules = [];
        let matchedScope = 'GLOBAL';

        if (resolvedCityId) {
            const cityRules = pricingRules.filter((r) => r.scope === 'CITY' && r.cityId === resolvedCityId);
            if (cityRules.length > 0) {
                selectedRules = cityRules;
                matchedScope = 'CITY';
            }
        }

        if (selectedRules.length === 0 && resolvedStateId) {
            const stateRules = pricingRules.filter((r) => r.scope === 'STATE' && r.stateId === resolvedStateId);
            if (stateRules.length > 0) {
                selectedRules = stateRules;
                matchedScope = 'STATE';
            }
        }

        if (selectedRules.length === 0) {
            const globalRules = pricingRules.filter((r) => r.scope === 'GLOBAL' || (!r.cityId && !r.stateId));
            if (globalRules.length > 0) {
                selectedRules = globalRules;
                matchedScope = 'GLOBAL';
            } else {
                // If no global rules found, return all available rules for merchant
                selectedRules = pricingRules;
                matchedScope = 'ALL_AVAILABLE';
            }
        }

        // 5. Format Packages
        const packages = selectedRules.map((rule) => {
            const config = rule.pricingConfig || {};
            const fixedHours = Number(config.fixedHours || 0);
            const fixedKm = Number(config.fixedKm || 0);

            return {
                pricingRuleId: rule.pricingRuleId,
                packageName: config.packageName || `${fixedHours} hr / ${fixedKm} km package`,
                packageFare: Number(config.packageFare || 0),
                fixedHours,
                fixedKm,
                rateAfterFixedKm: Number(config.rateAfterFixedKm || 0),
                rateAfterFixedTime: Number(config.rateAfterFixedTime || 0),
                scope: rule.scope,
                vehicleCategory: rule.vehicleCategory
                    ? {
                        id: rule.vehicleCategory.id,
                        name: rule.vehicleCategory.name,
                    }
                    : null,
                city: rule.city ? { id: rule.city.id, name: rule.city.name } : resolvedCityObj,
                state: rule.state ? { id: rule.state.id, name: rule.state.name } : resolvedStateObj,
            };
        });

        // Sort packages by fixedHours then packageFare
        packages.sort((a, b) => a.fixedHours - b.fixedHours || a.packageFare - b.packageFare);

        return returnFormatter(true, 'Rental packages retrieved successfully', {
            locationContext: {
                resolvedBy,
                matchedScope,
                city: resolvedCityObj,
                state: resolvedStateObj,
            },
            packages,
        });
    } catch (error) {
        console.error('getRentalPackagesUserHelper error :', error);
        return returnFormatter(false, 'Failed to retrieve rental packages', error.message);
    }
};

