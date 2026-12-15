import { randomUUID } from "crypto";
import { Role as roleEnum } from "@prisma/client";
import { z } from "zod";

import prisma from "../../../config/db.js";
import { returnFormatter } from "../../../formatters/common.formatter.js";
import { writeMerchantAuditLog } from "../audit/merchantAudit.helper.js";
import { toRound2 } from "../../../utils/currency.js";
import { generateUniqueBookingDisplayId } from "../../../utils/displayId.util.js";
import { buildInclusiveDateRange, normalizeEndOfDay, normalizeStartOfDay } from "../../../utils/dateRange.util.js";
import { sendPushNotification } from "../../../services/pushNotification.service.js";
import realtimeService from "../../../services/realtime.service.js";
import { dispatchBookingToDrivers } from "../../common/dispatch/bookingDispatch.helper.js";
import { buildDriverRequestPayloadFromBooking } from "../../common/dispatch/driverRequestPayload.helper.js";
import { syncDriverAvailability } from "../../common/dispatch/driverMatcher.helper.js";

const writeAdminAuditLog = async (tx, payload = {}) => {
    const adminUser = payload.adminUser;
    const performedBy = typeof adminUser === 'string' ? adminUser : adminUser?.uid || null;
    const merchantId = adminUser?.merchantId || null;

    return writeMerchantAuditLog(tx, {
        merchantId,
        action: payload.action,
        entityId: payload.entityId,
        oldValue: payload.oldValue,
        newValue: payload.newValue,
        performedBy,
    });
};
import { getGoogleDrivingDistanceAndDuration, getReverseGeocode } from "../../../utils/geospatial.js";
import { resolveApplicablePricingRule, buildPricingRuleSnapshot } from "../../user/pricing/userPricingResolver.helper.js";
import { calculatePricingBreakdownFromRule } from "../../user/pricing/userPricingCalculator.helper.js";
import { calculateParcelFare } from "../../user/parcel/parcelBooking.helper.js";
import { sendBookingCreatedEmails, sendBookingStatusChangedEmail } from "../../common/booking/bookingMail.helper.js";
import { calculateBookingEarnedCommission } from "../../common/settlement/platformSettlement.helper.js";
import {
    bookingCancelFormatter,
    bookingCreateFormatter,
    bookingDetailFormatter,
    bookingDriverActionFormatter,
    bookingExportFormatter,
    bookingListFormatter,
    bookingListItemFormatter,
    bookingStatusActionFormatter,
    bookingUpdateFormatter,
    bookingQueryTypes,
} from "../../../formatters/merchant/bookings/bookings.formatter.js";
import {
    adminBookingCancelledSuccessMessage,
    adminBookingCreatedSuccessMessage,
    adminBookingDetailSuccessMessage,
    adminBookingDriverAssignedSuccessMessage,
    adminBookingExportSuccessMessage,
    adminBookingIdRequiredMessage,
    adminBookingListSuccessMessage,
    adminBookingNotFoundMessage,
    adminBookingPickupRequiredMessage,
    adminBookingStatusUpdatedSuccessMessage,
    adminBookingTypeInvalidMessage,
    adminBookingUpdatedSuccessMessage,
    adminBookingVehicleCategoryRequiredMessage,
    adminScheduledBookingListSuccessMessage,
} from "../../../constants/adminMessage.constant.js";

const { bookingTypes: BOOKING_TYPES, rideStatuses: RIDE_STATUSES } = bookingQueryTypes;

const locationSchema = z.object({
    latitude: z.coerce.number(),
    longitude: z.coerce.number(),
    address: z.any().refine((val) => val != null && val !== '', { message: 'Address is required' }),
});

const manualBookingBaseSchema = z.object({
    bookingType: z.enum(BOOKING_TYPES, { invalid_type_error: 'Invalid booking type', required_error: 'Booking type is required' }),
    vehicleCategoryId: z.any().refine((val) => val != null && val !== '', { message: 'Vehicle category ID is required' }),
    pickupLocation: locationSchema,
    dropLocation: locationSchema.optional(),
    paymentMethod: z.string().optional(),
    advanceAmount: z.coerce.number().optional(),
    advancePaidAmount: z.coerce.number().optional(),
    advancePaymentMethod: z.string().optional(),
    advancePaymentStatus: z.string().optional(),
    discount: z.coerce.number().optional(),
    tipAmount: z.coerce.number().optional(),
    bookingDuration: z.coerce.number().optional(),
    driverAllowance: z.coerce.number().optional(),
    status: z.enum(RIDE_STATUSES).optional(),
    passengerId: z.string().optional().nullable(),
    driverId: z.string().optional().nullable(),
    vehicleId: z.string().optional().nullable(),
    isScheduled: z.coerce.boolean().optional(),
    scheduledAt: z.union([z.string().datetime(), z.date()]).optional(),
    bookedFor: z.string().optional(),
    bookedForName: z.string().optional().nullable(),
    bookedForPhone: z.string().optional().nullable(),
    airportRideDetail: z.any().optional(),
    rentalRideDetail: z.any().optional(),
    outstationRideDetail: z.any().optional(),
    parcelDetail: z.any().optional(),
});

const manualBookingSchema = manualBookingBaseSchema.superRefine((data, ctx) => {
    const isAdvanceAllowed = ["RENTAL", "OUTSTATION", "AIRPORT"].includes(data.bookingType);
    const advanceAmount = Number(data.advanceAmount || data.advancePaidAmount || 0);

    if (advanceAmount > 0 && !isAdvanceAllowed) {
        ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: `Advance payment is only allowed for RENTAL, OUTSTATION, and AIRPORT bookings. Not allowed for ${data.bookingType}.`,
            path: ["advanceAmount"],
        });
    }

    if (advanceAmount < 0) {
        ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: "Advance payment amount cannot be negative.",
            path: ["advanceAmount"],
        });
    }

    if (data.isScheduled && !data.scheduledAt) {
        ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: "scheduledAt is required when booking is scheduled",
            path: ["scheduledAt"],
        });
    }

    if (data.bookingType === "RENTAL") {
        if (!data.passengerId) {
            ctx.addIssue({
                code: z.ZodIssueCode.custom,
                message: "passengerId is required for rental bookings",
                path: ["passengerId"],
            });
        }
        if (!data.rentalRideDetail || !data.rentalRideDetail.pricingRuleId) {
            ctx.addIssue({
                code: z.ZodIssueCode.custom,
                message: "rentalRideDetail.pricingRuleId is required",
                path: ["rentalRideDetail", "pricingRuleId"],
            });
        }
    }
});

const updateBookingSchema = manualBookingBaseSchema.partial().extend({
    bookingId: z.string().min(1, adminBookingIdRequiredMessage),
});

const actionDriverSchema = z.object({
    bookingId: z.string().min(1, adminBookingIdRequiredMessage),
    driverId: z.string().min(1),
    note: z.string().optional().nullable(),
});

const actionStatusSchema = z.object({
    bookingId: z.string().min(1, adminBookingIdRequiredMessage),
    status: z.enum(RIDE_STATUSES),
    note: z.string().optional().nullable(),
});

const actionCancelSchema = z.object({
    bookingId: z.string().min(1, adminBookingIdRequiredMessage),
    cancellationReason: z.string().optional().nullable(),
});

const toNumber = (value) => {
    if (value === null || value === undefined) return 0;
    if (typeof value?.toNumber === "function") return value.toNumber();
    return Number(value) || 0;
};

const createBookingId = (bookingType) => {
    const prefixMap = {
        NORMAL: "TRIP",
        RENTAL: "RENTAL",
        OUTSTATION: "OUTSTATION",
        PARCEL: "PARCEL",
        AIRPORT: "AIRPORT",
    };

    return `${prefixMap[bookingType] || "BOOKING"}_${Date.now()}_${randomUUID().slice(0, 8)}`;
};

const toTitle = (value) =>
    String(value || "")
        .toLowerCase()
        .replace(/_/g, " ")
        .replace(/\b\w/g, (char) => char.toUpperCase());

const isValidEnumValue = (value, values) => values.includes(String(value || "").toUpperCase());

