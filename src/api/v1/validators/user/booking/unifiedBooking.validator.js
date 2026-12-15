import { z } from 'zod';

const paymentMethodEnum = ['CASH', 'ONLINE', 'CASHFREE', 'WALLET', 'CARD', 'UPI'];
const bookingTypeEnum = ['LOCAL_RIDE', 'NORMAL', 'RENTAL', 'OUTSTATION', 'AIRPORT', 'PARCEL'];
const tripModeEnum = ['ONE_WAY', 'ROUND_TRIP'];
const airportTripTypeEnum = ['DROP_TO_AIRPORT', 'PICKUP_FROM_AIRPORT'];

export const locationSchema = z.object({
    latitude: z.coerce.number(),
    longitude: z.coerce.number(),
    address: z.string().min(1, 'Location address is required'),
});

export const stopLocationSchema = z.object({
    address: z.string().min(1, 'Stop address is required'),
    latitude: z.coerce.number(),
    longitude: z.coerce.number(),
    order: z.coerce.number().int().min(1).max(3).optional(),
    stopOrder: z.coerce.number().int().min(1).max(3).optional(),
    stopId: z.string().optional(),
});

export const availableCabsSchema = z.object({
    latitude: z.coerce.number(),
    longitude: z.coerce.number(),
});

export const nearbyDriversSchema = z.object({
    latitude: z.coerce.number(),
    longitude: z.coerce.number(),
    searchRadiusKm: z.coerce.number().optional().default(1),
});

export const bookingModeEnum = ['BOOK_NOW', 'SCHEDULE'];

export const commonSchema = z.object({
    bookingType: z.enum(bookingTypeEnum),
    bookingMode: z.enum(bookingModeEnum).optional(),
    vehicleCategoryId: z.string().optional().nullable(),
    pickupLocation: locationSchema,
    dropLocation: locationSchema.optional().nullable(),
    stops: z.array(stopLocationSchema).max(3, 'A maximum of 3 stops are allowed').optional().default([]),
    paymentMethod: z.enum(paymentMethodEnum).default('CASH'),
    tripSource: z.enum(['APP', 'WEB', 'MERCHANT_PORTAL']).optional().default('APP'),
    passengerId: z.string().optional().nullable(),
    driverId: z.string().optional().nullable(),
    isScheduled: z.coerce.boolean().optional().default(false),
    scheduledAt: z.union([z.string().datetime(), z.date()]).optional().nullable(),
    bookedFor: z.enum(['SELF', 'OTHER']).optional().default('SELF'),
    bookedForName: z.string().optional().nullable(),
    bookedForPhone: z.string().optional().nullable(),
    bookedForEmail: z.string().optional().nullable(),
    completePickupAddress: z.string().optional().nullable(),
    fare: z.coerce.number().optional().nullable(),
    finalFare: z.coerce.number().optional().nullable(),
    subtotal: z.coerce.number().optional().nullable(),
    estimatedFare: z.coerce.number().optional().nullable(),
    distance: z.coerce.number().optional().nullable(),
    distanceKm: z.coerce.number().optional().nullable(),
    estimatedDistance: z.coerce.number().optional().nullable(),
    duration: z.coerce.number().optional().nullable(),
    durationMin: z.coerce.number().optional().nullable(),
    estimatedDuration: z.coerce.number().optional().nullable(),
    pricingRuleId: z.string().optional().nullable(),
    pricingSnapshot: z.any().optional().nullable(),
    fareBreakdown: z.any().optional().nullable(),
    fareBreakdownSnapshot: z.any().optional().nullable(),
    advanceAmount: z.coerce.number().optional().default(0),
    advancePaymentMethod: z.string().optional().nullable(),
    advancePaymentStatus: z.string().optional().nullable(),
    savedPaymentMethodId: z.string().optional().nullable(),
    paymentMethodId: z.string().optional().nullable(),
    promoCode: z.string().optional().nullable(),
    promoCodeId: z.string().optional().nullable(),
    tipAmount: z.coerce.number().optional().default(0),
    routeId: z.string().optional().nullable(),
    useCoins: z.coerce.boolean().optional().default(true),
    tripMode: z.string().optional().nullable(),
});

