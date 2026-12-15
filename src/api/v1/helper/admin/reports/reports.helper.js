import prisma from "../../../config/db.js";
import { returnFormatter } from "../../../formatters/common.formatter.js";
import { toRound2 } from "../../../utils/currency.js";
import {
    promocodeReportQueryFormatter,
    reportsDateRangeFormatter
} from "../../../formatters/admin/reports/reports.formatter.js";
import {
    adminPromocodeReportSuccessMessage,
    adminReportDateRangeInvalidMessage,
    adminTripsReportSuccessMessage
} from "../../../constants/adminMessage.constant.js";

const bookingTypeLabels = {
    NORMAL: "Local",
    OUTSTATION: "Outstation",
    AIRPORT: "Airport",
    RENTAL: "Rental",
    PARCEL: "Parcel"
};

const reportBookingTypes = Object.keys(bookingTypeLabels);
const promoStatuses = ["ACTIVE", "DISABLED", "EXPIRED"];

const toNumber = (value) => toRound2(value);

const buildDateRangeWhere = (field, startDate, endDate) => {
    if (!startDate && !endDate) return {};

    const range = {};

    if (startDate) {
        const normalizedStart = new Date(startDate);
        normalizedStart.setHours(0, 0, 0, 0);
        range.gte = normalizedStart;
    }

    if (endDate) {
        const normalizedEnd = new Date(endDate);
        normalizedEnd.setHours(23, 59, 59, 999);
        range.lte = normalizedEnd;
    }

    return { [field]: range };
};

const validateDateRange = (startDate, endDate) => {
    if (startDate && endDate && startDate > endDate) {
        return returnFormatter(false, adminReportDateRangeInvalidMessage);
    }

    return returnFormatter(true, "", null);
};

const getPromoStatus = (promo) => {
    const expiryDate = promo?.expiryDate ? new Date(promo.expiryDate) : null;

    if (expiryDate && expiryDate < new Date()) {
        return "EXPIRED";
    }

    return promo?.isEnabled ? "ACTIVE" : "DISABLED";
};

export const getTripsReportHelper = async (query = {}) => {
    const payload = reportsDateRangeFormatter(query);
    const validation = validateDateRange(payload.startDate, payload.endDate);
    if (!validation.status) return validation;

    const where = {
        bookingType: {
            in: reportBookingTypes
        },
        ...buildDateRangeWhere("createdAt", payload.startDate, payload.endDate)
    };

    const bookings = await prisma.booking.findMany({
        where,
        select: {
            bookingType: true,
            status: true,
            finalFare: true
        }
    });

    const summaryMap = reportBookingTypes.reduce((accumulator, bookingType) => {
        accumulator[bookingType] = {
            type: bookingTypeLabels[bookingType],
            total: 0,
            completed: 0,
            cancelled: 0,
            revenue: 0
        };
        return accumulator;
    }, {});

    for (const booking of bookings) {
        const bucket = summaryMap[booking.bookingType];
        if (!bucket) continue;

        bucket.total += 1;

        if (booking.status === "COMPLETED") {
            bucket.completed += 1;
            bucket.revenue = toRound2(bucket.revenue + toNumber(booking.finalFare));
        }

        if (booking.status === "CANCELED") {
            bucket.cancelled += 1;
        }
    }

    return returnFormatter(true, adminTripsReportSuccessMessage, {
        items: reportBookingTypes.map((bookingType) => ({
            ...summaryMap[bookingType],
            revenue: toRound2(summaryMap[bookingType].revenue)
        })),
        filters: {
            startDate: payload.startDate,
            endDate: payload.endDate
        }
    });
};

export const getPromocodeReportHelper = async (query = {}) => {
    const payload = promocodeReportQueryFormatter(query);
    const validation = validateDateRange(payload.startDate, payload.endDate);
    if (!validation.status) return validation;

    const where = {};
    const usageWhere = buildDateRangeWhere("usedAt", payload.startDate, payload.endDate);
    const now = new Date();

    if (payload.search) {
        where.OR = [
            { code: { contains: payload.search, mode: "insensitive" } },
            { title: { contains: payload.search, mode: "insensitive" } },
            { serviceType: { is: { name: { contains: payload.search, mode: "insensitive" } } } }
        ];
    }

    if (payload.serviceTypeId) {
        where.serviceTypeId = payload.serviceTypeId;
    }

    if (promoStatuses.includes(payload.status)) {
        if (payload.status === "ACTIVE") {
            where.isEnabled = true;
            where.expiryDate = { gte: now };
        } else if (payload.status === "DISABLED") {
            where.isEnabled = false;
        } else if (payload.status === "EXPIRED") {
            where.expiryDate = { lt: now };
        }
    }

    const skip = (payload.page - 1) * payload.limit;

    const [promoCodes, total] = await Promise.all([
        prisma.promoCode.findMany({
            where,
            skip,
            take: payload.limit,
            orderBy: { createdAt: "desc" },
            include: {
                serviceType: {
                    select: {
                        id: true,
                        name: true,
                        code: true
                    }
                }
            }
        }),
        prisma.promoCode.count({ where })
    ]);

    const promoIds = promoCodes.map((promo) => promo.id);

    const usageGroups = promoIds.length
        ? await prisma.adminPromoUsage.groupBy({
              by: ["promoCodeId"],
              where: {
                  promoCodeId: {
                      in: promoIds
                  },
                  ...usageWhere
              },
              _count: {
                  promoCodeId: true
              },
              _sum: {
                  discountAmount: true
              }
          })
        : [];

    const usageMap = new Map(
        usageGroups.map((group) => [
            group.promoCodeId,
            {
                usedCount: group._count.promoCodeId || 0,
                discountGiven: toNumber(group._sum.discountAmount)
            }
        ])
    );

    return returnFormatter(true, adminPromocodeReportSuccessMessage, {
        items: promoCodes.map((promo) => {
            const usage = usageMap.get(promo.id) || { usedCount: 0, discountGiven: 0 };

            return {
                id: promo.id,
                code: promo.code,
                title: promo.title || null,
                serviceTypeId: promo.serviceTypeId || null,
                serviceType: promo.serviceType || null,
                usedCount: usage.usedCount,
                discountGiven: toRound2(usage.discountGiven),
                status: getPromoStatus(promo),
                isEnabled: promo.isEnabled,
                expiryDate: promo.expiryDate,
                createdAt: promo.createdAt,
                updatedAt: promo.updatedAt
            };
        }),
        pagination: {
            page: payload.page,
            limit: payload.limit,
            total,
            totalPages: Math.ceil(total / payload.limit)
        },
        filters: {
            startDate: payload.startDate,
            endDate: payload.endDate,
            serviceTypeId: payload.serviceTypeId || "",
            search: payload.search,
            status: payload.status || ""
        }
    });
};