const buildBookingInclude = {
    passenger: {
        select: {
            passengerId: true,
            firstName: true,
            lastName: true,
            profilePic: true,
            user: {
                select: {
                    uid: true,
                    displayId: true,
                    fullName: true,
                    email: true,
                    phoneNo: true,
                    countryCode: true,
                    profileImage: true,
                },
            },
        },
    },
    driver: {
        select: {
            driverId: true,
            firstName: true,
            lastName: true,
            profilePic: true,
            status: true,
            isOnline: true,
            isAvailable: true,
            vehicleId: true,
            user: {
                select: {
                    uid: true,
                    displayId: true,
                    fullName: true,
                    email: true,
                    phoneNo: true,
                    countryCode: true,
                    profileImage: true,
                },
            },
            vehicle: {
                select: {
                    vehicleId: true,
                    rcNo: true,
                    vehiclePlateNo: true,

                    vehicleCategory: {
                        select: {
                            id: true,
                            name: true,
                            superType: true,
                        },
                    },
                },
            },
        },
    },
    vehicle: {
        select: {
            vehicleId: true,
            rcNo: true,
            vehiclePlateNo: true,

            vehicleCategory: {
                select: {
                    id: true,
                    name: true,
                    superType: true,
                },
            },
        },
    },
    vehicleCategory: {
        select: {
            id: true,
            name: true,
            superType: true,
        },
    },
    promoCode: {
        select: {
            id: true,
            code: true,
            title: true,
            discountType: true,
            discountValue: true,
            maxDiscountAmount: true,
        },
    },
    airportRideDetail: true,
    rentalRideDetail: true,
    outstationRideDetail: true,
    parcelDetail: true,
    stops: {
        orderBy: {
            stopOrder: "asc",
        },
    },
    statusLogs: {
        orderBy: {
            createdAt: "desc",
        },
    },
};

const normalizeFilters = (query) => ({
    page: Number.isInteger(Number(query?.page)) && Number(query.page) > 0 ? Number(query.page) : 1,
    limit: Number.isInteger(Number(query?.limit)) && Number(query.limit) > 0 ? Number(query.limit) : 10,
    search: query?.search?.trim() || "",
    type: query?.type?.trim()?.toUpperCase() || "ALL",
    status: query?.status?.trim()?.toUpperCase() || "ALL",
    assigned: query?.assigned?.trim()?.toUpperCase() || "ALL",
    fromDate: query?.fromDate ? new Date(query.fromDate) : undefined,
    toDate: query?.toDate ? new Date(query.toDate) : undefined,
    sortBy: query?.sortBy?.trim() || "createdAt",
    sortOrder: query?.sortOrder?.trim()?.toLowerCase() === "asc" ? "asc" : "desc",
    view: query?.view?.trim()?.toLowerCase() || "all",
});

const validateBookingType = (bookingType) => {
    if (!isValidEnumValue(bookingType, BOOKING_TYPES)) {
        return returnFormatter(false, adminBookingTypeInvalidMessage, null);
    }

    return returnFormatter(true, null, String(bookingType).toUpperCase());
};

const validateBookingBase = (payload) => {
    const typeValidation = validateBookingType(payload.bookingType);
    if (!typeValidation.status) return typeValidation;

    if (!payload.vehicleCategoryId) {
        return returnFormatter(false, adminBookingVehicleCategoryRequiredMessage, null);
    }

    if (!payload.pickupLocation?.address) {
        return returnFormatter(false, adminBookingPickupRequiredMessage, null);
    }

    return returnFormatter(true, null, payload);
};

const buildBookingWhere = (payload, scheduledOnly = false) => {
    const where = {};
    const and = [];

    if (scheduledOnly) {
        const now = new Date();
        and.push({ isScheduled: true });

        // Strictly upcoming: scheduledAt must be >= now (or >= fromDate if fromDate is in the future)
        const normalizedFrom = normalizeStartOfDay(payload.fromDate);
        const normalizedTo = normalizeEndOfDay(payload.toDate);
        const scheduledFromDate = normalizedFrom && normalizedFrom > now ? normalizedFrom : now;
        and.push({
            scheduledAt: {
                not: null,
                gte: scheduledFromDate,
                ...(normalizedTo ? { lte: normalizedTo } : {}),
            },
        });

        // Only send active upcoming statuses, never completed, canceled, or dead rides
        const validUpcomingStatuses = ["SCHEDULED", "SCHEDULED_CONFIRMED", "SEARCHING", "WAITING", "ACCEPTED"];
        if (payload.status && payload.status !== "ALL") {
            if (["COMPLETED", "CANCELED", "NO_DRIVER_FOUND", "IN_PROGRESS"].includes(payload.status)) {
                and.push({ bookingId: "NONE" });
            } else {
                and.push({ status: payload.status });
            }
        } else {
            and.push({
                status: {
                    in: validUpcomingStatuses,
                },
            });
        }
    } else {
        if (payload.isScheduled !== undefined) {
            and.push({ isScheduled: payload.isScheduled });
        }

        if (payload.status && payload.status !== "ALL") {
            if (payload.status === "SCHEDULED") {
                and.push({ bookingId: "NONE" });
            } else {
                and.push({ status: payload.status });
            }
        } else {
            and.push({
                status: {
                    not: "SCHEDULED",
                },
            });
        }

        const createdRange = buildInclusiveDateRange(payload.fromDate, payload.toDate);
        if (createdRange) {
            and.push({ createdAt: createdRange });
        }
    }

    if (payload.type && payload.type !== "ALL") and.push({ bookingType: payload.type });

    if (payload.assigned === "YES") and.push({ driverId: { not: null } });
    if (payload.assigned === "NO") and.push({ driverId: null });

    if (payload.search) {
        and.push({
            OR: [
                { bookingId: { contains: payload.search, mode: "insensitive" } },
                { displayId: { contains: payload.search, mode: "insensitive" } },
                { pickupAddress: { contains: payload.search, mode: "insensitive" } },
                { dropAddress: { contains: payload.search, mode: "insensitive" } },
                {
                    passenger: {
                        is: {
                            OR: [
                                { firstName: { contains: payload.search, mode: "insensitive" } },
                                { lastName: { contains: payload.search, mode: "insensitive" } },
                                {
                                    user: {
                                        is: {
                                            OR: [
                                                { fullName: { contains: payload.search, mode: "insensitive" } },
                                                { email: { contains: payload.search, mode: "insensitive" } },
                                                { phoneNo: { contains: payload.search, mode: "insensitive" } },
                                                { displayId: { contains: payload.search, mode: "insensitive" } },
                                            ],
                                        },
                                    },
                                },
                            ],
                        },
                    },
                },
                {
                    driver: {
                        is: {
                            OR: [
                                { firstName: { contains: payload.search, mode: "insensitive" } },
                                { lastName: { contains: payload.search, mode: "insensitive" } },
                                {
                                    user: {
                                        is: {
                                            OR: [
                                                { fullName: { contains: payload.search, mode: "insensitive" } },
                                                { email: { contains: payload.search, mode: "insensitive" } },
                                                { phoneNo: { contains: payload.search, mode: "insensitive" } },
                                                { displayId: { contains: payload.search, mode: "insensitive" } },
                                            ],
                                        },
                                    },
                                },
                            ],
                        },
                    },
                },
                {
                    vehicle: {
                        is: {
                            OR: [
                                { vehiclePlateNo: { contains: payload.search, mode: "insensitive" } },
                                { rcNo: { contains: payload.search, mode: "insensitive" } },
                            ],
                        },
                    },
                },
            ],
        });
    }

    if (and.length) where.AND = and;
    return where;
};

const buildMerchantBookingWhere = (merchantId = null) =>
    merchantId
        ? { merchantId }
        : {};

