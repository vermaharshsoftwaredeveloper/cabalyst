import { z } from 'zod';
import prisma from '../../../config/db.js';
import { returnFormatter } from '../../../formatters/common.formatter.js';
import { validatePromoApplicability, calculatePromoDiscount } from '../../../utils/promoCode.js';
import { getExpiryLookupThreshold, isExpiryDateExpired } from '../../../utils/dateRange.util.js';
import { isPlatformFeatureEnabled } from '../../common/platformFeature.helper.js';
import {
    promoListFetchedSuccessfullyMessage,
    promoListFetchFailedMessage,
    promoCodeDisabledMessage,
    validationFailedMessage,
} from '../../../constants/userMessage.constant.js';

const serviceCodeEnum = ['LOCAL', 'AIRPORT', 'PARCEL', 'RENTAL', 'OUTSTATION'];

const availablePromoSchema = z.object({
    bookingId: z.string().min(1).optional(),
    serviceCode: z.enum(serviceCodeEnum).optional(),
    stateId: z.string().min(1).optional(),
    cityId: z.string().min(1).optional(),
    merchantId: z.string().min(1).optional(),
    orderAmount: z.coerce.number().nonnegative().optional(),
    fare: z.coerce.number().nonnegative().optional(),
    onlyApplicable: z.coerce.boolean().optional().default(false),
});

const toNumber = (value) => {
    if (value === null || value === undefined) return null;
    if (typeof value?.toNumber === 'function') return value.toNumber();
    return Number(value);
};

const promoItemFormatter = ({ promo, passengerUsageCount, orderAmount = 0, hasFareContext = false }) => {
    const minOrderVal = toNumber(promo.minOrderValue);
    const isApplicable = hasFareContext
        ? (minOrderVal === null || minOrderVal === undefined || orderAmount >= minOrderVal)
        : true;

    const calculatedDiscount = hasFareContext && isApplicable
        ? calculatePromoDiscount({ promoCode: promo, amount: orderAmount })
        : 0;

    return {
        id: promo.id,
        code: promo.code,
        title: promo.title || null,
        applicableTo: promo.applicableTo || null,
        merchantId: promo.merchantId || null,
        serviceType: promo.serviceType
            ? {
                id: promo.serviceType.id,
                name: promo.serviceType.name,
                code: promo.serviceType.code,
            }
            : null,
        discountType: promo.discountType,
        discountValue: toNumber(promo.discountValue) || 0,
        maxDiscountAmount: toNumber(promo.maxDiscountAmount),
        minOrderValue: minOrderVal,
        usageLimit: promo.usageLimit ?? null,
        maxUsagePerUser: promo.maxUsagePerUser ?? null,
        locationScope: promo.locationScope,
        stateId: promo.stateId ?? null,
        cityId: promo.cityId ?? null,
        expiryDate: promo.expiryDate,
        isEnabled: promo.isEnabled,
        usedCount: promo._count?.usages || 0,
        usedByCurrentUser: passengerUsageCount,
        isApplicableOnCurrentAmount: isApplicable,
        calculatedDiscount: hasFareContext ? calculatedDiscount : 0,
    };
};

const couponItemFormatter = ({ coupon, orderAmount = 0, hasFareContext = false }) => {
    const discountVal = toNumber(coupon.discountValue) || 0;
    const isApplicable = hasFareContext ? (orderAmount > 0 ? orderAmount >= discountVal : true) : true;
    const calculatedDiscount = hasFareContext && isApplicable
        ? Math.min(discountVal, orderAmount)
        : (hasFareContext ? 0 : discountVal);

    return {
        id: coupon.id,
        couponCode: coupon.couponCode,
        title: coupon.title,
        description: coupon.description || null,
        discountValue: discountVal,
        passengerId: coupon.passengerId,
        isUsed: Boolean(coupon.isUsed),
        usedAt: coupon.usedAt || null,
        expiryDate: coupon.expiryDate,
        createdAt: coupon.createdAt,
        updatedAt: coupon.updatedAt,
        status: 'ACTIVE',
        isApplicableOnCurrentAmount: isApplicable,
        calculatedDiscount: hasFareContext ? calculatedDiscount : 0,
    };
};

