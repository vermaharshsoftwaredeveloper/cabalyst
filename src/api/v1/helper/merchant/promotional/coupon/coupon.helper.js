import { randomBytes } from "crypto";
import prisma from "../../../../config/db.js";
import { returnFormatter } from "../../../../formatters/common.formatter.js";
import { writeMerchantAuditLog } from "../../audit/merchantAudit.helper.js";
import {
    buildInclusiveDateRange,
    getExpiryLookupThreshold,
    isExpiryDateExpired,
    normalizeEndOfDay,
} from "../../../../utils/dateRange.util.js";

const writeAdminAuditLog = async (tx, payload = {}) => {
    const adminUser = payload.adminUser;
    const performedBy = typeof adminUser === 'string' ? adminUser : adminUser?.uid || null;
    let merchantId = adminUser?.merchantId || null;

    if (!merchantId && performedBy) {
        const dbUser = await prisma.user.findUnique({
            where: { uid: performedBy },
            select: { merchantId: true }
        });
        merchantId = dbUser?.merchantId || null;
    }

    return writeMerchantAuditLog(tx, {
        merchantId,
        action: payload.action,
        entityId: payload.entityId,
        oldValue: payload.oldValue,
        newValue: payload.newValue,
        performedBy,
    });
};

const generateCouponCode = () => {
    const hex = randomBytes(3).toString("hex").toUpperCase();
    return `CPN-${hex}`;
};

const formatCouponItem = (coupon) => {
    const now = new Date();
    let computedStatus = "ACTIVE";

    if (coupon.isUsed) {
        computedStatus = "USED";
    } else if (coupon.expiryDate && isExpiryDateExpired(coupon.expiryDate, now)) {
        computedStatus = "EXPIRED";
    }

    return {
        id: coupon.id,
        couponCode: coupon.couponCode,
        title: coupon.title,
        description: coupon.description,
        discountValue: Number(coupon.discountValue || 0),
        passengerId: coupon.passengerId,
        isUsed: Boolean(coupon.isUsed),
        usedAt: coupon.usedAt,
        expiryDate: coupon.expiryDate,
        createdAt: coupon.createdAt,
        updatedAt: coupon.updatedAt,
        status: computedStatus,
        passenger: coupon.passenger
            ? {
                  id: coupon.passenger.passengerId,
                  user: coupon.passenger.user
                      ? {
                            fullName: coupon.passenger.user.fullName,
                            email: coupon.passenger.user.email,
                            phoneNumber: coupon.passenger.user.phoneNo,
                        }
                      : undefined,
              }
            : undefined,
    };
};

export const createCouponHelper = async (body, adminUser = null, merchantId = null) => {
    if (!merchantId) {
        return returnFormatter(false, "Merchant context is required.");
    }
    if (!body.passengerId || String(body.passengerId).trim() === "") {
        return returnFormatter(false, "passengerId is required.");
    }
    if (!body.title || String(body.title).trim() === "") {
        return returnFormatter(false, "title is required.");
    }
    if (body.discountValue === undefined || Number(body.discountValue) < 0) {
        return returnFormatter(false, "discountValue must be a non-negative number.");
    }
    if (!body.expiryDate) {
        return returnFormatter(false, "expiryDate is required.");
    }

    const now = new Date();
    const expiryDate = normalizeEndOfDay(body.expiryDate);

    if (!expiryDate || expiryDate <= now) {
        return returnFormatter(false, "expiryDate must be in the future.");
    }

    const code = body.couponCode ? String(body.couponCode).trim().toUpperCase() : generateCouponCode();

    const existing = await prisma.coupon.findUnique({
        where: { couponCode: code },
    });
    if (existing) {
        return returnFormatter(false, `Coupon code '${code}' already exists.`);
    }

    const passengerExists = await prisma.passengerProfile.findUnique({
        where: { passengerId: body.passengerId },
    });
    if (!passengerExists) {
        return returnFormatter(false, `Passenger with ID '${body.passengerId}' not found.`);
    }

    const coupon = await prisma.coupon.create({
        data: {
            merchantId,
            couponCode: code,
            title: String(body.title).trim(),
            description: body.description ? String(body.description).trim() : null,
            discountValue: Number(body.discountValue),
            passengerId: body.passengerId,
            expiryDate,
        },
        include: {
            passenger: {
                include: {
                    user: true,
                },
            },
        },
    });

    await writeAdminAuditLog(prisma, {
        adminUser,
        module: "PROMOTIONS",
        action: "COUPON_CREATE",
        entityId: coupon.id,
        oldValue: null,
        newValue: { couponCode: coupon.couponCode, passengerId: coupon.passengerId, discountValue: coupon.discountValue },
    });

    return returnFormatter(true, "Coupon created successfully", formatCouponItem(coupon));
};