const resolveAndValidateCategory = async (vehicleCategoryMasterId, merchantId) => {
    if (!vehicleCategoryMasterId) {
        return { status: false, error: "Vehicle category ID is required" };
    }

    const masterCategory = await prisma.vehicleCategoryMaster.findUnique({
        where: { id: vehicleCategoryMasterId },
    });

    if (!masterCategory || masterCategory.status !== "ACTIVE") {
        return { status: false, error: "Vehicle category not found or inactive" };
    }

    if (masterCategory.merchantId && masterCategory.merchantId !== merchantId) {
        return { status: false, error: "Vehicle category not found for this merchant" };
    }

    let activeCategory = masterCategory;
    if (!masterCategory.merchantId && merchantId) {
        const merchantClone = await prisma.vehicleCategoryMaster.findFirst({
            where: {
                name: { equals: masterCategory.name, mode: "insensitive" },
                merchantId: merchantId,
            },
        });

        activeCategory = merchantClone || masterCategory;
        if (!activeCategory.isActive || activeCategory.status !== "ACTIVE") {
            return { status: false, error: "Vehicle category is inactive for this merchant" };
        }
    } else {
        if (!masterCategory.isActive) {
            return { status: false, error: "Vehicle category is inactive for this merchant" };
        }
    }

    let globalCategory = await prisma.vehicleCategory.findFirst({
        where: { name: { equals: masterCategory.name, mode: "insensitive" } },
    });

    if (!globalCategory) {
        const vehicleTypeToSuperTypeMap = {
            TWO_WHEELER: "BIKE",
            THREE_WHEELER: "AUTO",
            FOUR_WHEELER: "CAR",
        };
        globalCategory = await prisma.vehicleCategory.create({
            data: {
                name: masterCategory.name,
                superType: vehicleTypeToSuperTypeMap[masterCategory.vehicleType] || "CAR",
                isActive: true,
            },
        });
    }

    return {
        status: true,
        globalCategoryId: globalCategory.id,
        masterCategoryId: activeCategory.id,
        masterCategory: activeCategory,
    };
};

const validateMerchantBookingRefs = async ({
    merchantId = null,
    passengerId = null,
    driverId = null,
    vehicleId = null,
} = {}) => {
    if (!merchantId) {
        return returnFormatter(true, null, null);
    }

    if (passengerId) {
        const passenger = await prisma.passengerProfile.findFirst({
            where: {
                passengerId,
                user: {
                    is: {
                        merchantId,
                    },
                },
            },
            select: {
                passengerId: true,
            },
        });

        if (!passenger) {
            return returnFormatter(false, "Passenger not found for this merchant", null);
        }
    }

    if (driverId) {
        const driver = await prisma.driverProfile.findFirst({
            where: {
                driverId,
                user: {
                    is: {
                        merchantId,
                    },
                },
            },
            select: {
                driverId: true,
            },
        });

        if (!driver) {
            return returnFormatter(false, "Driver not found for this merchant", null);
        }
    }

    if (vehicleId) {
        const vehicle = await prisma.vehicle.findFirst({
            where: {
                vehicleId,
                OR: [
                    { merchantId },
                    {
                        driverProfile: {
                            is: {
                                user: {
                                    is: {
                                        merchantId,
                                    },
                                },
                            },
                        },
                    },
                ],
            },
            select: {
                vehicleId: true,
            },
        });

        if (!vehicle) {
            return returnFormatter(false, "Vehicle not found for this merchant", null);
        }
    }

    return returnFormatter(true, null, null);
};

const getOrderBy = (payload, scheduledOnly = false) => {
    if (payload.sortBy === "scheduledAt") return { scheduledAt: payload.sortOrder };
    if (payload.sortBy === "status") return { status: payload.sortOrder };
    if (payload.sortBy === "fare") return { fare: payload.sortOrder };
    if (payload.sortBy === "bookingType") return { bookingType: payload.sortOrder };
    if (scheduledOnly) return [{ scheduledAt: "asc" }, { createdAt: "desc" }];
    return { createdAt: payload.sortOrder };
};

const formatDecimalValue = (value) => toNumber(value);

const buildAirportDetailData = (bookingId, detail) => {
    if (!detail) return null;
    return {
        bookingId,
        tripType: detail.tripType ? String(detail.tripType).toUpperCase() : "DROP_TO_AIRPORT",
        airportId: detail.airportId || null,
        airportName: detail.airportName || null,
        terminalId: detail.terminalId || null,
        terminal: detail.terminal || null,
        flightNumber: detail.flightNumber || null,
        scheduledDate: detail.scheduledDate ? new Date(detail.scheduledDate) : new Date(),
        tipAmount: formatDecimalValue(detail.tipAmount),
        currentStage: detail.currentStage ? String(detail.currentStage).toUpperCase() : "BOOKED",
        isScheduledRide: detail.isScheduledRide === undefined ? true : Boolean(detail.isScheduledRide),
    };
};

const buildRentalDetailData = (bookingId, detail) => {
    if (!detail) return null;
    return {
        bookingId,
        packageName: detail.packageName || null,
        packageHours: Number(detail.packageHours || 0),
        packageKms: Number(detail.packageKms || 0),
        scheduledDate: detail.scheduledDate ? new Date(detail.scheduledDate) : null,
        isScheduledRide: detail.isScheduledRide === undefined ? Boolean(detail.scheduledDate) : Boolean(detail.isScheduledRide),
        packageFare: formatDecimalValue(detail.packageFare),
        extraKmCharge: formatDecimalValue(detail.extraKmCharge),
        extraMinuteCharge: formatDecimalValue(detail.extraMinuteCharge),
        packageDescription: detail.packageDescription || null,
        routeSummary: detail.routeSummary || null,
        currentStage: detail.currentStage ? String(detail.currentStage).toUpperCase() : "BOOKED",
    };
};

const buildOutstationDetailData = (bookingId, detail, pickupLocation = null, dropLocation = null) => {
    if (!detail) return null;
    return {
        bookingId,
        tripMode: detail.tripMode ? String(detail.tripMode).toUpperCase() : "ONE_WAY",
        originCityName: detail.originCityName || pickupLocation?.address || null,
        destinationCityName: detail.destinationCityName || dropLocation?.address || null,
        departureDate: detail.departureDate ? new Date(detail.departureDate) : new Date(),
        estimatedDistanceKm: formatDecimalValue(detail.estimatedDistanceKm),
        baseFare: formatDecimalValue(detail.baseFare),
        nightCharge: formatDecimalValue(detail.nightCharge),
        routeSummary: detail.routeSummary || null,
        serviceNotes: detail.serviceNotes || null,
        isPaused: Boolean(detail.isPaused),
        pausedAt: detail.pausedAt ? new Date(detail.pausedAt) : null,
        pausedReason: detail.pausedReason || null,
        pausedFromStage: detail.pausedFromStage ? String(detail.pausedFromStage).toUpperCase() : null,
        currentStage: detail.currentStage ? String(detail.currentStage).toUpperCase() : "BOOKED",
    };
};

const buildParcelDetailData = (bookingId, detail) => {
    if (!detail) return null;
    return {
        bookingId,
        senderName: detail.senderName || "",
        senderPhone: detail.senderPhone || "",
        receiverName: detail.receiverName || null,
        receiverPhone: detail.receiverPhone || null,
        pickupHouseNo: detail.pickupHouseNo || null,
        dropHouseNo: detail.dropHouseNo || null,
        useMyContact: detail.useMyContact === undefined ? false : Boolean(detail.useMyContact),
        parcelCategory: detail.parcelCategory ? String(detail.parcelCategory).toUpperCase() : "SMALL_PACKAGE",
        parcelWeightText: detail.parcelWeightText || null,
        actualWeight: detail.actualWeight === undefined || detail.actualWeight === null ? null : formatDecimalValue(detail.actualWeight),
        parcelInstruction: detail.parcelInstruction || null,
        parcelValue: formatDecimalValue(detail.parcelValue),
        isFragile: Boolean(detail.isFragile),
        payAt: detail.payAt ? String(detail.payAt).toUpperCase() : "PICKUP",
        pickupOtp: detail.pickupOtp || null,
        deliveryOtp: detail.deliveryOtp || null,
        proofImage: detail.proofImage || null,
        proofNote: detail.proofNote || null,
        pricingSnapshot: detail.pricingSnapshot || null,
        currentStage: detail.currentStage ? String(detail.currentStage).toUpperCase() : "BOOKED",
    };
};

const generateBookingStartOtp = () => Math.floor(1000 + Math.random() * 9000).toString();

const getBookingCreateStatus = (payload) => {
    if (payload.status && isValidEnumValue(payload.status, RIDE_STATUSES)) {
        return String(payload.status).toUpperCase();
    }
    if (payload.driverId) {
        return (payload.isScheduled || payload.scheduledAt) ? "SCHEDULED_CONFIRMED" : "ACCEPTED";
    }
    if (payload.isScheduled || payload.scheduledAt) return "SCHEDULED";
    return "SEARCHING";
};