const resolveServiceContextFromBooking = async (userId, bookingId) => {
    const booking = await prisma.booking.findFirst({
        where: {
            bookingId: bookingId,
            passengerId: userId,
        },
        select: {
            bookingType: true,
            stateId: true,
            pickupCityId: true,
            merchantId: true,
            subtotal: true,
            fare: true,
        },
    });

    if (!booking) {
        return null;
    }

    const bookingTypeToServiceCode = {
        NORMAL: 'LOCAL',
        AIRPORT: 'AIRPORT',
        PARCEL: 'PARCEL',
    };

    return {
        serviceCode: bookingTypeToServiceCode[booking.bookingType] || null,
        stateId: booking.stateId || null,
        cityId: booking.pickupCityId || null,
        merchantId: booking.merchantId || null,
        orderAmount: Number(booking.subtotal || booking.fare || 0),
    };
};

const getServiceTypeByCode = async (code) => prisma.serviceTypeMaster.findFirst({
    where: {
        code,
        isActive: true,
    },
    select: {
        id: true,
        code: true,
        name: true,
    },
});

export const getAvailablePromosHelper = async (user, body, merchantContextId = null) => {
    try {
        if (!(await isPlatformFeatureEnabled('promo.code', true))) {
            return returnFormatter(false, promoCodeDisabledMessage, { items: [], coupons: [] });
        }

        const validation = availablePromoSchema.safeParse(body || {});

        if (!validation.success) {
            return returnFormatter(false, validationFailedMessage, validation.error.issues);
        }

        const payload = validation.data;
        let serviceCode = payload.serviceCode || null;
        let stateId = payload.stateId || null;
        let cityId = payload.cityId || null;
        let merchantId = merchantContextId || user?.merchantId || payload.merchantId || null;

        const hasFareContext = Boolean(
            (payload.fare !== undefined && payload.fare > 0) ||
            (payload.orderAmount !== undefined && payload.orderAmount > 0) ||
            payload.bookingId
        );

        let orderAmount = hasFareContext
            ? (payload.fare ?? payload.orderAmount ?? 0)
            : 0;

        if (payload.bookingId) {
            const context = await resolveServiceContextFromBooking(user.uid, payload.bookingId);

            if (context) {
                if (context.merchantId && merchantId && context.merchantId !== merchantId) {
                    return returnFormatter(true, promoListFetchedSuccessfullyMessage, {
                        serviceCode: serviceCode || null,
                        serviceType: null,
                        stateId,
                        cityId,
                        merchantId,
                        orderAmount,
                        hasFareContext,
                        items: [],
                        coupons: [],
                    });
                }

                serviceCode = context.serviceCode || serviceCode;
                stateId = context.stateId || stateId;
                cityId = context.cityId || cityId;
                merchantId = context.merchantId || merchantId;
                orderAmount = context.orderAmount || orderAmount;
            }
        }

        if (payload.merchantId && merchantId && payload.merchantId !== merchantId) {
            return returnFormatter(true, promoListFetchedSuccessfullyMessage, {
                serviceCode: serviceCode || null,
                serviceType: null,
                stateId,
                cityId,
                merchantId,
                orderAmount,
                hasFareContext,
                items: [],
                coupons: [],
            });
        }

        if (!merchantId) {
            return returnFormatter(true, promoListFetchedSuccessfullyMessage, {
                serviceCode: serviceCode || null,
                serviceType: null,
                stateId,
                cityId,
                merchantId: null,
                orderAmount,
                hasFareContext,
                items: [],
                coupons: [],
            });
        }

        const serviceType = serviceCode ? await getServiceTypeByCode(serviceCode) : null;

        const now = new Date();
        const expiryThreshold = getExpiryLookupThreshold(now);
        const promoWhere = {
            isEnabled: true,
            expiryDate: {
                gte: expiryThreshold,
            },
            OR: [
                { applicableTo: null },
                { applicableTo: 'ALL' },
                { applicableTo: 'ALL_USERS' },
                { applicableTo: 'USER' },
                { applicableTo: 'PASSENGER' },
                { applicableTo: 'RIDER' },
            ],
        };

        if (merchantId) {
            promoWhere.merchantId = merchantId;
        }

        if (serviceType?.id) {
            promoWhere.serviceTypeId = serviceType.id;
        }

        const [promos, userCoupons] = await Promise.all([
            prisma.promoCode.findMany({
                where: promoWhere,
                include: {
                    serviceType: {
                        select: {
                            id: true,
                            name: true,
                            code: true,
                        },
                    },
                    _count: {
                        select: {
                            usages: true,
                        },
                    },
                },
                orderBy: {
                    createdAt: 'desc',
                },
            }),
            prisma.coupon.findMany({
                where: {
                    merchantId,
                    passengerId: user.uid,
                    isUsed: false,
                    expiryDate: {
                        gte: expiryThreshold,
                    },
                },
                orderBy: {
                    createdAt: 'desc',
                },
            }),
        ]);

        const promoIds = promos.map((promo) => promo.id);

        const passengerUsageGroups = promoIds.length
            ? await prisma.adminPromoUsage.groupBy({
                by: ['promoCodeId'],
                where: {
                    promoCodeId: {
                        in: promoIds,
                    },
                    passengerId: user.uid,
                },
                _count: {
                    promoCodeId: true,
                },
            })
            : [];

        const passengerUsageMap = new Map(
            passengerUsageGroups.map((item) => [item.promoCodeId, item._count.promoCodeId]),
        );

        const items = promos
            .filter((promo) => {
                const applicability = validatePromoApplicability({
                    promoCode: promo,
                    serviceTypeId: serviceType?.id || promo.serviceTypeId,
                    bookingStateId: stateId,
                    bookingCityId: cityId,
                    orderAmount,
                    usedCount: promo._count?.usages || 0,
                    usedByPassengerCount: passengerUsageMap.get(promo.id) || 0,
                    now,
                    ignoreMinOrderValue: !hasFareContext,
                });

                return applicability.valid;
            })
            .map((promo) => promoItemFormatter({
                promo,
                passengerUsageCount: passengerUsageMap.get(promo.id) || 0,
                orderAmount,
                hasFareContext,
            }))
            .filter((item) => {
                if (payload.onlyApplicable && hasFareContext) {
                    return item.isApplicableOnCurrentAmount;
                }
                return true;
            });

        const coupons = userCoupons
            .filter((coupon) => !isExpiryDateExpired(coupon.expiryDate, now))
            .map((coupon) => couponItemFormatter({ coupon, orderAmount, hasFareContext }))
            .filter((item) => {
                if (payload.onlyApplicable && hasFareContext) {
                    return item.isApplicableOnCurrentAmount;
                }
                return true;
            });

        return returnFormatter(true, promoListFetchedSuccessfullyMessage, {
            serviceCode: serviceCode || null,
            serviceType: serviceType || null,
            stateId,
            cityId,
            merchantId,
            orderAmount,
            hasFareContext,
            items,
            coupons,
        });
    } catch (error) {
        console.error('getAvailablePromosHelper error :', error);
        return returnFormatter(false, promoListFetchFailedMessage, error);
    }
};

/**
 * Fetches all ongoing offers (active PromoCodes and personal Coupons) for the passenger.
 */
export const getOngoingOffersHelper = async (user, query = {}, merchantContextId = null) => {
    try {
        const merchantId = merchantContextId || user?.merchantId || query.merchantId || null;
        const result = await getAvailablePromosHelper(user, query, merchantId);

        if (!result.status) {
            return result;
        }

        const data = result.data || {};
        const promoCodes = data.items || [];
        const coupons = data.coupons || [];

        return returnFormatter(true, 'Ongoing offers fetched successfully', {
            totalOffers: promoCodes.length + coupons.length,
            promoCodes,
            coupons,
            serviceCode: data.serviceCode || null,
            orderAmount: data.orderAmount || 0,
            hasFareContext: data.hasFareContext || false,
        });
    } catch (error) {
        console.error('getOngoingOffersHelper error :', error);
        return returnFormatter(false, 'Failed to fetch ongoing offers', error);
    }
};
