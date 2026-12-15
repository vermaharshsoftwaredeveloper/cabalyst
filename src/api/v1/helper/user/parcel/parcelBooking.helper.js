import { z } from 'zod';
import { randomUUID } from 'crypto';
import prisma from '../../../config/db.js';
import { returnFormatter } from '../../../formatters/common.formatter.js';
import { toRound2 } from '../../../utils/currency.js';
import { generateUniqueBookingDisplayId } from '../../../utils/displayId.util.js';
import { calculatePromoDiscount, promoDecimalTwo, promoToNumber, validatePromoApplicability } from '../../../utils/promoCode.js';
import { getExpiryLookupThreshold, isExpiryDateExpired } from '../../../utils/dateRange.util.js';
import {
    applyRewardRedemptionToBooking,
    releaseRewardRedemptionForBooking,
} from '../../common/reward/reward.helper.js';
import {
    getGoogleDrivingDistanceAndDuration,
    getReverseGeocode,
} from '../../../utils/geospatial.js';
import {
    buildPricingRuleSnapshot,
    getUserServiceTypeByCode,
    resolveApplicablePricingRule,
    resolveVehicleCategoryContext,
} from '../pricing/userPricingResolver.helper.js';
import { calculatePricingBreakdownFromRule } from '../pricing/userPricingCalculator.helper.js';

import {
    parcelFareEstimateFormatter,
    createParcelBookingFormatter,
    createParcelDetailFormatter,
    parcelStatusLogFormatter,
    parcelBookingResponseFormatter,
    parcelBookingListResponseFormatter,
    cancelParcelBookingFormatter,
    updateParcelDetailFormatter,
    updateParcelBookingFormatter
} from '../../../formatters/user/parcel/parcelBooking.formatter.js';
import { bookingTimelineResponseFormatter } from '../../../formatters/user/ride/rideTimeline.formatter.js';
import { dispatchBookingToDrivers } from '../../common/dispatch/bookingDispatch.helper.js';
import { syncDriverAvailability } from '../../common/dispatch/driverMatcher.helper.js';
import { closeOpenBookingRequests } from '../../common/dispatch/bookingRequestState.helper.js';
import { buildBookingCancellationPayload } from '../../common/bookingCancellation.helper.js';
import realtimeService from '../../../services/realtime.service.js';
import { assertPaymentMethodEnabled, isPlatformFeatureEnabled } from '../../common/platformFeature.helper.js';
import { resolveActivePlatformFeeConfig } from '../../admin/revenue/revenue.helper.js';