const closePendingRequestsInTx = async (tx, bookingId) => {
    const openRequests = await tx.bookingRequest.findMany({
        where: {
            bookingId,
            status: { in: ["SENT", "PENDING"] },
        },
        select: { driverId: true },
    });

    if (openRequests.length > 0) {
        await tx.bookingRequest.updateMany({
            where: {
                bookingId,
                status: { in: ["SENT", "PENDING"] },
            },
            data: { status: "MISSED" },
        });
    }

    return [...new Set(openRequests.map((r) => r.driverId).filter(Boolean))];
};

const emitDriverAssignmentEvents = async ({
    booking,
    driverId,
    previousDriverId = null,
    removedDriverIds = [],
}) => {
    if (!booking || !driverId) return;

    for (const staleDriverId of removedDriverIds) {
        if (staleDriverId !== driverId) {
            realtimeService.emitToDriver(staleDriverId, "driver.request.removed", {
                bookingId: booking.bookingId,
                reason: "ASSIGNED_BY_MERCHANT",
            });
        }
    }

    if (previousDriverId && previousDriverId !== driverId) {
        realtimeService.emitToDriver(previousDriverId, "driver.booking.updated", {
            bookingId: booking.bookingId,
            bookingType: booking.bookingType,
            status: "REASSIGNED",
            action: "DRIVER_UNASSIGNED",
        });
    }

    const requestPayload = await buildDriverRequestPayloadFromBooking(booking).catch(() => ({}));
    const assignedPayload = {
        ...requestPayload,
        bookingId: booking.bookingId,
        displayId: booking.displayId || booking.bookingId,
        bookingType: booking.bookingType,
        status: booking.status,
        driverId,
        action: "DRIVER_ASSIGNED",
        assignedBy: "MERCHANT",
    };

    realtimeService.emitToDriver(driverId, "driver.booking.updated", assignedPayload);
    realtimeService.emitToDriver(driverId, "driver.booking.assigned", assignedPayload);

    const notificationTasks = [
        sendPushNotification(
            driverId,
            roleEnum.DRIVER,
            "New Ride Assigned",
            `${requestPayload?.rideModeLabel || booking.bookingType || "Ride"} has been assigned to you.`,
            {
                type: "driver.booking.assigned",
                bookingId: booking.bookingId,
                bookingType: booking.bookingType,
                status: booking.status,
            },
        ).catch((err) => {
            console.error("[MerchantBooking] Driver assignment push error:", err?.message);
        }),
    ];

    if (booking.passengerId) {
        realtimeService.emitToPassenger(booking.passengerId, "booking.driver_assigned", {
            bookingId: booking.bookingId,
            bookingType: booking.bookingType,
            driverId,
            status: booking.status,
        });

        notificationTasks.push(
            sendPushNotification(
                booking.passengerId,
                roleEnum.PASSENGER,
                "Driver Assigned",
                "A driver has been assigned to your booking.",
                {
                    type: "booking.driver_assigned",
                    bookingId: booking.bookingId,
                    driverId,
                },
            ).catch((err) => {
                console.error("[MerchantBooking] Passenger assignment push error:", err?.message);
            }),
        );
    }

    realtimeService.emitToBooking(booking.bookingId, "driver.request.accepted", {
        bookingId: booking.bookingId,
        driverId,
        status: booking.status,
    });

    await Promise.allSettled(notificationTasks);
};

const createStatusLog = async (tx, bookingId, status, note, source = "ADMIN") => {
    await tx.bookingStatusLog.create({
        data: {
            bookingId,
            status,
            title: toTitle(status),
            description: note || null,
            source,
        },
    });
};

const getBookingById = async (bookingId, merchantId = null) => {
    if (!merchantId) {
        return prisma.booking.findUnique({
            where: { bookingId: bookingId },
            include: buildBookingInclude,
        });
    }

    return prisma.booking.findFirst({
        where: {
            bookingId: bookingId,
            merchantId,
        },
        include: buildBookingInclude,
    });
};

const buildListResult = (items, total, payload) => ({
    items: items.map(bookingListItemFormatter),
    pagination: {
        page: payload.page,
        limit: payload.limit,
        total,
        totalPages: Math.ceil(total / payload.limit),
    },
});

export const getAdminBookingsHelper = async (query, merchantId = null) => {
    const payload = bookingListFormatter(query);
    const where = {
        ...buildBookingWhere(payload, false),
        ...buildMerchantBookingWhere(merchantId),
    };
    const orderBy = getOrderBy(payload, false);
    const skip = (payload.page - 1) * payload.limit;

    const [items, total] = await Promise.all([
        prisma.booking.findMany({
            where,
            include: buildBookingInclude,
            orderBy,
            skip,
            take: payload.limit,
        }),
        prisma.booking.count({ where }),
    ]);

    return returnFormatter(true, adminBookingListSuccessMessage, buildListResult(items, total, payload));
};

export const getScheduledBookingsHelper = async (query, merchantId = null) => {
    const payload = bookingListFormatter(query);
    const where = {
        ...buildBookingWhere(payload, true),
        ...buildMerchantBookingWhere(merchantId),
    };
    const orderBy = getOrderBy(payload, true);
    const skip = (payload.page - 1) * payload.limit;

    const [items, total] = await Promise.all([
        prisma.booking.findMany({
            where,
            include: buildBookingInclude,
            orderBy,
            skip,
            take: payload.limit,
        }),
        prisma.booking.count({ where }),
    ]);

    return returnFormatter(true, adminScheduledBookingListSuccessMessage, buildListResult(items, total, payload));
};

export const getAdminBookingDetailsHelper = async (bookingId, merchantId = null) => {
    if (!bookingId) {
        return returnFormatter(false, adminBookingIdRequiredMessage, null);
    }

    const booking = await getBookingById(bookingId, merchantId);
    if (!booking) {
        return returnFormatter(false, adminBookingNotFoundMessage, null);
    }

    const earnedCommission = await calculateBookingEarnedCommission(booking);

    return returnFormatter(
        true,
        adminBookingDetailSuccessMessage,
        bookingDetailFormatter(booking, { includeEarnedCommission: true, earnedCommission }),
    );
};