export const searchRideSchema = z.object({
    vehicleCategoryId: z.string().optional().nullable(),
    tripMode: z.string().optional().nullable(),
    routeId: z.string().optional().nullable(),
    stops: z.array(stopLocationSchema).max(3, 'A maximum of 3 stops are allowed').optional().default([]),
    common: z.object({
        bookingType: z.enum(bookingTypeEnum),
        bookingMode: z.enum(bookingModeEnum).optional(),
        tripMode: z.string().optional(),
        isScheduled: z.coerce.boolean().optional(),
        scheduledAt: z.union([z.string(), z.date()]).optional().nullable(),
        departureDate: z.union([z.string(), z.date()]).optional().nullable(),
        pickupLocation: locationSchema,
        dropLocation: locationSchema.optional().nullable(),
        stops: z.array(stopLocationSchema).max(3, 'A maximum of 3 stops are allowed').optional().default([]),
        tripSource: z.enum(['APP', 'WEB', 'MERCHANT_PORTAL']).optional().default('APP'),
        promoCode: z.string().optional().nullable(),
        promoCodeId: z.string().optional().nullable(),
        vehicleCategoryId: z.string().optional().nullable(),
        routeId: z.string().optional().nullable(),
        useCoins: z.coerce.boolean().optional().default(true),
    }),
    useCoins: z.coerce.boolean().optional().default(true),
    serviceDetails: z.record(z.any()).optional().default({}),
}).superRefine((data, ctx) => {
    const { common, serviceDetails = {} } = data;
    
    if (common.bookingType === 'RENTAL') {
        const hasPricingRule = serviceDetails.packageId || serviceDetails.package_id || serviceDetails.pricingRuleId;
        if (!hasPricingRule) {
            ctx.addIssue({
                code: z.ZodIssueCode.custom,
                message: 'RENTAL booking search requires serviceDetails.packageId (or pricingRuleId).',
                path: ['serviceDetails', 'packageId'],
            });
        }
    }

    const isScheduled = Boolean(
        common.isScheduled ||
        (common.bookingMode && String(common.bookingMode).toUpperCase() === 'SCHEDULE') ||
        common.scheduledAt ||
        serviceDetails.departureDate ||
        serviceDetails.scheduledDate
    );

    if (isScheduled) {
        const scheduledTimeRaw = common.scheduledAt || serviceDetails.departureDate || serviceDetails.scheduledDate;
        if (!scheduledTimeRaw) {
            ctx.addIssue({
                code: z.ZodIssueCode.custom,
                message: 'Scheduled ride requires scheduledAt (or departureDate / scheduledDate).',
                path: ['common', 'scheduledAt'],
            });
        } else {
            const scheduledTime = new Date(scheduledTimeRaw).getTime();
            if (isNaN(scheduledTime)) {
                ctx.addIssue({
                    code: z.ZodIssueCode.custom,
                    message: 'Invalid scheduledAt format.',
                    path: ['common', 'scheduledAt'],
                });
            } else {
                const minAllowedTime = Date.now() + 30 * 60 * 1000;
                if (scheduledTime < minAllowedTime) {
                    ctx.addIssue({
                        code: z.ZodIssueCode.custom,
                        message: 'Scheduled time must be at least 30 minutes from now.',
                        path: ['common', 'scheduledAt'],
                    });
                }
            }
        }
    }
});

export const cancelBookingSchema = z.object({
    bookingId: z.string().min(1, 'bookingId is required'),
    cancelReason: z.string().optional(),
    cancellationReason: z.string().optional(),
    reason: z.string().optional(),
    cancelNote: z.string().optional(),
});

export const updateBookingSchema = z.object({
    bookingId: z.string().min(1, 'bookingId is required'),
    common: commonSchema.partial().optional(),
    serviceDetails: z.record(z.any()).optional(),
});

export const pauseRideSchema = z.object({
    bookingId: z.string().min(1, 'bookingId is required'),
    pauseReason: z.string().optional().default('Halt break'),
});

export const contactDetailsSchema = z.object({
    fullName: z.string().optional().nullable(),
    phone: z.string().optional().nullable(),
    email: z.string().optional().nullable(),
    completeAddress: z.string().optional().nullable(),
});