export const listCouponsHelper = async (query = {}, merchantId = null) => {
    if (!merchantId) {
        return returnFormatter(false, "Merchant context is required.");
    }

    const page = Number(query.page) > 0 ? Number(query.page) : 1;
    const limit = Number(query.limit) > 0 ? Number(query.limit) : 10;
    const skip = (page - 1) * limit;
    const now = new Date();

    const where = { merchantId };
    const andConditions = [];

    if (query.customerId || query.passengerId) {
        andConditions.push({ passengerId: query.customerId || query.passengerId });
    }

    if (query.status) {
        const s = String(query.status).trim().toUpperCase();
        const expiryThreshold = getExpiryLookupThreshold(now);
        if (s === "ACTIVE") {
            andConditions.push({ isUsed: false });
            andConditions.push({ expiryDate: { gte: expiryThreshold } });
        } else if (s === "USED") {
            andConditions.push({ isUsed: true });
        } else if (s === "EXPIRED") {
            andConditions.push({ isUsed: false });
            andConditions.push({ expiryDate: { lt: expiryThreshold } });
        }
    }

    const createdRange = buildInclusiveDateRange(query.fromDate, query.toDate);
    if (createdRange) {
        andConditions.push({ createdAt: createdRange });
    }

    if (query.search && String(query.search).trim()) {
        const term = String(query.search).trim();
        andConditions.push({
            OR: [
                { couponCode: { contains: term, mode: "insensitive" } },
                { title: { contains: term, mode: "insensitive" } },
                { description: { contains: term, mode: "insensitive" } },
                {
                    passenger: {
                        OR: [
                            { passengerId: { contains: term, mode: "insensitive" } },
                            { firstName: { contains: term, mode: "insensitive" } },
                            { lastName: { contains: term, mode: "insensitive" } },
                            {
                                user: {
                                    OR: [
                                        { fullName: { contains: term, mode: "insensitive" } },
                                        { email: { contains: term, mode: "insensitive" } },
                                        { phoneNo: { contains: term, mode: "insensitive" } },
                                    ],
                                },
                            },
                        ],
                    },
                },
            ],
        });
    }

    if (andConditions.length > 0) {
        where.AND = andConditions;
    }

    const [records, total] = await Promise.all([
        prisma.coupon.findMany({
            where,
            include: {
                passenger: {
                    include: {
                        user: true,
                    },
                },
            },
            orderBy: { createdAt: "desc" },
            skip,
            take: limit,
        }),
        prisma.coupon.count({ where }),
    ]);

    return returnFormatter(true, "Coupons retrieved successfully", {
        records: records.map(formatCouponItem),
        pagination: {
            page,
            limit,
            total,
            totalPages: Math.max(1, Math.ceil(total / limit)),
        },
    });
};

export const getCouponHistoryListHelper = async (query = {}, merchantId = null) => {
    const result = await listCouponsHelper(query, merchantId);
    if (result.status) {
        result.message = "Coupon history logs fetched successfully";
    }
    return result;
};

export const getCouponDetailsHelper = async (id, merchantId = null) => {
    if (!id) {
        return returnFormatter(false, "Coupon ID is required.");
    }
    if (!merchantId) {
        return returnFormatter(false, "Merchant context is required.");
    }

    const coupon = await prisma.coupon.findFirst({
        where: { id, merchantId },
        include: {
            passenger: {
                include: {
                    user: true,
                },
            },
        },
    });

    if (!coupon) {
        return returnFormatter(false, `Coupon with ID '${id}' not found.`);
    }

    return returnFormatter(true, "Coupon details retrieved successfully", formatCouponItem(coupon));
};