export const createAdminManualBookingHelper = async (body, adminUser = null, merchantId = null) => {
    const payload = bookingCreateFormatter(body);
    const validation = manualBookingSchema.safeParse(payload);
    if (!validation.success) {
        return returnFormatter(false, validation.error.issues?.[0]?.message || "Validation failed", validation.error.issues);
    }

    const baseValidation = validateBookingBase(payload);
    if (!baseValidation.status) return baseValidation;

    const categoryResolution = await resolveAndValidateCategory(payload.vehicleCategoryId, merchantId);
    if (!categoryResolution.status) {
        return returnFormatter(false, categoryResolution.error, null);
    }
    const resolvedMasterCategoryId = categoryResolution.masterCategoryId || payload.vehicleCategoryId;
    payload.vehicleCategoryId = categoryResolution.globalCategoryId;

    const merchantRefValidation = await validateMerchantBookingRefs({
        merchantId,
        passengerId: payload.passengerId,
        driverId: payload.driverId,
    });
    if (!merchantRefValidation.status) return merchantRefValidation;

    const bookingType = String(payload.bookingType).toUpperCase();
    const bookingId = payload.bookingId || createBookingId(bookingType);
    const displayId = payload.displayId || await generateUniqueBookingDisplayId(bookingType, prisma);
    const status = getBookingCreateStatus(payload);

    let calculatedFare = payload.fare !== undefined && payload.fare !== null ? toRound2(payload.fare) : null;
    let calculatedSubtotal = payload.subtotal !== undefined && payload.subtotal !== null ? toRound2(payload.subtotal) : null;
    let calculatedFinalFare = payload.finalFare !== undefined && payload.finalFare !== null ? toRound2(payload.finalFare) : (payload.fare !== undefined && payload.fare !== null ? toRound2(payload.fare) : null);
    let calculatedDriverAllowance = toRound2(payload.driverAllowance ?? 0);
    let calculatedBookingDuration = payload.bookingDuration ?? null;
    let calculatedEstimatedDistance = null;

    let pricingRuleId = null;
    let pricingScope = null;
    let pricingVersion = null;
    let pricingSnapshot = null;
    let fareBreakdownSnapshot = null;

    if (bookingType === "RENTAL") {
        delete payload.dropLocation;
        const selectedRuleId = payload.rentalRideDetail?.pricingRuleId;
        if (!selectedRuleId) {
            return returnFormatter(false, "rentalRideDetail.pricingRuleId is required", null);
        }

        const pricingRule = await prisma.pricingRule.findFirst({
            where: {
                pricingRuleId: selectedRuleId,
                merchantId,
                isActive: true,
                serviceType: { code: "RENTAL" }
            },
            include: {
                serviceType: true,
                vehicleCategory: true
            }
        });

        if (!pricingRule) {
            return returnFormatter(false, "Selected rental package not found or inactive", null);
        }

        const config = pricingRule.pricingConfig || {};
        const packageFare = Number(config.packageFare || 0);

        calculatedFare = packageFare;
        calculatedSubtotal = packageFare;
        calculatedFinalFare = packageFare;
        calculatedBookingDuration = Number(config.fixedHours || 0) * 60;
        calculatedEstimatedDistance = Number(config.fixedKm || 0);

        pricingRuleId = pricingRule.pricingRuleId;
        pricingScope = pricingRule.scope;
        pricingVersion = pricingRule.version;
        pricingSnapshot = buildPricingRuleSnapshot(pricingRule);

        payload.rentalRideDetail = {
            pricingRuleId,
            packageName: config.packageName || `${config.fixedHours || 0} hr / ${config.fixedKm || 0} km package`,
            packageHours: Number(config.fixedHours || 0),
            packageKms: Number(config.fixedKm || 0),
            packageFare: packageFare,
            extraKmCharge: Number(config.rateAfterFixedKm || 0),
            extraMinuteCharge: Number(config.rateAfterFixedTime || 0),
            scheduledDate: payload.scheduledAt ? new Date(payload.scheduledAt) : null,
            isScheduledRide: Boolean(payload.scheduledAt),
            packageDescription: config.packageName || `${config.fixedHours || 0} hr / ${config.fixedKm || 0} km package`,
            routeSummary: payload.pickupLocation.address,
        };
    }

    if (calculatedFare === null || calculatedFare === undefined || calculatedFare === 0) {
        try {
            if (bookingType === "PARCEL") {
                const category = await prisma.vehicleCategory.findUnique({
                    where: { id: payload.vehicleCategoryId }
                });
                if (category) {
                    const fareData = await calculateParcelFare({
                        merchantId,
                        vehicleCategory: category,
                        pickupLocation: payload.pickupLocation,
                        dropLocation: payload.dropLocation || payload.pickupLocation,
                        parcelCategory: payload.parcelDetail?.parcelCategory || "SMALL_PACKAGE",
                        parcelWeightText: payload.parcelDetail?.parcelWeightText || null,
                        parcelValue: Number(payload.parcelDetail?.parcelValue || 0),
                        isFragile: Boolean(payload.parcelDetail?.isFragile),
                        payAt: payload.parcelDetail?.payAt || "PICKUP",
                    });

                    if (fareData && !fareData.errorMessage) {
                        calculatedFare = fareData.fare;
                        calculatedSubtotal = fareData.subtotal;
                        calculatedFinalFare = fareData.finalFare;
                        calculatedEstimatedDistance = fareData.estimatedDistance;
                        calculatedBookingDuration = fareData.estimatedDuration;
                        pricingRuleId = fareData.pricingId || null;
                        pricingScope = fareData.pricingScope || null;
                        pricingSnapshot = fareData.fareBreakdown?.pricingRule || null;
                        fareBreakdownSnapshot = fareData.fareBreakdown || null;
                    }
                }
            } else {
                const serviceCodeMap = {
                    NORMAL: "LOCAL",
                    AIRPORT: "AIRPORT",
                    RENTAL: "RENTAL",
                    OUTSTATION: "OUTSTATION",
                };
                const serviceCode = serviceCodeMap[bookingType] || "LOCAL";
                const serviceType = await prisma.serviceTypeMaster.findFirst({
                    where: { code: serviceCode, isActive: true }
                });

                if (serviceType) {
                    let stateId = null;
                    try {
                        const reverseGeo = await getReverseGeocode(
                            Number(payload.pickupLocation.latitude),
                            Number(payload.pickupLocation.longitude),
                        );
                        if (reverseGeo?.stateName) {
                            const state = await prisma.state.findFirst({
                                where: { name: { equals: reverseGeo.stateName, mode: "insensitive" } }
                            });
                            stateId = state?.id || null;
                        }
                    } catch (e) {
                        console.warn("Manual Booking state detection failed:", e.message);
                    }

                    const pricingResolution = await resolveApplicablePricingRule({
                        merchantId,
                        stateId,
                        serviceTypeId: serviceType.id,
                        vehicleCategoryId: resolvedMasterCategoryId,
                    });

                    if (pricingResolution.status && pricingResolution.data?.pricingRule) {
                        const pricingRule = pricingResolution.data.pricingRule;
                        const { distance, duration } = await getGoogleDrivingDistanceAndDuration(
                            {
                                latitude: Number(payload.pickupLocation.latitude),
                                longitude: Number(payload.pickupLocation.longitude),
                            },
                            {
                                latitude: Number(payload.dropLocation?.latitude ?? payload.pickupLocation.latitude),
                                longitude: Number(payload.dropLocation?.longitude ?? payload.pickupLocation.longitude),
                            },
                            merchantId
                        );

                        const breakdown = calculatePricingBreakdownFromRule({
                            pricingRule,
                            distanceKm: distance,
                            durationMin: duration,
                            tripMode: payload.outstationRideDetail?.tripMode || "ONE_WAY",
                        });

                        calculatedFare = toRound2(breakdown.subtotal);
                        calculatedSubtotal = toRound2(breakdown.subtotal);
                        calculatedFinalFare = toRound2(breakdown.subtotal);
                        calculatedDriverAllowance = toRound2(breakdown.driverAllowance || 0);
                        calculatedBookingDuration = Math.ceil(duration);
                        calculatedEstimatedDistance = Number(distance.toFixed(2));
                        pricingRuleId = pricingRule.pricingRuleId;
                        pricingScope = pricingRule.scope;
                        pricingVersion = pricingRule.version;
                        pricingSnapshot = buildPricingRuleSnapshot(pricingRule);
                        fareBreakdownSnapshot = breakdown;
                    }
                }
            }
        } catch (error) {
            console.error("Auto calculation of manual booking fare failed:", error);
        }

        if (!pricingRuleId) {
            return returnFormatter(false, "No active pricing configuration found for the selected service and location. Please create a pricing rule first.", null);
        }
    }

    const advanceAmount = toRound2(payload.advanceAmount || payload.advancePaidAmount || 0);
    const advancePaymentMethod = payload.advancePaymentMethod || payload.paymentMethod || "CASH";
    const advancePaymentStatus = payload.advancePaymentStatus || (advanceAmount > 0 ? "PAID" : "PENDING");
    const remainingAmount = toRound2(Math.max(0, (calculatedFinalFare ?? calculatedFare ?? 0) - advanceAmount));

    const advancePaymentData = advanceAmount > 0 ? {
        isAdvancePaid: true,
        advanceAmount,
        paymentMethod: advancePaymentMethod,
        status: advancePaymentStatus,
        remainingAmount,
        collectedAt: new Date(),
    } : null;

    if (advancePaymentData) {
        pricingSnapshot = pricingSnapshot && typeof pricingSnapshot === "object"
            ? { ...pricingSnapshot, advancePayment: advancePaymentData }
            : { advancePayment: advancePaymentData };
        fareBreakdownSnapshot = fareBreakdownSnapshot && typeof fareBreakdownSnapshot === "object"
            ? { ...fareBreakdownSnapshot, advancePayment: advancePaymentData }
            : { advancePayment: advancePaymentData };
    }

    const startOtp = generateBookingStartOtp();
    let assignedVehicleId = payload.vehicleId || null;
    if (payload.driverId && !assignedVehicleId) {
        const assignedDriver = await prisma.driverProfile.findUnique({
            where: { driverId: payload.driverId },
            select: { vehicleId: true, vehicle: { select: { vehicleId: true } } },
        });
        assignedVehicleId = assignedDriver?.vehicle?.vehicleId || assignedDriver?.vehicleId || null;
    }

    const bookingData = {
        bookingId: bookingId,
        displayId,
        passengerId: payload.passengerId || null,
        driverId: payload.driverId || null,
        vehicleId: assignedVehicleId,
        merchantId,
        status,
        acceptedAt: payload.driverId ? new Date() : null,
        startOtp,
        bookingType,
        isRoundTrip: Boolean(body?.isRoundTrip || String(payload.outstationRideDetail?.tripMode || "").toUpperCase() === "ROUND_TRIP"),
        vehicleCategoryId: payload.vehicleCategoryId,
        pickupLat: payload.pickupLocation.latitude,
        pickupLong: payload.pickupLocation.longitude,
        pickupAddress: payload.pickupLocation.address,
        dropLat: payload.dropLocation?.latitude ?? null,
        dropLong: payload.dropLocation?.longitude ?? null,
        dropAddress: payload.dropLocation?.address ?? null,
        paymentMethod: payload.paymentMethod || "CASH",
        fare: toRound2(calculatedFare),
        subtotal: toRound2(calculatedSubtotal),
        finalFare: toRound2(calculatedFinalFare),
        discount: toRound2(payload.discount ?? 0),
        paymentStatus: "PENDING",
        cashCollectionStatus: String(payload.paymentMethod || "CASH").toUpperCase() === "CASH" ? "PENDING" : null,
        cashCollectedAt: null,
        cashCollectedBy: null,
        tipAmount: toRound2(payload.tipAmount ?? 0),
        driverAllowance: toRound2(calculatedDriverAllowance),
        bookingDuration: calculatedBookingDuration,
        estimatedDistance: calculatedEstimatedDistance,
        pricingRuleId,
        pricingScope,
        pricingVersion,
        pricingSnapshot,
        fareBreakdownSnapshot,
        isScheduled: Boolean(payload.isScheduled || payload.scheduledAt),
        scheduledAt: payload.scheduledAt || null,
        bookedFor: payload.bookedFor || "SELF",
        bookedForName: payload.bookedForName || null,
        bookedForPhone: payload.bookedForPhone || null,
    };

    const createdBooking = await prisma.$transaction(async (tx) => {
        await tx.booking.create({ data: bookingData });

        if (payload.airportRideDetail && payload.airportRideDetail.airportId && !payload.airportRideDetail.airportName) {
            const airport = await tx.airport.findUnique({
                where: { id: payload.airportRideDetail.airportId },
                select: { name: true },
            });
            if (airport) {
                payload.airportRideDetail.airportName = airport.name;
            }
        }

        const airportDetail = buildAirportDetailData(bookingId, payload.airportRideDetail);
        if (airportDetail) await tx.airportRideDetail.create({ data: airportDetail });

        const rentalDetail = buildRentalDetailData(bookingId, payload.rentalRideDetail);
        if (rentalDetail) await tx.rentalRideDetail.create({ data: rentalDetail });

        const outstationDetail = buildOutstationDetailData(bookingId, payload.outstationRideDetail);
        if (outstationDetail) await tx.outstationRideDetail.create({ data: outstationDetail });

        const parcelDetail = buildParcelDetailData(bookingId, payload.parcelDetail);
        if (parcelDetail) await tx.parcelBookingDetail.create({ data: parcelDetail });

        if (payload.driverId) {
            await syncDriverAvailability(payload.driverId, tx);
        }

        await createStatusLog(tx, bookingId, status, "Manual booking created");
        await writeAdminAuditLog(tx, {
            adminUser,
            module: "BOOKINGS",
            action: "CREATE_BOOKING",
            entityId: bookingId,
            oldValue: null,
            newValue: bookingData,
        });

        return tx.booking.findUnique({
            where: { bookingId: bookingId },
            include: buildBookingInclude,
        });
    });

    if (createdBooking.driverId) {
        await emitDriverAssignmentEvents({
            booking: createdBooking,
            driverId: createdBooking.driverId,
        });
    } else if (!["PAYMENT_REQUIRED", "COMPLETED", "CANCELED"].includes(createdBooking.status)) {
        await dispatchBookingToDrivers(createdBooking.bookingId);
    }

    sendBookingCreatedEmails({ bookingId: createdBooking.bookingId, merchantId }).catch((err) => console.error('[AdminBooking] Mail dispatch error:', err?.message));

    return returnFormatter(true, adminBookingCreatedSuccessMessage, bookingDetailFormatter(createdBooking));
};