export const unifiedBookingPayloadSchema = z.object({
    common: commonSchema.extend({
        vehicleCategoryId: z.string().min(1, 'vehicleCategoryId is required'),
    }),
    stops: z.array(stopLocationSchema).max(3, 'A maximum of 3 stops are allowed').optional().default([]),
    contactDetails: contactDetailsSchema.optional().default({}),
    serviceDetails: z.record(z.any()).optional().default({}),
    bookedFor: z.enum(['SELF', 'OTHER']).optional(),
    bookedForName: z.string().optional().nullable(),
    bookedForPhone: z.string().optional().nullable(),
    bookedForEmail: z.string().optional().nullable(),
    useCoins: z.coerce.boolean().optional().default(true),
}).superRefine((data, ctx) => {
    const { common, serviceDetails = {} } = data;
    const bookingType = common.bookingType;
    const advanceAmount = Number(common.advanceAmount || 0);

    // Validate Advance Payment applicability
    const isAdvanceAllowed = ['RENTAL', 'OUTSTATION', 'AIRPORT'].includes(bookingType);
    if (advanceAmount > 0 && !isAdvanceAllowed) {
        ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: `Advance payment is only allowed for RENTAL, OUTSTATION, and AIRPORT bookings. Not allowed for ${bookingType}.`,
            path: ['common', 'advanceAmount'],
        });
    }

    if (advanceAmount < 0) {
        ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: 'Advance payment amount cannot be negative.',
            path: ['common', 'advanceAmount'],
        });
    }

    // Validate Service Specific Requirements
    if (bookingType === 'RENTAL') {
        const hasPricingRule = serviceDetails.packageId || serviceDetails.package_id || serviceDetails.pricingRuleId;
        const hasPackageHoursKms = (serviceDetails.packageHours || serviceDetails.hours) && (serviceDetails.packageKms || serviceDetails.kms);
        if (!hasPricingRule && !hasPackageHoursKms) {
            ctx.addIssue({
                code: z.ZodIssueCode.custom,
                message: 'RENTAL booking requires serviceDetails.packageId (or pricingRuleId).',
                path: ['serviceDetails', 'packageId'],
            });
        }
    }

    if (bookingType === 'OUTSTATION') {
        if (!common.dropLocation) {
            ctx.addIssue({
                code: z.ZodIssueCode.custom,
                message: 'OUTSTATION booking requires common.dropLocation.',
                path: ['common', 'dropLocation'],
            });
        }
        if (serviceDetails.tripMode && !tripModeEnum.includes(serviceDetails.tripMode)) {
            ctx.addIssue({
                code: z.ZodIssueCode.custom,
                message: `OUTSTATION tripMode must be one of: ${tripModeEnum.join(', ')}.`,
                path: ['serviceDetails', 'tripMode'],
            });
        }
    }

    if (bookingType === 'AIRPORT') {
        if (serviceDetails.tripType && !airportTripTypeEnum.includes(serviceDetails.tripType)) {
            ctx.addIssue({
                code: z.ZodIssueCode.custom,
                message: `AIRPORT tripType must be one of: ${airportTripTypeEnum.join(', ')}.`,
                path: ['serviceDetails', 'tripType'],
            });
        }
    }

    if (bookingType === 'PARCEL') {
        if (!common.dropLocation) {
            ctx.addIssue({
                code: z.ZodIssueCode.custom,
                message: 'PARCEL booking requires common.dropLocation.',
                path: ['common', 'dropLocation'],
            });
        }
    }
});

export const webBookingPayloadSchema = z.object({
    common: commonSchema.extend({
        bookingType: z.enum(['RENTAL', 'OUTSTATION', 'AIRPORT']),
        vehicleCategoryId: z.string().min(1, 'vehicleCategoryId is required'),
    }),
    contactDetails: contactDetailsSchema.optional().default({}),
    serviceDetails: z.record(z.any()).optional().default({}),
});

export const bookingHistoryQuerySchema = z.object({
    tripSource: z.string().optional(),
    isScheduled: z.union([z.string(), z.boolean()]).optional(),
    bookingMode: z.string().optional(),
    bookingType: z.string().optional(),
    status: z.string().optional(),
    paymentStatus: z.string().optional(),
    startDate: z.string().optional(),
    endDate: z.string().optional(),
    page: z.coerce.number().int().positive().optional().default(1),
    limit: z.coerce.number().int().positive().optional().default(10),
});

export const shareTrackingPayloadSchema = z.object({
    bookingId: z.string().min(1, 'bookingId is required'),
    shareType: z.enum(['LINK', 'SMS', 'WHATSAPP']).default('LINK'),
    sharedTo: z.string().optional().nullable(),
});