export const updateCouponHelper = async (id, body, adminUser = null, merchantId = null) => {
    if (!id) {
        return returnFormatter(false, "Coupon ID is required.");
    }
    if (!merchantId) {
        return returnFormatter(false, "Merchant context is required.");
    }

    const coupon = await prisma.coupon.findFirst({
        where: { id, merchantId },
    });
    if (!coupon) {
        return returnFormatter(false, `Coupon with ID '${id}' not found.`);
    }

    if (body.couponCode) {
        const code = String(body.couponCode).trim().toUpperCase();
        const existing = await prisma.coupon.findFirst({
            where: { couponCode: code, NOT: { id } },
        });
        if (existing) {
            return returnFormatter(false, `Coupon code '${code}' already exists.`);
        }
    }

    if (body.passengerId !== undefined) {
        if (!body.passengerId || String(body.passengerId).trim() === "") {
            return returnFormatter(false, "passengerId cannot be empty.");
        }
        const passengerExists = await prisma.passengerProfile.findUnique({
            where: { passengerId: body.passengerId },
        });
        if (!passengerExists) {
            return returnFormatter(false, `Passenger with ID '${body.passengerId}' not found.`);
        }
    }

    const data = {
        couponCode: body.couponCode ? String(body.couponCode).trim().toUpperCase() : undefined,
        title: body.title ? String(body.title).trim() : undefined,
        description: body.description !== undefined ? (body.description ? String(body.description).trim() : null) : undefined,
        discountValue: body.discountValue !== undefined ? Number(body.discountValue) : undefined,
        passengerId: body.passengerId !== undefined ? body.passengerId : undefined,
        expiryDate: body.expiryDate ? new Date(body.expiryDate) : undefined,
        isUsed: body.isUsed !== undefined ? Boolean(body.isUsed) : undefined,
        usedAt: body.usedAt !== undefined ? (body.usedAt ? new Date(body.usedAt) : null) : undefined,
    };

    const updated = await prisma.coupon.update({
        where: { id },
        data,
        include: {
            passenger: {
                include: {
                    user: true,
                },
            },
        },
    });

    await writeAdminAuditLog(prisma, {
        adminUser,
        module: "PROMOTIONS",
        action: "COUPON_UPDATE",
        entityId: id,
        oldValue: { couponCode: coupon.couponCode, discountValue: coupon.discountValue, expiryDate: coupon.expiryDate },
        newValue: { couponCode: updated.couponCode, discountValue: updated.discountValue, expiryDate: updated.expiryDate },
    });

    return returnFormatter(true, "Coupon updated successfully", formatCouponItem(updated));
};

export const deleteCouponHelper = async (id, adminUser = null, merchantId = null) => {
    if (!id) {
        return returnFormatter(false, "Coupon ID is required.");
    }
    if (!merchantId) {
        return returnFormatter(false, "Merchant context is required.");
    }

    const coupon = await prisma.coupon.findFirst({
        where: { id, merchantId },
    });
    if (!coupon) {
        return returnFormatter(false, `Coupon with ID '${id}' not found.`);
    }

    await prisma.coupon.delete({
        where: { id },
    });

    await writeAdminAuditLog(prisma, {
        adminUser,
        module: "PROMOTIONS",
        action: "COUPON_DELETE",
        entityId: id,
        oldValue: { couponCode: coupon.couponCode, passengerId: coupon.passengerId },
        newValue: null,
    });

    return returnFormatter(true, "Coupon deleted successfully", null);
};

export const getMyCouponsHelper = async (passengerId, merchantId = null) => {
    if (!passengerId) {
        return returnFormatter(false, "passengerId is required.");
    }
    if (!merchantId) {
        return returnFormatter(false, "Merchant context is required.");
    }

    const now = new Date();
    const myCoupons = await prisma.coupon.findMany({
        where: {
            merchantId,
            passengerId,
            isUsed: false,
            expiryDate: { gte: now },
        },
        include: {
            passenger: {
                include: {
                    user: true,
                },
            },
        },
        orderBy: { createdAt: "desc" },
    });

    return returnFormatter(true, "My coupons retrieved successfully", myCoupons.map(formatCouponItem));
};