export const assignBookingDriverHelper = async (body, adminUser = null, merchantId = null) => {
    const payload = bookingDriverActionFormatter(body);
    const validation = actionDriverSchema.safeParse(payload);
    if (!validation.success) {
        return returnFormatter(false, validation.error.issues?.[0]?.message || "Validation failed", validation.error.issues);
    }

    const booking = await getBookingById(payload.bookingId, merchantId);
    if (!booking) {
        return returnFormatter(false, adminBookingNotFoundMessage, null);
    }

    if (booking.status === "COMPLETED") {
        return returnFormatter(false, "Cannot assign driver to a completed ride.", null);
    }
    if (booking.status === "CANCELED") {
        return returnFormatter(false, "Cannot assign driver to a canceled ride.", null);
    }

    const merchantRefValidation = await validateMerchantBookingRefs({
        merchantId,
        driverId: payload.driverId,
    });
    if (!merchantRefValidation.status) return merchantRefValidation;

    const driver = await prisma.driverProfile.findFirst({
        where: {
            driverId: payload.driverId,
            ...(merchantId
                ? {
                    user: {
                        is: {
                            merchantId,
                        },
                    },
                }
                : {}),
        },
        include: {
            user: {
                select: {
                    uid: true,
                    displayId: true,
                    fullName: true,
                    phoneNo: true,
                    email: true,
                    profileImage: true,
                },
            },
            vehicle: {
                select: {
                    vehicleId: true,
                },
            },
        },
    });

    if (!driver) {
        return returnFormatter(false, "Driver not found", null);
    }

    const previousDriverId = booking.driverId || null;
    const nextStatus = booking.isScheduled || ["SCHEDULED", "SCHEDULED_CONFIRMED"].includes(booking.status)
        ? "SCHEDULED_CONFIRMED"
        : "ACCEPTED";
    const ensuredStartOtp = booking.startOtp || generateBookingStartOtp();

    const { updated, removedDriverIds } = await prisma.$transaction(async (tx) => {
        await tx.booking.update({
            where: { bookingId: booking.bookingId },
            data: {
                driverId: driver.driverId,
                vehicleId: driver.vehicle?.vehicleId || driver.vehicleId || null,
                status: nextStatus,
                acceptedAt: booking.acceptedAt || new Date(),
                ...(booking.startOtp ? {} : { startOtp: ensuredStartOtp }),
            },
        });

        const staleDriverIds = await closePendingRequestsInTx(tx, booking.bookingId);
        await syncDriverAvailability(driver.driverId, tx);
        if (previousDriverId && previousDriverId !== driver.driverId) {
            await syncDriverAvailability(previousDriverId, tx);
        }

        await createStatusLog(tx, booking.bookingId, nextStatus, payload.note || "Driver assigned by admin");
        await writeAdminAuditLog(tx, {
            adminUser,
            module: "BOOKINGS",
            action: "ASSIGN_DRIVER",
            entityId: booking.bookingId,
            oldValue: {
                driverId: booking.driverId,
                vehicleId: booking.vehicleId,
                status: booking.status,
            },
            newValue: {
                driverId: driver.driverId,
                vehicleId: driver.vehicle?.vehicleId || driver.vehicleId || null,
                status: nextStatus,
            },
        });

        const refreshed = await tx.booking.findUnique({
            where: { bookingId: booking.bookingId },
            include: buildBookingInclude,
        });

        return { updated: refreshed, removedDriverIds: staleDriverIds };
    });

    await emitDriverAssignmentEvents({
        booking: updated,
        driverId: driver.driverId,
        previousDriverId,
        removedDriverIds,
    });

    sendBookingStatusChangedEmail({
        bookingId: updated.bookingId,
        newStatus: nextStatus,
        note: payload.note || 'Driver assigned by admin',
    }).catch((err) => console.error('[AdminBooking] Assign driver mail dispatch error:', err?.message));

    return returnFormatter(true, adminBookingDriverAssignedSuccessMessage, bookingDetailFormatter(updated));
};