import {
    parcelFareEstimatedSuccessfullyMessage,
    parcelBookedSuccessfullyMessage,
    parcelFetchedSuccessfullyMessage,
    parcelHistoryFetchedSuccessfullyMessage,
    parcelCancelledSuccessfullyMessage,
    parcelStatusFetchedSuccessfullyMessage,
    validationFailedMessage,
    parcelBookingNotFoundMessage,
    invalidParcelBookingStatusMessage,
    senderDetailsRequiredMessage,
    pickupAndDropRequiredMessage,
    vehicleCategoryRequiredMessage,
    bookingIdRequiredMessage,
    passengerProfileNotFoundMessage,
    paymentMethodRequiredMessage,
    parcelCategoryRequiredMessage,
    parcelBookingCreationFailedMessage,
    parcelBookingFetchFailedMessage,
    parcelHistoryFetchFailedMessage,
    parcelBookingCancellationFailedMessage,
    parcelFareEstimateFailedMessage,
    parcelUpdatedSuccessfullyMessage,
    parcelUpdateNotAllowedMessage,
    parcelUpdateFailedMessage,
    pricingNotConfiguredMessage,
    promoAppliedSuccessfullyMessage,
    promoApplyFailedMessage,
    invalidPromoCodeMessage,
    promoCodeLocationMismatchMessage,
    promoRemovedSuccessfullyMessage,
    promoRemoveFailedMessage,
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
const parcelCategoryEnum = [
    'DOCUMENT',
    'SMALL_PACKAGE',
    'MEDIUM_PACKAGE',
    'LARGE_PACKAGE',
    'FRAGILE',
    'OTHER',
];
const payAtEnum = ['PICKUP', 'DROP'];

const locationSchema = z.object({
    latitude: z.coerce.number(),
    longitude: z.coerce.number(),
    address: z.string().min(1),
});

const fareEstimateSchema = z.object({
    vehicleCategoryId: z.string().min(1),
    stateId: z.string().optional(),
    pickupLocation: locationSchema,
    dropLocation: locationSchema,
    parcelCategory: z.enum(parcelCategoryEnum),
    parcelWeightText: z.string().optional(),
    promoCode: z.string().optional(),
    promoCodeId: z.string().optional(),
    parcelValue: z.coerce.number().optional().default(0),
    isFragile: z.coerce.boolean().optional().default(false),
    payAt: z.enum(payAtEnum).optional().default('PICKUP'),
    tipAmount: z.coerce.number().optional().default(0),
});

const createParcelBookingSchema = z.object({
    vehicleCategoryId: z.string().min(1),
    stateId: z.string().optional(),
    pickupLocation: locationSchema,
    dropLocation: locationSchema,
    paymentMethod: z.enum(paymentMethodEnum),
    senderName: z.string().optional(),
    senderPhone: z.string().optional(),
    receiverName: z.string().optional(),
    receiverPhone: z.string().optional(),
    pickupHouseNo: z.string().optional(),
    dropHouseNo: z.string().optional(),
    useMyContact: z.coerce.boolean().optional().default(false),
    parcelCategory: z.enum(parcelCategoryEnum),
    parcelWeightText: z.string().optional(),
    parcelInstruction: z.string().optional(),
    payAt: z.enum(payAtEnum).optional().default('PICKUP'),
    promoCode: z.string().optional(),
    promoCodeId: z.string().optional(),
    parcelValue: z.coerce.number().optional().default(0),
    isFragile: z.coerce.boolean().optional().default(false),
    advanceAmount: z.coerce.number().optional().nullable(),
    advancePaymentMethod: z.string().optional().nullable(),
    advancePaymentStatus: z.string().optional().nullable(),
    pickupDate: z.union([z.string(), z.date()]).optional().nullable(),
    skipDispatch: z.boolean().optional(),
    bookedFor: z.enum(['SELF', 'OTHER']).optional().default('SELF'),
    bookedForName: z.string().optional().nullable(),
    bookedForPhone: z.string().optional().nullable(),
    bookedForEmail: z.string().optional().nullable(),
    tipAmount: z.coerce.number().optional().default(0),
});

const cancelParcelBookingSchema = z.object({
    bookingId: z.string().min(1),
    cancellationReason: z.string().optional(),
    cancelReason: z.string().optional(),
    reason: z.string().optional(),
});

const applyPromoSchema = z.object({
    bookingId: z.string().min(1),
    promoCode: z.string().optional(),
    promoCodeId: z.string().optional(),
}).refine((data) => data.promoCode || data.promoCodeId, {
    message: 'promoCode or promoCodeId is required',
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
const USER_UPDATE_ALLOWED_BOOKING_STATUSES = ['SEARCHING', 'WAITING'];
const USER_UPDATE_ALLOWED_PARCEL_STAGES = ['BOOKED', 'SEARCHING_DRIVER'];
const PARCEL_CREATED_LOG_NOTE = 'Parcel booking created successfully.';
const PARCEL_UPDATED_LOG_NOTE = 'Parcel booking details updated by passenger.';
const PARCEL_CANCELLED_LOG_NOTE = 'Parcel booking cancelled by passenger.';

const decimalTwo = (value) => toRound2(value);
const toNumber = (value) => {
    if (value == null) return 0;
    if (typeof value === 'number') return value;
    if (typeof value?.toNumber === 'function') return value.toNumber();
    return Number(value);
};

const extractWeightKg = (parcelWeightText) => {
    if (!parcelWeightText) return 0;
    const match = String(parcelWeightText).match(/(\d+(\.\d+)?)/);
    return match ? Number(match[1]) : 0;
};

const buildPassengerDisplayName = (passengerProfile) => {
    const firstName = passengerProfile?.firstName?.trim() || '';
    const lastName = passengerProfile?.lastName?.trim() || '';
    return `${firstName} ${lastName}`.trim() || passengerProfile?.user?.fullName || null;
};

const resolveParcelState = async (pickupLocation, preferredStateId = null) => {
    try {
        if (preferredStateId) {
            const directState = await prisma.state.findUnique({
                where: { id: preferredStateId },
            });

            if (directState) {
                return directState;
            }
        }

        const reverseGeo = await getReverseGeocode(
            Number(pickupLocation.latitude),
            Number(pickupLocation.longitude),
        );

        if (!reverseGeo?.stateName) {
            return null;
        }

        return prisma.state.findFirst({
            where: {
                name: {
                    equals: reverseGeo.stateName,
                    mode: 'insensitive',
                },
            },
        });
    } catch (error) {
        console.warn('resolveParcelState fallback to default pricing:', error.message);
        return null;
    }
};

const getParcelServiceType = async () => getUserServiceTypeByCode('PARCEL');

const getParcelConfigNumber = (pricingConfig = {}, keys = [], fallback = 0) => {
    for (const key of keys) {
        if (pricingConfig?.[key] !== undefined && pricingConfig?.[key] !== null && pricingConfig?.[key] !== '') {
            return toNumber(pricingConfig[key]);
        }
    }

    return fallback;
};

const calculateParcelAddonChargesFromConfig = ({
    pricingConfig = {},
    parcelCategory,
    parcelWeightText,
    parcelValue = 0,
    isFragile = false,
    payAt = 'PICKUP',
}) => {
    const appliedCharges = [];
    const weightKg = extractWeightKg(parcelWeightText);
    const isFragileParcel = Boolean(isFragile) || parcelCategory === 'FRAGILE';

    const fragileItemSurcharge = getParcelConfigNumber(pricingConfig, ['fragileItemSurcharge', 'fragile_item_surcharge']);
    if (isFragileParcel && fragileItemSurcharge > 0) {
        appliedCharges.push({
            chargeCode: 'FRAGILE_ITEM_SURCHARGE',
            calculationType: 'FIXED',
            amount: decimalTwo(fragileItemSurcharge),
            thresholdValue: 0,
            unitValue: 1,
        });
    }

    const insuranceChargePer100 = getParcelConfigNumber(pricingConfig, ['insuranceChargePer100', 'insurancePer100', 'insurance_per_100']);
    if (Number(parcelValue) > 0 && insuranceChargePer100 > 0) {
        appliedCharges.push({
            chargeCode: 'INSURANCE_PER_100',
            calculationType: 'PER_UNIT',
            amount: decimalTwo(Math.ceil(Number(parcelValue || 0) / 100) * insuranceChargePer100),
            thresholdValue: 0,
            unitValue: 100,
        });
    }

    const weightSurchargePerKg = getParcelConfigNumber(pricingConfig, ['weightSurchargePerKg', 'weightSurcharge', 'weight_surcharge', 'weight_charge_per_kg']);
    if (weightKg > 0 && weightSurchargePerKg > 0) {
        appliedCharges.push({
            chargeCode: 'WEIGHT_SURCHARGE',
            calculationType: 'PER_UNIT',
            amount: decimalTwo(Math.ceil(weightKg) * weightSurchargePerKg),
            thresholdValue: 0,
            unitValue: 1,
        });
    }

    const codCharge = getParcelConfigNumber(pricingConfig, ['codCharge', 'cod_charge']);
    if (payAt === 'DROP' && codCharge > 0) {
        appliedCharges.push({
            chargeCode: 'COD_CHARGE',
            calculationType: 'FIXED',
            amount: decimalTwo(codCharge),
            thresholdValue: 0,
            unitValue: 1,
        });
    }

    return appliedCharges;
};

export const calculateParcelFare = async ({
    merchantId = null,
    vehicleCategory,
    pickupLocation,
    dropLocation,
    stateId = null,
    parcelCategory,
    parcelWeightText,
    parcelValue = 0,
    isFragile = false,
    payAt = 'PICKUP',
    tipAmount = 0,
}) => {
    const state = await resolveParcelState(pickupLocation, stateId);
    const parcelServiceType = await getParcelServiceType();

    if (!parcelServiceType) {
        return { errorMessage: pricingNotConfiguredMessage };
    }

    const pricingResolution = await resolveApplicablePricingRule({
        merchantId,
        stateId: state?.id || null,
        serviceTypeId: parcelServiceType.id,
        vehicleCategoryId: vehicleCategory.id,
    });

    if (!pricingResolution.status) {
        return { errorMessage: pricingNotConfiguredMessage };
    }

    const pricingRule = pricingResolution.data?.pricingRule;
    if (!pricingRule) {
        return { errorMessage: pricingNotConfiguredMessage };
    }

    const { distance, duration } = await getGoogleDrivingDistanceAndDuration(
        {
            latitude: Number(pickupLocation.latitude),
            longitude: Number(pickupLocation.longitude),
        },
        {
            latitude: Number(dropLocation.latitude),
            longitude: Number(dropLocation.longitude),
        },
        merchantId
    );

    const pricingBreakdown = calculatePricingBreakdownFromRule({
        pricingRule,
        distanceKm: distance,
        durationMin: duration,
    });

    const appliedCharges = calculateParcelAddonChargesFromConfig({
        pricingConfig: pricingRule.pricingConfig || {},
        parcelCategory,
        parcelWeightText,
        parcelValue,
        isFragile,
        payAt,
    });

    const platformFeeConfig = await resolveActivePlatformFeeConfig();
    const platformFee = platformFeeConfig.isActive && platformFeeConfig.platformFee > 0
        ? decimalTwo(platformFeeConfig.platformFee)
        : 0;
    const platformFeeGst = platformFee > 0 && platformFeeConfig.gstOnPlatformFee > 0
        ? decimalTwo((platformFee * platformFeeConfig.gstOnPlatformFee) / 100)
        : 0;
    const totalPlatformFee = decimalTwo(platformFee + platformFeeGst);

    const parcelHandlingCharge = decimalTwo(
        appliedCharges.reduce((sum, charge) => sum + toNumber(charge.amount), 0),
    );
    const subtotal = decimalTwo(pricingBreakdown.subtotal + parcelHandlingCharge);
    const discount = 0;
    const tip = decimalTwo(tipAmount || 0);
    const finalFare = decimalTwo(subtotal + tip - discount + totalPlatformFee);

    return {
        state: state
            ? {
                id: state.id,
                name: state.name,
            }
            : null,
        pricingId: pricingRule.pricingRuleId,
        pricingScope: pricingRule.scope,
        serviceType: {
            id: parcelServiceType.id,
            code: parcelServiceType.code,
            name: parcelServiceType.name,
        },
        estimatedDistance: decimalTwo(distance),
        estimatedDuration: Math.ceil(duration),
        fare: subtotal,
        discount,
        subtotal,
        platformFee,
        platformFeeGst,
        tipAmount: tip,
        finalFare,
        legacyVehicleCategoryId: pricingResolution.data?.legacyVehicleCategoryId || null,
        fareBreakdown: {
            ...pricingBreakdown,
            estimatedDistanceKm: decimalTwo(distance),
            estimatedDuration: Math.ceil(duration),
            durationMin: Math.ceil(duration),
            parcelHandlingCharge,
            appliedCharges,
            platformFee,
            platformFeeGst,
            tipAmount: tip,
            estimatedTotal: finalFare,
            pricingRule: buildPricingRuleSnapshot(pricingRule),
            revenue: {
                platformFee,
                gstOnPlatformFee: platformFeeConfig.gstOnPlatformFee,
                platformFeeGst,
            },
        },
    };
};

const resolveParcelPromoFareData = async ({
    userId = null,
    promoCode = null,
    promoCodeId = null,
    merchantId = null,
    stateId = null,
    cityId = null,
    subtotal = 0,
    tipAmount = 0,
    platformFee = 0,
}) => {
    const totalPlatform = Number(platformFee || 0);
    const promoIdentifier = promoCode || promoCodeId;
    if (!promoIdentifier) {
        return {
            promoCodeId: null,
            discount: 0,
            finalFare: promoDecimalTwo(Number(subtotal || 0) + Number(tipAmount || 0) + totalPlatform),
            promo: null,
            passengerUsageCount: 0,
        };
    }

    const promo = await prisma.promoCode.findFirst({
        where: {
            ...(merchantId ? { merchantId } : {}),
            isEnabled: true,
            expiryDate: { gte: new Date() },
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
        const couponRecord = await prisma.coupon.findFirst({
            where: {
                ...(merchantId ? { merchantId } : {}),
                isUsed: false,
                expiryDate: { gte: new Date() },
                OR: [
                    { id: promoIdentifier },
                    { couponCode: { equals: promoIdentifier, mode: 'insensitive' } },
                ],
                ...(userId ? { passengerId: userId } : {}),
            },
        });

        if (couponRecord) {
            const baseAmount = Number(subtotal || 0);
            const discount = promoDecimalTwo(Math.min(baseAmount, promoToNumber(couponRecord.discountValue)));
            const finalFare = promoDecimalTwo(
                Math.max(0, Number(subtotal || 0) + Number(tipAmount || 0) + totalPlatform - discount),
            );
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

        return { errorMessage: invalidPromoCodeMessage };
    }

    const parcelServiceType = await getParcelServiceType();
    const serviceTypeId = parcelServiceType?.id || promo.serviceTypeId;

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
        serviceTypeId,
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

        return { errorMessage: message || invalidPromoCodeMessage };
    }

    const discount = calculatePromoDiscount({
        promoCode: promo,
        amount: Number(subtotal || 0),
    });

    return {
        promoCodeId: promo.id,
        discount,
        finalFare: promoDecimalTwo(
            Math.max(0, Number(subtotal || 0) + Number(tipAmount || 0) + totalPlatform - discount),
        ),
        promo,
        passengerUsageCount,
    };
};

const createParcelBookingId = () => `PARCEL_${Date.now()}_${randomUUID().slice(0, 8)}`;

const bookingInclude = {
    vehicleCategory: true,
    promoCode: true,
    parcelDetail: true,
    parcelLogs: {
        orderBy: {
            createdAt: 'desc',
        },
    },
};

export const fareEstimateParcelHelper = async (user, body) => {
    try {
        if (!(await isPlatformFeatureEnabled('service.parcel_delivery', true))) {
            return returnFormatter(false, serviceCurrentlyDisabledMessage, null);
        }

        const validationResult = fareEstimateSchema.safeParse(body);

        if (!validationResult.success) {
            return returnFormatter(false, validationFailedMessage, validationResult.error.issues);
        }

        const {
            vehicleCategoryId,
            pickupLocation,
            dropLocation,
            parcelCategory,
            stateId,
            parcelWeightText,
            promoCode,
            promoCodeId,
            parcelValue,
            isFragile,
            payAt,
        } = validationResult.data;

        if (!pickupLocation || !dropLocation) {
            return returnFormatter(false, pickupAndDropRequiredMessage, null);
        }

        if (!vehicleCategoryId) {
            return returnFormatter(false, vehicleCategoryRequiredMessage, null);
        }

        if (!parcelCategory) {
            return returnFormatter(false, parcelCategoryRequiredMessage, null);
        }

        let categoryContext = await resolveVehicleCategoryContext(vehicleCategoryId);
        let vehicleCategory = categoryContext?.vehicleCategory || null;

        if (!vehicleCategory) {
            vehicleCategory = await prisma.vehicleCategory.findUnique({
                where: { id: vehicleCategoryId },
            });
            if (!vehicleCategory) {
                vehicleCategory = await prisma.vehicleCategoryMaster.findUnique({
                    where: { id: vehicleCategoryId },
                });
            }
        }

        if (!vehicleCategory) {
            return returnFormatter(false, vehicleCategoryRequiredMessage, null);
        }

        const tipAmount = validationResult.data.tipAmount || 0;

        const fareData = await calculateParcelFare({
            merchantId: user?.merchantId || null,
            vehicleCategory,
            pickupLocation,
            dropLocation,
            parcelCategory,
            stateId,
            parcelWeightText,
            parcelValue,
            isFragile,
            payAt,
            tipAmount,
        });

        if (fareData.errorMessage) {
            return returnFormatter(false, fareData.errorMessage, null);
        }
        const promoFareData = await resolveParcelPromoFareData({
            userId: resolveUserId(user),
            promoCode: promoCode || promoCodeId || null,
            promoCodeId: promoCodeId || promoCode || null,
            merchantId: user?.merchantId || null,
            stateId: fareData.state?.id || null,
            cityId: null,
            subtotal: fareData.subtotal,
            tipAmount,
        });

        if (promoFareData.errorMessage) {
            return returnFormatter(false, promoFareData.errorMessage, null);
        }

        const formattedRequest = parcelFareEstimateFormatter({
            pickupLocation,
            dropLocation,
            vehicleCategoryId,
            parcelCategory,
            parcelWeightText,
            promoCodeId,
            parcelValue,
            isFragile,
            payAt,
            tipAmount,
        });

        return returnFormatter(true, parcelFareEstimatedSuccessfullyMessage, {
            ...formattedRequest,
            ...fareData,
            couponId: promoFareData.couponId || null,
            discount: promoFareData.discount,
            finalFare: promoFareData.finalFare,
            appliedPromo: promoFareData.promo
                ? {
                    id: promoFareData.promo.id,
                    code: promoFareData.promo.code,
                    title: promoFareData.promo.title,
                    discountAmount: promoFareData.discount,
                    isCoupon: false,
                }
                : promoFareData.coupon
                    ? {
                        id: promoFareData.coupon.id,
                        couponId: promoFareData.coupon.id,
                        code: promoFareData.coupon.couponCode,
                        title: promoFareData.coupon.title || null,
                        discountType: 'FIXED',
                        discountValue: promoToNumber(promoFareData.coupon.discountValue),
                        maxDiscountAmount: promoToNumber(promoFareData.coupon.discountValue),
                        discountAmount: promoFareData.discount,
                        isCoupon: true,
                    }
                    : null,
        });
    } catch (error) {
        console.error('fareEstimateParcelHelper error :', error);
        return returnFormatter(false, parcelFareEstimateFailedMessage, error);
    }
};

export const bookParcelHelper = async (user, body) => {
    try {
        if (!(await isPlatformFeatureEnabled('service.parcel_delivery', true))) {
            return returnFormatter(false, serviceCurrentlyDisabledMessage, null);
        }

        const validationResult = createParcelBookingSchema.safeParse(body);

        if (!validationResult.success) {
            return returnFormatter(false, validationFailedMessage, validationResult.error.issues);
        }

        const passengerProfile = await prisma.passengerProfile.findUnique({
            where: { passengerId: resolveUserId(user) },
            include: { user: true },
        });

        if (!passengerProfile) {
            return returnFormatter(false, passengerProfileNotFoundMessage, null);
        }

        const validatedData = validationResult.data;

          const {
              vehicleCategoryId,
              stateId,
              pickupLocation,
              dropLocation,
            paymentMethod,
            senderName,
            senderPhone,
            receiverName,
            receiverPhone,
            pickupHouseNo,
            dropHouseNo,
            useMyContact,
            parcelCategory,
            parcelWeightText,
            parcelInstruction,
            payAt,
            promoCode,
            promoCodeId,
              parcelValue,
              isFragile,
              advanceAmount,
              advancePaymentMethod,
              advancePaymentStatus,
              pickupDate,
              skipDispatch,
          } = validatedData;

          const paymentGate = await assertPaymentMethodEnabled(paymentMethod, paymentMethodDisabledMessage);
          if (!paymentGate.status) {
              return paymentGate;
          }

          if (!pickupLocation || !dropLocation) {
            return returnFormatter(false, pickupAndDropRequiredMessage, null);
        }

        if (!vehicleCategoryId) {
            return returnFormatter(false, vehicleCategoryRequiredMessage, null);
        }

        if (!paymentMethod) {
            return returnFormatter(false, paymentMethodRequiredMessage, null);
        }

        if (!parcelCategory) {
            return returnFormatter(false, parcelCategoryRequiredMessage, null);
        }

        const effectiveSenderName = useMyContact
            ? (senderName || buildPassengerDisplayName(passengerProfile))
            : senderName;
        const effectiveSenderPhone = useMyContact
            ? (senderPhone || passengerProfile.user?.phoneNo || null)
            : senderPhone;

        if (!effectiveSenderName || !effectiveSenderPhone) {
            return returnFormatter(false, senderDetailsRequiredMessage, null);
        }

        let categoryContext = await resolveVehicleCategoryContext(vehicleCategoryId);
        let vehicleCategory = categoryContext?.vehicleCategory || null;

        if (!vehicleCategory) {
            vehicleCategory = await prisma.vehicleCategory.findUnique({
                where: { id: vehicleCategoryId },
            });
            if (!vehicleCategory) {
                vehicleCategory = await prisma.vehicleCategoryMaster.findUnique({
                    where: { id: vehicleCategoryId },
                });
            }
        }

        if (!vehicleCategory) {
            return returnFormatter(false, vehicleCategoryRequiredMessage, null);
        }

        const tipAmount = Number(validationResult.data.tipAmount || 0);

        const fareData = await calculateParcelFare({
            merchantId: user?.merchantId || null,
            vehicleCategory,
            pickupLocation,
            dropLocation,
            parcelCategory,
            stateId,
            parcelWeightText,
            parcelValue,
            isFragile,
            payAt,
            tipAmount,
        });

        if (fareData.errorMessage) {
            return returnFormatter(false, fareData.errorMessage, null);
        }
        const promoFareData = await resolveParcelPromoFareData({
            userId: resolveUserId(user),
            promoCode: promoCode || promoCodeId || null,
            promoCodeId: promoCodeId || promoCode || null,
            merchantId: user?.merchantId || null,
            stateId: fareData.state?.id || null,
            cityId: null,
            subtotal: fareData.subtotal,
            tipAmount,
            platformFee: decimalTwo((fareData.platformFee || 0) + (fareData.platformFeeGst || 0)),
        });

        if (promoFareData.errorMessage) {
            return returnFormatter(false, promoFareData.errorMessage, null);
        }

        const bookingId = createParcelBookingId();
        const displayId = await generateUniqueBookingDisplayId('PARCEL', prisma);

        const generatedRideOtp = Math.floor(1000 + Math.random() * 9000).toString();
        const pickupOtp = null;
        const deliveryOtp = null;

        const effectiveVehicleCategoryId = fareData.legacyVehicleCategoryId || categoryContext?.legacyVehicleCategoryId || vehicleCategory.id;

        const booking = await prisma.$transaction(async (tx) => {
            const createdBooking = await tx.booking.create({
                data: {
                    ...createParcelBookingFormatter({
                        bookingId,
                        passengerId: resolveUserId(user),
                        merchantId: user?.merchantId || null,
                        vehicleCategoryId: effectiveVehicleCategoryId,
                        pickupLocation,
                        dropLocation,
                        paymentMethod,
                        estimatedDistance: fareData.estimatedDistance,
                        bookingDuration: fareData.estimatedDuration ?? null,
                        fare: fareData.fare,
                        discount: promoFareData.discount,
                        subtotal: fareData.subtotal,
                        tipAmount,
                        finalFare: promoFareData.finalFare,
                        promoCodeId: promoFareData.promoCodeId,
                        pricingRuleId: fareData.pricingId || null,
                        pricingScope: fareData.pricingScope || null,
                        pricingVersion: fareData.fareBreakdown?.pricingRule?.version ?? null,
                        pricingSnapshot: {
                            ...(fareData.fareBreakdown?.pricingRule || {}),
                            revenue: fareData.fareBreakdown?.revenue || undefined,
                        },
                        fareBreakdownSnapshot: {
                            ...fareData.fareBreakdown,
                            discount: promoFareData.discount,
                            platformFee: decimalTwo(fareData.platformFee || 0),
                            platformFeeGst: decimalTwo(fareData.platformFeeGst || 0),
                            tipAmount,
                            finalFare: promoFareData.finalFare,
                        },
                        advanceAmount: advanceAmount != null ? advanceAmount : null,
                        advancePaymentMethod: advancePaymentMethod || null,
                        advancePaymentStatus: advancePaymentStatus || null,
                        pickupDate: pickupDate || null,
                    }),
                    displayId,
                    startOtp: generatedRideOtp,
                    bookedFor: (validationResult.data.bookedFor && validationResult.data.bookedFor !== 'SELF') ? validationResult.data.bookedFor : (useMyContact ? 'SELF' : 'OTHER'),
                    bookedForName: validationResult.data.bookedForName || (useMyContact ? effectiveSenderName : receiverName || null),
                    bookedForPhone: validationResult.data.bookedForPhone || (useMyContact ? effectiveSenderPhone : receiverPhone || null),
                    bookedForEmail: validationResult.data.bookedForEmail || null,
                },
            });

            await tx.parcelBookingDetail.create({
                data: createParcelDetailFormatter({
                    bookingId,
                    senderName: effectiveSenderName,
                    senderPhone: effectiveSenderPhone,
                    receiverName,
                    receiverPhone,
                    pickupHouseNo,
                    dropHouseNo,
                    useMyContact,
                    parcelCategory,
                    parcelWeightText,
                    parcelInstruction,
                    payAt,
                    parcelValue,
                    isFragile,
                    pickupOtp,
                    deliveryOtp,
                    pricingSnapshot: fareData.fareBreakdown,
                }),
            });

            await tx.parcelStatusLog.create({
                data: parcelStatusLogFormatter({
                    bookingId,
                    status: 'BOOKED',
                    note: PARCEL_CREATED_LOG_NOTE,
                    updatedByType: 'PASSENGER',
                    updatedById: resolveUserId(user),
                }),
            });

            if (promoFareData.couponId) {
                await tx.coupon.update({
                    where: { id: promoFareData.couponId },
                    data: { isUsed: true, usedAt: new Date() },
                });
            } else if (promoFareData.promoCodeId) {
                await tx.adminPromoUsage.upsert({
                    where: { bookingId },
                    create: {
                        promoCodeId: promoFareData.promoCodeId,
                        passengerId: resolveUserId(user),
                        bookingId,
                        discountAmount: promoFareData.discount,
                    },
                    update: {
                        promoCodeId: promoFareData.promoCodeId,
                        passengerId: resolveUserId(user),
                        discountAmount: promoFareData.discount,
                        usedAt: new Date(),
                    },
                });
            }

            return tx.booking.findUnique({
                where: { bookingId: bookingId },
                include: bookingInclude,
            });
        }, { maxWait: 10000, timeout: 30000 });

        if (!skipDispatch && booking.status !== 'PAYMENT_REQUIRED') {
            await dispatchBookingToDrivers(booking.bookingId);
        }

        return returnFormatter(
            true,
            parcelBookedSuccessfullyMessage,
            parcelBookingResponseFormatter(booking),
        );
    } catch (error) {
        console.error('bookParcelHelper error :', error);
        return returnFormatter(false, parcelBookingCreationFailedMessage, error);
    }
};


export const updateParcelHelper = async (user, body) => {
    try {
        const { bookingId } = body;

        if (!bookingId) {
            return returnFormatter(false, bookingIdRequiredMessage, null);
        }

        const booking = await prisma.booking.findFirst({
            where: {
                bookingId: bookingId,
                passengerId: resolveUserId(user),
                bookingType: 'PARCEL',
                ...(user?.merchantId ? { merchantId: user.merchantId } : {}),
            },
            include: { parcelDetail: true },
        });

        if (!booking) {
            return returnFormatter(false, parcelBookingNotFoundMessage, null);
        }

        // ❗ update allowed check
        if (
            booking.driverId ||
            !USER_UPDATE_ALLOWED_BOOKING_STATUSES.includes(booking.status) ||
            (booking.parcelStage && !USER_UPDATE_ALLOWED_PARCEL_STAGES.includes(booking.parcelStage))
        ) {
            return returnFormatter(false, parcelUpdateNotAllowedMessage, null);
        }

        // fare recalc (if needed)
        let fareData = null;
        let promoFareData = null;
        if (
            body.pickupLocation ||
            body.dropLocation ||
            body.parcelCategory ||
            body.parcelWeightText ||
            body.parcelValue !== undefined ||
            body.isFragile !== undefined ||
            body.payAt
        ) {
            let vehicleCategory = await prisma.vehicleCategory.findUnique({
                where: { id: booking.vehicleCategoryId },
            });

            if (!vehicleCategory) {
                const catContext = await resolveVehicleCategoryContext(booking.vehicleCategoryId);
                vehicleCategory = catContext?.vehicleCategory || null;
            }

            if (!vehicleCategory) {
                return returnFormatter(false, vehicleCategoryRequiredMessage, null);
            }

            fareData = await calculateParcelFare({
                merchantId: user?.merchantId || null,
                vehicleCategory,
                pickupLocation: body.pickupLocation || {
                    latitude: booking.pickupLat,
                    longitude: booking.pickupLong,
                    address: booking.pickupAddress,
                },
                dropLocation: body.dropLocation || {
                    latitude: booking.dropLat,
                    longitude: booking.dropLong,
                    address: booking.dropAddress,
                },
                parcelCategory: body.parcelCategory || booking.parcelDetail.parcelCategory,
                stateId: body.stateId || booking.stateId || null,
                parcelWeightText: body.parcelWeightText || booking.parcelDetail.parcelWeightText,
                parcelValue: body.parcelValue ?? booking.parcelDetail.parcelValue,
                isFragile: body.isFragile ?? booking.parcelDetail.isFragile,
                payAt: body.payAt || booking.parcelDetail.payAt,
            });

            if (fareData.errorMessage) {
                return returnFormatter(false, fareData.errorMessage, null);
            }
        }

        const effectivePromoCodeId = body.promoCodeId !== undefined
            ? body.promoCodeId || null
            : booking.promoCodeId || null;

        if (fareData || body.promoCodeId !== undefined) {
            promoFareData = await resolveParcelPromoFareData({
                userId: resolveUserId(user),
                promoCodeId: effectivePromoCodeId,
                merchantId: user?.merchantId || null,
                stateId: fareData?.state?.id || booking.stateId || null,
                cityId: booking.pickupCityId || null,
                subtotal: decimalTwo(fareData?.subtotal ?? booking.subtotal ?? 0),
                tipAmount: decimalTwo(booking.tipAmount || 0),
            });

            if (promoFareData?.errorMessage) {
                return returnFormatter(false, promoFareData.errorMessage, null);
            }
        }

        const updated = await prisma.$transaction(async (tx) => {
            await tx.booking.update({
                where: { bookingId: bookingId },
                data: {
                    ...updateParcelBookingFormatter(body),
                    ...(fareData && {
                        estimatedDistance: fareData.estimatedDistance,
                        bookingDuration: fareData.estimatedDuration ?? null,
                        fare: fareData.fare,
                        subtotal: fareData.subtotal,
                        discount: promoFareData ? promoFareData.discount : fareData.discount,
                        finalFare: promoFareData ? promoFareData.finalFare : fareData.finalFare,
                        promoCodeId: promoFareData ? promoFareData.promoCodeId : booking.promoCodeId,
                        pricingRuleId: fareData.pricingId || booking.pricingRuleId || null,
                        pricingScope: fareData.pricingScope || booking.pricingScope || null,
                        pricingVersion: fareData.fareBreakdown?.pricingRule?.version ?? booking.pricingVersion ?? null,
                        pricingSnapshot: fareData.fareBreakdown?.pricingRule || booking.pricingSnapshot || null,
                        fareBreakdownSnapshot: fareData.fareBreakdown || booking.fareBreakdownSnapshot || null,
                    }),
                },
            });

            await tx.parcelBookingDetail.update({
                where: { bookingId },
                data: {
                    ...updateParcelDetailFormatter(body),
                    ...(fareData ? { pricingSnapshot: fareData.fareBreakdown } : {}),
                },
            });

            await tx.parcelStatusLog.create({
                data: parcelStatusLogFormatter({
                    bookingId,
                    status: booking.parcelStage || 'BOOKED',
                    note: PARCEL_UPDATED_LOG_NOTE,
                    updatedByType: 'PASSENGER',
                    updatedById: resolveUserId(user),
                }),
            });

            if (promoFareData) {
                if (promoFareData.promoCodeId) {
                    await tx.adminPromoUsage.upsert({
                        where: { bookingId },
                        create: {
                            promoCodeId: promoFareData.promoCodeId,
                            passengerId: booking.passengerId,
                            bookingId,
                            discountAmount: promoFareData.discount,
                        },
                        update: {
                            promoCodeId: promoFareData.promoCodeId,
                            passengerId: booking.passengerId,
                            discountAmount: promoFareData.discount,
                            usedAt: new Date(),
                        },
                    });
                } else {
                    await tx.adminPromoUsage.deleteMany({
                        where: { bookingId },
                    });
                }
            }

            return tx.booking.findUnique({
                where: { bookingId: bookingId },
                include: bookingInclude,
            });
        });

        return returnFormatter(true, parcelUpdatedSuccessfullyMessage, parcelBookingResponseFormatter(updated));
    } catch (error) {
        return returnFormatter(false, parcelUpdateFailedMessage, error);
    }
};


export const getParcelDetailsHelper = async (user, bookingId) => {
    try {
        if (!bookingId) {
            return returnFormatter(false, bookingIdRequiredMessage, null);
        }

        const booking = await prisma.booking.findFirst({
            where: {
                bookingId: bookingId,
                passengerId: resolveUserId(user),
                bookingType: 'PARCEL',
                ...(user?.merchantId ? { merchantId: user.merchantId } : {}),
            },
            include: bookingInclude,
        });

        if (!booking) {
            return returnFormatter(false, parcelBookingNotFoundMessage, null);
        }

        return returnFormatter(
            true,
            parcelFetchedSuccessfullyMessage,
            parcelBookingResponseFormatter(booking),
        );
    } catch (error) {
        console.error('getParcelDetailsHelper error :', error);
        return returnFormatter(false, parcelBookingFetchFailedMessage, error);
    }
};



export const getParcelHistoryHelper = async (user, query = {}) => {
    try {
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
            passengerId: resolveUserId(user),
            bookingType: 'PARCEL',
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
                { dropAddress: { contains: search, mode: 'insensitive' } },
                {
                    parcelDetail: {
                        is: {
                            OR: [
                                { receiverName: { contains: search, mode: 'insensitive' } },
                                { receiverPhone: { contains: search, mode: 'insensitive' } },
                                { senderName: { contains: search, mode: 'insensitive' } },
                                { senderPhone: { contains: search, mode: 'insensitive' } }
                            ]
                        }
                    }
                }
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
            parcelHistoryFetchedSuccessfullyMessage,
            {
                rows: parcelBookingListResponseFormatter(bookings),
                summary: {
                    page,
                    limit,
                    total,
                    totalPages: Math.ceil(total / limit) || 1
                }
            },
        );
    } catch (error) {
        console.error('getParcelHistoryHelper error :', error);
        return returnFormatter(false, parcelHistoryFetchFailedMessage, error);
    }
};

export const cancelParcelHelper = async (user, body) => {
    try {
        const validationResult = cancelParcelBookingSchema.safeParse(body);

        if (!validationResult.success) {
            return returnFormatter(false, validationFailedMessage, validationResult.error.issues);
        }

        const { bookingId } = validationResult.data;
        const cancellationReason = validationResult.data.cancellationReason
            || validationResult.data.cancelReason
            || validationResult.data.reason
            || body?.cancellationReason
            || body?.cancelReason
            || body?.reason
            || 'Cancelled by passenger';

        if (!bookingId) {
            return returnFormatter(false, bookingIdRequiredMessage, null);
        }

        const booking = await prisma.booking.findFirst({
            where: {
                bookingId: bookingId,
                passengerId: resolveUserId(user),
                bookingType: 'PARCEL',
                ...(user?.merchantId ? { merchantId: user.merchantId } : {}),
            },
            include: {
                parcelDetail: true,
            },
        });

        if (!booking) {
            return returnFormatter(false, parcelBookingNotFoundMessage, null);
        }

        const cancellableStatuses = ['SEARCHING', 'WAITING', 'ACCEPTED', 'ARRIVED', 'SCHEDULED', 'SCHEDULED_CONFIRMED'];
        const cancellableStages = [
            'BOOKED',
            'SCHEDULED',
            'SEARCHING_DRIVER',
            'DRIVER_ASSIGNED',
            'DRIVER_EN_ROUTE',
            'DRIVER_ARRIVED_PICKUP',
        ];

        const currentStatus = String(booking.status || '').toUpperCase();
        const currentStage = String(booking.parcelDetail?.currentStage || booking.parcelStage || '').toUpperCase();

        if (
            !cancellableStatuses.includes(currentStatus) ||
            (currentStage && !cancellableStages.includes(currentStage))
        ) {
            return returnFormatter(false, invalidParcelBookingStatusMessage, null);
        }

        const updatedBooking = await prisma.$transaction(async (tx) => {
            await tx.booking.update({
                where: { bookingId: bookingId },
                data: cancelParcelBookingFormatter({ cancellationReason }),
            });

            await tx.parcelBookingDetail.update({
                where: { bookingId },
                data: {
                    currentStage: 'CANCELLED',
                },
            });

            await tx.parcelStatusLog.create({
                data: parcelStatusLogFormatter({
                    bookingId,
                    status: 'CANCELLED',
                    note: cancellationReason || PARCEL_CANCELLED_LOG_NOTE,
                    updatedByType: 'PASSENGER',
                    updatedById: resolveUserId(user),
                }),
            });

            await releaseRewardRedemptionForBooking({
                userId: resolveUserId(user),
                bookingId,
                tx,
            });

            await tx.booking.update({
                where: { bookingId: bookingId },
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
                include: bookingInclude,
            });
        });

        await closeOpenBookingRequests(bookingId, 'MISSED');
        const cancellationPayload = buildBookingCancellationPayload({
            bookingId,
            bookingType: updatedBooking.bookingType,
            status: updatedBooking.status,
            canceledBy: updatedBooking.canceledBy,
            cancellationReason: updatedBooking.cancellationReason,
            cancelledAt: updatedBooking.cancelledAt,
            extra: {
                currentStage: updatedBooking.parcelStage || null,
                isPaused: false,
            },
        });
        realtimeService.emitToPassenger(resolveUserId(user), 'booking.cancelled', cancellationPayload);
        realtimeService.emitToBooking(bookingId, 'booking.cancelled', cancellationPayload);

        return returnFormatter(
            true,
            parcelCancelledSuccessfullyMessage,
            parcelBookingResponseFormatter(updatedBooking),
        );
    } catch (error) {
        console.error('cancelParcelHelper error :', error);
        return returnFormatter(false, parcelBookingCancellationFailedMessage, error);
    }
};

export const getParcelStatusHelper = async (user, bookingId) => {
    try {
        if (!bookingId) {
            return returnFormatter(false, bookingIdRequiredMessage, null);
        }

        const booking = await prisma.booking.findFirst({
            where: {
                bookingId: bookingId,
                passengerId: resolveUserId(user),
                bookingType: 'PARCEL',
                ...(user?.merchantId ? { merchantId: user.merchantId } : {}),
            },
            include: {
                parcelDetail: true,
                parcelLogs: {
                    orderBy: {
                        createdAt: 'desc',
                    },
                },
            },
        });

        if (!booking) {
            return returnFormatter(false, parcelBookingNotFoundMessage, null);
        }

        return returnFormatter(true, parcelStatusFetchedSuccessfullyMessage, {
            bookingId: booking.bookingId,
            status: booking.status,
            parcelStage: booking.parcelStage,
            paymentStatus: booking.paymentStatus,
            cancellationReason: booking.cancellationReason,
            currentStage: booking.parcelDetail?.currentStage || booking.parcelStage,
            logs: booking.parcelLogs,
            timeline: bookingTimelineResponseFormatter(booking.parcelLogs || []),
        });
    } catch (error) {
        console.error('getParcelStatusHelper error :', error);
        return returnFormatter(false, parcelBookingFetchFailedMessage, error);
    }
};

export const applyParcelPromoHelper = async (user, body) => {
    try {
        if (!(await isPlatformFeatureEnabled('promo.code', true))) {
            return returnFormatter(false, promoCodeDisabledMessage, null);
        }

        const validationResult = applyPromoSchema.safeParse(body);

        if (!validationResult.success) {
            return returnFormatter(false, validationFailedMessage, validationResult.error.issues);
        }

        const { bookingId, promoCode, promoCodeId } = validationResult.data;
        const promoIdentifier = promoCode || promoCodeId;

        const booking = await prisma.booking.findFirst({
            where: {
                bookingId: bookingId,
                passengerId: resolveUserId(user),
                bookingType: 'PARCEL',
                ...(user?.merchantId ? { merchantId: user.merchantId } : {}),
            },
            include: {
                parcelDetail: true,
            },
        });

        if (!booking) {
            return returnFormatter(false, parcelBookingNotFoundMessage, null);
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
                    ...(booking.passengerId ? { passengerId: booking.passengerId } : {}),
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
                        include: bookingInclude,
                    });
                });

                return returnFormatter(true, parcelPromoAppliedSuccessfullyMessage, parcelBookingResponseFormatter(updated));
            }

            return returnFormatter(false, invalidPromoCodeMessage, null);
        }

        const parcelServiceType = await getParcelServiceType();
        const serviceTypeId = parcelServiceType?.id || promo.serviceTypeId;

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
            orderAmount: Number(booking.subtotal || booking.fare || 0),
            usedCount: promo._count?.usages || 0,
            usedByPassengerCount: passengerUsageCount,
        });

        if (!applicability.valid) {
            const message = applicability.message === 'Promo code is not valid for this location.'
                ? promoCodeLocationMismatchMessage
                : applicability.message;

            return returnFormatter(false, message || invalidPromoCodeMessage, null);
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

        return returnFormatter(true, promoAppliedSuccessfullyMessage, parcelBookingResponseFormatter(updated));
    } catch (error) {
        console.error('applyParcelPromoHelper error :', error);
        return returnFormatter(false, promoApplyFailedMessage, error);
    }
};

export const removeParcelPromoHelper = async (user, body) => {
    try {
        const validationResult = removePromoSchema.safeParse(body);

        if (!validationResult.success) {
            return returnFormatter(false, validationFailedMessage, validationResult.error.issues);
        }

        const { bookingId } = validationResult.data;

        const booking = await prisma.booking.findFirst({
            where: {
                bookingId: bookingId,
                passengerId: resolveUserId(user),
                bookingType: 'PARCEL',
                ...(user?.merchantId ? { merchantId: user.merchantId } : {}),
            },
            include: bookingInclude,
        });

        if (!booking) {
            return returnFormatter(false, parcelBookingNotFoundMessage, null);
        }

        const finalFare = promoDecimalTwo(
            Number(booking.subtotal || booking.fare || 0) +
            Number(booking.tipAmount || 0),
        );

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

        return returnFormatter(true, promoRemovedSuccessfullyMessage, parcelBookingResponseFormatter(updated));
    } catch (error) {
        console.error('removeParcelPromoHelper error :', error);
        return returnFormatter(false, promoRemoveFailedMessage, error);
    }
};

export const applyParcelRewardHelper = async (user, body) => {
    try {
        const validationResult = applyRewardSchema.safeParse(body);

        if (!validationResult.success) {
            return returnFormatter(false, validationFailedMessage, validationResult.error.issues);
        }

        const { bookingId, coins } = validationResult.data;
        const booking = await prisma.booking.findFirst({
            where: {
                bookingId: bookingId,
                passengerId: resolveUserId(user),
                bookingType: 'PARCEL',
                ...(user?.merchantId ? { merchantId: user.merchantId } : {}),
            },
            include: bookingInclude,
        });

        if (!booking) {
            return returnFormatter(false, parcelBookingNotFoundMessage, null);
        }

        const updated = await prisma.$transaction(async (tx) => {
            await releaseRewardRedemptionForBooking({
                userId: resolveUserId(user),
                bookingId,
                tx,
            });

            const rewardResult = await applyRewardRedemptionToBooking({
                userId: resolveUserId(user),
                bookingId,
                requestedCoins: coins,
                bookingSubtotal: Number(booking.subtotal || booking.fare || 0),
                promoDiscount: Number(booking.discount || 0),
                tipAmount: Number(booking.tipAmount || 0),
                merchantId: booking.merchantId || null,
                tx,
            });

            if (!rewardResult.status) {
                throw Object.assign(new Error(rewardResult.message), { rewardResult });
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

        return returnFormatter(true, rewardAppliedSuccessfullyMessage, parcelBookingResponseFormatter(updated));
    } catch (error) {
        if (error?.rewardResult) return error.rewardResult;
        return returnFormatter(false, rewardApplyFailedMessage, error);
    }
};

export const removeParcelRewardHelper = async (user, body) => {
    try {
        const validationResult = removeRewardSchema.safeParse(body);

        if (!validationResult.success) {
            return returnFormatter(false, validationFailedMessage, validationResult.error.issues);
        }

        const { bookingId } = validationResult.data;
        const booking = await prisma.booking.findFirst({
            where: {
                bookingId: bookingId,
                passengerId: resolveUserId(user),
                bookingType: 'PARCEL',
                ...(user?.merchantId ? { merchantId: user.merchantId } : {}),
            },
            include: bookingInclude,
        });

        if (!booking) {
            return returnFormatter(false, parcelBookingNotFoundMessage, null);
        }

        const updated = await prisma.$transaction(async (tx) => {
            await releaseRewardRedemptionForBooking({
                userId: resolveUserId(user),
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

        return returnFormatter(true, rewardRemovedSuccessfullyMessage, parcelBookingResponseFormatter(updated));
    } catch (error) {
        return returnFormatter(false, rewardRemoveFailedMessage, error);
    }
};