export const updateBookingStatusHelper = async (body, adminUser = null, merchantId = null) => {
    const payload = bookingStatusActionFormatter(body);
    const validation = actionStatusSchema.safeParse(payload);
    if (!validation.success) {
        return returnFormatter(false, validation.error.issues?.[0]?.message || "Validation failed", validation.error.issues);
    }

    const booking = await getBookingById(payload.bookingId, merchantId);
    if (!booking) {
        return returnFormatter(false, adminBookingNotFoundMessage, null);
    }

    if (booking.status === "COMPLETED" && payload.status !== booking.status) {
        return returnFormatter(false, "Completed ride status cannot be changed.", null);
    }

    if (booking.status === "CANCELED" && payload.status !== booking.status) {
        return returnFormatter(false, "Canceled ride status cannot be changed.", null);
    }

    const statusData = {
        status: payload.status,
    };

    if (payload.status === "COMPLETED") {
        statusData.completedAt = booking.completedAt || new Date();
    }

    if (payload.status === "IN_PROGRESS" && !booking.startedAt) {
        statusData.startedAt = new Date();
    }

    if (payload.status === "ACCEPTED" && !booking.acceptedAt) {
        statusData.acceptedAt = new Date();
    }

    if (payload.status === "CANCELED") {
        statusData.cancelledAt = booking.cancelledAt || new Date();
    }

    const updated = await prisma.$transaction(async (tx) => {
        await tx.booking.update({
            where: { bookingId: booking.bookingId },
            data: statusData,
        });

        await createStatusLog(tx, booking.bookingId, payload.status, payload.note || "Status updated by admin");
        await writeAdminAuditLog(tx, {
            adminUser,
            module: "BOOKINGS",
            action: "UPDATE_STATUS",
            entityId: booking.bookingId,
            oldValue: {
                status: booking.status,
            },
            newValue: statusData,
        });

        return tx.booking.findUnique({
            where: { bookingId: booking.bookingId },
            include: buildBookingInclude,
        });
    });

    sendBookingStatusChangedEmail({
        bookingId: updated.bookingId,
        previousStatus: booking.status,
        newStatus: payload.status,
        note: payload.note || 'Status updated by admin',
    }).catch((err) => console.error('[AdminBooking] Update status mail dispatch error:', err?.message));

    return returnFormatter(true, adminBookingStatusUpdatedSuccessMessage, bookingDetailFormatter(updated));
};

export const updateBookingHelper = async (body, adminUser = null, merchantId = null) => {
    const payload = bookingUpdateFormatter(body);
    const validation = updateBookingSchema.safeParse(payload);
    if (!validation.success) {
        return returnFormatter(false, validation.error.issues?.[0]?.message || "Validation failed", validation.error.issues);
    }

    const booking = await getBookingById(payload.bookingId, merchantId);
    if (!booking) {
        return returnFormatter(false, adminBookingNotFoundMessage, null);
    }

    if (booking.status === "COMPLETED" && payload.status !== undefined && payload.status !== booking.status) {
        return returnFormatter(false, "Completed ride status cannot be changed.", null);
    }
    if (booking.status === "CANCELED" && payload.status !== undefined && payload.status !== booking.status) {
        return returnFormatter(false, "Canceled ride status cannot be changed.", null);
    }

    const merchantRefValidation = await validateMerchantBookingRefs({
        merchantId,
        passengerId: payload.passengerId,
        driverId: payload.driverId,
        vehicleId: payload.vehicleId,
    });
    if (!merchantRefValidation.status) return merchantRefValidation;

    const previousDriverId = booking.driverId || null;
    const isDriverAssignedOrChanged = Boolean(payload.driverId && payload.driverId !== previousDriverId);

    const updateData = {};
    if (payload.passengerId !== undefined) updateData.passengerId = payload.passengerId || null;
    if (payload.driverId !== undefined) {
        updateData.driverId = payload.driverId || null;
        if (isDriverAssignedOrChanged) {
            updateData.acceptedAt = booking.acceptedAt || new Date();
            if (!booking.startOtp) {
                updateData.startOtp = generateBookingStartOtp();
            }
            if (payload.status === undefined && ["SEARCHING", "WAITING", "SCHEDULED", "SCHEDULED_CONFIRMED"].includes(booking.status)) {
                const isSched = payload.isScheduled !== undefined ? Boolean(payload.isScheduled) : booking.isScheduled;
                updateData.status = isSched ? "SCHEDULED_CONFIRMED" : "ACCEPTED";
            }
            if (payload.vehicleId === undefined) {
                const assignedDriver = await prisma.driverProfile.findUnique({
                    where: { driverId: payload.driverId },
                    select: { vehicleId: true, vehicle: { select: { vehicleId: true } } },
                });
                const resolvedVehId = assignedDriver?.vehicle?.vehicleId || assignedDriver?.vehicleId || null;
                if (resolvedVehId) updateData.vehicleId = resolvedVehId;
            }
        }
    }
    if (payload.vehicleCategoryId !== undefined) {
        const categoryResolution = await resolveAndValidateCategory(payload.vehicleCategoryId, merchantId);
        if (!categoryResolution.status) {
            return returnFormatter(false, categoryResolution.error, null);
        }
        updateData.vehicleCategoryId = categoryResolution.globalCategoryId;
    }
    if (payload.vehicleId !== undefined) updateData.vehicleId = payload.vehicleId || null;
    if (payload.bookingType !== undefined) updateData.bookingType = payload.bookingType;
    if (payload.paymentMethod !== undefined) updateData.paymentMethod = payload.paymentMethod || null;
    if (payload.fare !== undefined) updateData.fare = toRound2(payload.fare);
    if (payload.subtotal !== undefined) updateData.subtotal = toRound2(payload.subtotal);
    if (payload.finalFare !== undefined) updateData.finalFare = toRound2(payload.finalFare);
    if (payload.discount !== undefined) updateData.discount = toRound2(payload.discount);
    if (payload.tipAmount !== undefined) updateData.tipAmount = toRound2(payload.tipAmount);
    if (payload.bookingDuration !== undefined) updateData.bookingDuration = payload.bookingDuration;
    if (payload.driverAllowance !== undefined) updateData.driverAllowance = toRound2(payload.driverAllowance);
    if (payload.status !== undefined) updateData.status = payload.status;
    if (payload.isScheduled !== undefined) updateData.isScheduled = payload.isScheduled;
    if (payload.scheduledAt !== undefined) updateData.scheduledAt = payload.scheduledAt;
    if (payload.bookedFor !== undefined) updateData.bookedFor = payload.bookedFor;
    if (payload.bookedForName !== undefined) updateData.bookedForName = payload.bookedForName;
    if (payload.bookedForPhone !== undefined) updateData.bookedForPhone = payload.bookedForPhone;
    if (payload.pickupLocation) {
        updateData.pickupLat = payload.pickupLocation.latitude;
        updateData.pickupLong = payload.pickupLocation.longitude;
        updateData.pickupAddress = payload.pickupLocation.address;
    }
    if (payload.dropLocation !== undefined) {
        updateData.dropLat = payload.dropLocation?.latitude ?? null;
        updateData.dropLong = payload.dropLocation?.longitude ?? null;
        updateData.dropAddress = payload.dropLocation?.address ?? null;
    }

    const { updated, removedDriverIds } = await prisma.$transaction(async (tx) => {
        if (Object.keys(updateData).length) {
            await tx.booking.update({
                where: { bookingId: booking.bookingId },
                data: updateData,
            });
        }

        let staleDriverIds = [];
        if (isDriverAssignedOrChanged) {
            staleDriverIds = await closePendingRequestsInTx(tx, booking.bookingId);
            await syncDriverAvailability(payload.driverId, tx);
            if (previousDriverId) {
                await syncDriverAvailability(previousDriverId, tx);
            }
        } else if (payload.driverId === null && previousDriverId) {
            await syncDriverAvailability(previousDriverId, tx);
        }

        if (payload.airportRideDetail !== undefined) {
            if (payload.airportRideDetail && payload.airportRideDetail.airportId && !payload.airportRideDetail.airportName) {
                const airport = await tx.airport.findUnique({
                    where: { id: payload.airportRideDetail.airportId },
                    select: { name: true },
                });
                if (airport) {
                    payload.airportRideDetail.airportName = airport.name;
                }
            }
            const detail = buildAirportDetailData(booking.bookingId, payload.airportRideDetail);
            if (detail) {
                await tx.airportRideDetail.upsert({
                    where: { bookingId: booking.bookingId },
                    create: detail,
                    update: detail,
                });
            }
        }

        if (payload.rentalRideDetail !== undefined) {
            const detail = buildRentalDetailData(booking.bookingId, payload.rentalRideDetail);
            if (detail) {
                await tx.rentalRideDetail.upsert({
                    where: { bookingId: booking.bookingId },
                    create: detail,
                    update: detail,
                });
            }
        }

        if (payload.outstationRideDetail !== undefined) {
            const detail = buildOutstationDetailData(booking.bookingId, payload.outstationRideDetail);
            if (detail) {
                await tx.outstationRideDetail.upsert({
                    where: { bookingId: booking.bookingId },
                    create: detail,
                    update: detail,
                });
            }
        }

        if (payload.parcelDetail !== undefined) {
            const detail = buildParcelDetailData(booking.bookingId, payload.parcelDetail);
            if (detail) {
                await tx.parcelBookingDetail.upsert({
                    where: { bookingId: booking.bookingId },
                    create: detail,
                    update: detail,
                });
            }
        }

        await createStatusLog(tx, booking.bookingId, updateData.status || payload.status || booking.status, "Booking updated by admin");
        await writeAdminAuditLog(tx, {
            adminUser,
            module: "BOOKINGS",
            action: "UPDATE_BOOKING",
            entityId: booking.bookingId,
            oldValue: booking,
            newValue: updateData,
        });

        const refreshed = await tx.booking.findUnique({
            where: { bookingId: booking.bookingId },
            include: buildBookingInclude,
        });

        return { updated: refreshed, removedDriverIds: staleDriverIds };
    });

    if (isDriverAssignedOrChanged && updated?.driverId) {
        await emitDriverAssignmentEvents({
            booking: updated,
            driverId: updated.driverId,
            previousDriverId,
            removedDriverIds,
        });
    }

    return returnFormatter(true, adminBookingUpdatedSuccessMessage, bookingDetailFormatter(updated));
};

export const cancelBookingHelper = async (body, adminUser = null, merchantId = null) => {
    const payload = bookingCancelFormatter(body);
    const validation = actionCancelSchema.safeParse(payload);
    if (!validation.success) {
        return returnFormatter(false, validation.error.issues?.[0]?.message || "Validation failed", validation.error.issues);
    }

    const booking = await getBookingById(payload.bookingId, merchantId);
    if (!booking) {
        return returnFormatter(false, adminBookingNotFoundMessage, null);
    }

    if (booking.status === "COMPLETED") {
        return returnFormatter(false, "Completed ride cannot be canceled.", null);
    }
    if (booking.status === "CANCELED") {
        return returnFormatter(false, "Ride is already canceled.", null);
    }

    const updated = await prisma.$transaction(async (tx) => {
        await tx.booking.update({
            where: { bookingId: booking.bookingId },
            data: {
                status: "CANCELED",
                cancellationReason: payload.cancellationReason || "Cancelled by admin",
                cancelledAt: booking.cancelledAt || new Date(),
            },
        });

        if (booking.driverId) {
            await tx.driverProfile.update({
                where: { driverId: booking.driverId },
                data: {
                    isAvailable: true,
                    updatedAt: new Date(),
                },
            });
        }

        await tx.bookingRequest.updateMany({
            where: {
                bookingId: booking.bookingId,
                status: {
                    in: ["SENT", "PENDING"],
                },
            },
            data: {
                status: "MISSED",
            },
        });

        await createStatusLog(tx, booking.bookingId, "CANCELED", payload.cancellationReason || "Cancelled by admin");
        await writeAdminAuditLog(tx, {
            adminUser,
            module: "BOOKINGS",
            action: "CANCEL_BOOKING",
            entityId: booking.bookingId,
            oldValue: {
                status: booking.status,
                cancellationReason: booking.cancellationReason ?? null,
            },
            newValue: {
                status: "CANCELED",
                cancellationReason: payload.cancellationReason || "Cancelled by admin",
            },
        });

        return tx.booking.findUnique({
            where: { bookingId: booking.bookingId },
            include: buildBookingInclude,
        });
    });

    sendBookingStatusChangedEmail({
        bookingId: updated.bookingId,
        newStatus: 'CANCELED',
        reason: payload.cancellationReason || 'Cancelled by admin',
    }).catch((err) => console.error('[AdminBooking] Cancel mail dispatch error:', err?.message));

    return returnFormatter(true, adminBookingCancelledSuccessMessage, bookingDetailFormatter(updated));
};

export const exportAdminBookingsHelper = async (query, merchantId = null) => {
    const payload = bookingExportFormatter(query);
    const scheduledOnly = payload.view === "scheduled";
    const where = {
        ...buildBookingWhere(payload, scheduledOnly),
        ...buildMerchantBookingWhere(merchantId),
    };
    const orderBy = getOrderBy(payload, scheduledOnly);

    const items = await prisma.booking.findMany({
        where,
        include: buildBookingInclude,
        orderBy,
    });

    return returnFormatter(true, adminBookingExportSuccessMessage, items.map(bookingListItemFormatter));
};

export const getMerchantAllowedServicesHelper = async (merchantFeatures = {}) => {
    const serviceFeatureKeys = [
        'LOCAL_RIDE',
        'RENTAL',
        'OUTSTATION',
        'AIRPORT',
        'PARCEL',
    ];

    const allowedServicesList = serviceFeatureKeys.filter(
        (key) => merchantFeatures[key]?.enabled === true
    );

    return {
        status: true,
        message: "Allowed services fetched successfully",
        data: allowedServicesList
    };
};

export const getAvailableDriversDropdownHelper = async (merchantId, vehicleCategoryId, search = "") => {
    if (!vehicleCategoryId) {
        return returnFormatter(false, "Vehicle category ID is required", null);
    }

    const categoryResolution = await resolveAndValidateCategory(vehicleCategoryId, merchantId);
    if (!categoryResolution.status) {
        return returnFormatter(false, categoryResolution.error, null);
    }
    const globalCategoryId = categoryResolution.globalCategoryId;

    const where = {
        user: {
            is: {
                isDeleted: false,
                merchantId: merchantId,
            },
        },
        status: "ACTIVE",
        isBlockedByAdmin: false,
        vehicle: {
            is: {
                vehicleCategoryId: globalCategoryId,
                isActive: true,
            },
        },
        OR: [
            { isMerchantOwned: true },
            {
                isMerchantOwned: false,
                onboardingStatus: "COMPLETED",
            },
        ],
    };

    if (search) {
        const searchNormalized = String(search).trim();
        where.AND = [
            ...(where.AND || []),
            {
                OR: [
                    { firstName: { contains: searchNormalized, mode: "insensitive" } },
                    { lastName: { contains: searchNormalized, mode: "insensitive" } },
                    {
                        user: {
                            is: {
                                fullName: { contains: searchNormalized, mode: "insensitive" },
                                phoneNo: { contains: searchNormalized, mode: "insensitive" },
                                email: { contains: searchNormalized, mode: "insensitive" },
                            },
                        },
                    },
                    {
                        vehicle: {
                            is: {
                                vehiclePlateNo: { contains: searchNormalized, mode: "insensitive" },
                            },
                        },
                    },
                ],
            },
        ];
    }

    const drivers = await prisma.driverProfile.findMany({
        where,
        select: {
            driverId: true,
            firstName: true,
            lastName: true,
            isOnline: true,
            isAvailable: true,
            user: {
                select: {
                    fullName: true,
                    phoneNo: true,
                    email: true,
                },
            },
            vehicle: {
                select: {
                    vehiclePlateNo: true,
                },
            },
        },
        orderBy: {
            firstName: "asc",
        },
    });

    const formattedDrivers = drivers.map((driver) => {
        const fullName = driver.user?.fullName ||
            [driver.firstName, driver.lastName].filter(Boolean).join(" ") ||
            "Unknown Driver";

        return {
            driverId: driver.driverId,
            fullName,
            phoneNo: driver.user?.phoneNo || null,
            email: driver.user?.email || null,
            vehiclePlateNo: driver.vehicle?.vehiclePlateNo || null,
            isOnline: driver.isOnline,
            isAvailable: driver.isAvailable,
        };
    });

    return returnFormatter(true, "Available drivers dropdown list fetched successfully", formattedDrivers);
};








