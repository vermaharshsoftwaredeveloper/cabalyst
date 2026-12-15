import prisma from "../../../../config/db.js";
import { returnFormatter } from "../../../../formatters/common.formatter.js";
import { writeMerchantAuditLog } from "../../audit/merchantAudit.helper.js";
import { getExpiryLookupThreshold, isExpiryDateExpired } from "../../../../utils/dateRange.util.js";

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
import {
    promoCodeCreateFormatter,
    promoCodeListFormatter,
    promoCodeStatusFormatter,
    promoCodeUpdateFormatter
} from "../../../../formatters/merchant/promotional/promocode/promocode.formatter.js";
import {
    addPromoCodeSuccessMessage,
    invalidStatusMessage,
    invalidPromoCodeIdMessage,
    promoApplicableToRequiredMessage,
    promoCityNotFoundMessage,
    promoCityRequiredMessage,
    promoCodeAlreadyExistMessage,
    promoCodeCodeRequiredMessage,
    promoCodeDeleteMessage,
    promoCodeDetailSuccessMessage,
    promoCodeListSuccessMessage,
    promoCodeNotFoundMessage,
    promoCodeStatusUpdateMessage,
    promoTitleRequiredMessage,
    promoCodeUpdateMessage,
    promoDeleteBlockedMessage,
    promoDiscountTypeRequiredMessage,
    promoDiscountValueInvalidMessage,
    promoDiscountValueRequiredMessage,
    promoExpiryDateRequiredMessage,
    promoLocationScopeInvalidMessage,
    promoLocationScopeRequiredMessage,
    promoMaxDiscountAmountInvalidMessage,
    promoMaxUsagePerUserInvalidMessage,
    promoMinOrderValueInvalidMessage,
    promoStateNotFoundMessage,
    promoStateRequiredMessage,
    promoUsageLimitInvalidMessage,
    serviceTypeCodeRequiredMessage,
    serviceTypeNotFoundMessage
} from "../../../../constants/adminMessage.constant.js";

const discountTypes = ["PERCENTAGE", "FIXED"];
const locationScopes = ["GLOBAL", "STATE", "CITY"];
const serviceTypeCodes = ["LOCAL", "AIRPORT", "RENTAL", "OUTSTATION", "PARCEL"];

const promoCodeInclude = {
    serviceType: {
        select: {
            id: true,
            name: true,
            code: true
        }
    },
    state: {
        select: {
            id: true,
            name: true,
            code: true
        }
    },
    city: {
        select: {
            id: true,
            name: true,
            stateId: true,
            state: {
                select: {
                    id: true,
                    name: true,
                    code: true
                }
            }
        }
    },
    _count: {
        select: {
            usages: true,
            bookings: true,
            rules: true
        }
    }
};

const toNumber = (value) => {
    if (value === null || value === undefined) return null;
    if (typeof value?.toNumber === "function") return value.toNumber();
    return Number(value);
};

const isValidDate = (value) => value instanceof Date && !Number.isNaN(value.getTime());

const getPromoStatus = (promo) => {
    if (promo?.expiryDate && isExpiryDateExpired(promo.expiryDate)) {
        return "EXPIRED";
    }

    return promo?.isEnabled ? "ACTIVE" : "DISABLED";
};

const getLocationLabel = (promo) => {
    if (promo.locationScope === "STATE") {
        return promo.state?.name || "State";
    }

    if (promo.locationScope === "CITY") {
        return promo.city?.name || "City";
    }

    return "Global";
};

const getDiscountDisplay = (promo) => {
    const discountValue = toNumber(promo.discountValue) || 0;
    return promo.discountType === "PERCENTAGE" ? `${discountValue}%` : `₹${discountValue}`;
};

const formatPromoCodeItem = (promo, discountGivenTotal = 0) => {
    const usedCount = promo?._count?.usages || 0;
    const usageLimit = promo?.usageLimit ?? null;

    return {
        id: promo.id,
        merchantId: promo.merchantId,
        code: promo.code,
        title: promo.title ?? null,
        serviceType: promo.serviceType?.code || null,
        applicableTo: promo.applicableTo ?? null,
        discountType: promo.discountType,
        discountValue: toNumber(promo.discountValue),
        maxDiscountAmount: toNumber(promo.maxDiscountAmount),
        minOrderValue: toNumber(promo.minOrderValue),
        discountDisplay: getDiscountDisplay(promo),
        usedCount,
        usageLimit,
        maxUsagePerUser: promo.maxUsagePerUser ?? null,
        usageDisplay: `${usedCount}/${usageLimit ?? "Unlimited"}`,
        discountGivenTotal,
        locationScope: promo.locationScope,
        locationLabel: getLocationLabel(promo),
        expiryDate: promo.expiryDate,
        status: getPromoStatus(promo),
        isEnabled: promo.isEnabled,
        stateId: promo.stateId ?? promo.city?.stateId ?? null,
        cityId: promo.cityId ?? null,
        state: promo.state || promo.city?.state || null,
        city: promo.city || null,
        canEdit: true,
        canDisable: true,
        createdAt: promo.createdAt,
        updatedAt: promo.updatedAt
    };
};

const findPromoCodeByCode = async (code, merchantId, excludeId = null) =>
    prisma.promoCode.findFirst({
        where: {
            merchantId,
            ...(excludeId ? { id: { not: excludeId } } : {}),
            code: {
                equals: code,
                mode: "insensitive"
            }
        }
    });

const getDiscountTotalsByPromoIds = async (promoIds) => {
    if (!promoIds.length) return new Map();

    const usageGroups = await prisma.adminPromoUsage.groupBy({
        by: ["promoCodeId"],
        where: {
            promoCodeId: {
                in: promoIds
            }
        },
        _sum: {
            discountAmount: true
        }
    });

    return new Map(
        usageGroups.map((item) => [
            item.promoCodeId,
            toNumber(item._sum.discountAmount) || 0
        ])
    );
};

const getDiscountTotalByPromoId = async (promoCodeId) => {
    const result = await prisma.adminPromoUsage.aggregate({
        where: { promoCodeId },
        _sum: {
            discountAmount: true
        }
    });

    return toNumber(result._sum.discountAmount) || 0;
};

const validateLocation = async (locationScope, stateId, cityId) => {
    if (!locationScope) {
        return returnFormatter(false, promoLocationScopeRequiredMessage);
    }

    if (!locationScopes.includes(locationScope)) {
        return returnFormatter(false, promoLocationScopeInvalidMessage);
    }

    if (locationScope === "GLOBAL") {
        return returnFormatter(true, "", { stateId: null, cityId: null });
    }

    if (locationScope === "STATE") {
        if (!stateId) {
            return returnFormatter(false, promoStateRequiredMessage);
        }

        const state = await prisma.state.findUnique({ where: { id: stateId } });

        if (!state) {
            return returnFormatter(false, promoStateNotFoundMessage);
        }

        return returnFormatter(true, "", { stateId: state.id, cityId: null });
    }

    if (!cityId) {
        return returnFormatter(false, promoCityRequiredMessage);
    }

    const city = await prisma.city.findUnique({ where: { id: cityId } });

    if (!city) {
        return returnFormatter(false, promoCityNotFoundMessage);
    }

    return returnFormatter(true, "", { stateId: null, cityId: city.id });
};

const validateServiceType = async (serviceTypeCode) => {
    if (!serviceTypeCode) {
        return returnFormatter(false, serviceTypeCodeRequiredMessage);
    }

    const serviceType = await prisma.serviceTypeMaster.findUnique({
        where: { code: serviceTypeCode }
    });

    if (!serviceType || !serviceType.isActive) {
        return returnFormatter(false, serviceTypeNotFoundMessage);
    }

    return returnFormatter(true, "", serviceType);
};

const validatePromoPayload = async (payload) => {
    const discountValue = toNumber(payload.discountValue);
    const maxDiscountAmount =
        payload.maxDiscountAmount === null || payload.maxDiscountAmount === undefined
            ? payload.maxDiscountAmount
            : toNumber(payload.maxDiscountAmount);

    if (!payload.code) {
        return returnFormatter(false, promoCodeCodeRequiredMessage);
    }

    if (!payload.title) {
        return returnFormatter(false, promoTitleRequiredMessage);
    }

    if (!payload.applicableTo) {
        return returnFormatter(false, promoApplicableToRequiredMessage);
    }

    let serviceTypeCode = payload.serviceType;
    if (!serviceTypeCode && payload.serviceTypeId) {
        const serviceType = await prisma.serviceTypeMaster.findUnique({
            where: { id: payload.serviceTypeId }
        });
        if (serviceType) {
            serviceTypeCode = serviceType.code;
        }
    }

    const serviceTypeValidation = await validateServiceType(serviceTypeCode);
    if (!serviceTypeValidation.status) {
        return serviceTypeValidation;
    }

    if (!payload.discountType || !discountTypes.includes(payload.discountType)) {
        return returnFormatter(false, promoDiscountTypeRequiredMessage);
    }

    if (payload.discountValue === undefined || payload.discountValue === null) {
        return returnFormatter(false, promoDiscountValueRequiredMessage);
    }

    if (!Number.isFinite(discountValue) || discountValue <= 0) {
        return returnFormatter(false, promoDiscountValueInvalidMessage);
    }

    if (
        maxDiscountAmount !== null &&
        maxDiscountAmount !== undefined &&
        (
            payload.discountType !== "PERCENTAGE" ||
            !Number.isFinite(maxDiscountAmount) ||
            maxDiscountAmount <= 0
        )
    ) {
        return returnFormatter(false, promoMaxDiscountAmountInvalidMessage);
    }

    if (
        payload.minOrderValue !== null &&
        payload.minOrderValue !== undefined &&
        (!Number.isFinite(toNumber(payload.minOrderValue)) || toNumber(payload.minOrderValue) < 0)
    ) {
        return returnFormatter(false, promoMinOrderValueInvalidMessage);
    }

    if (
        payload.usageLimit !== null &&
        payload.usageLimit !== undefined &&
        (!Number.isInteger(payload.usageLimit) || payload.usageLimit <= 0)
    ) {
        return returnFormatter(false, promoUsageLimitInvalidMessage);
    }

    if (
        payload.maxUsagePerUser !== null &&
        payload.maxUsagePerUser !== undefined &&
        (!Number.isInteger(payload.maxUsagePerUser) || payload.maxUsagePerUser <= 0)
    ) {
        return returnFormatter(false, promoMaxUsagePerUserInvalidMessage);
    }

    if (!payload.expiryDate || !isValidDate(payload.expiryDate)) {
        return returnFormatter(false, promoExpiryDateRequiredMessage);
    }

    const locationValidation = await validateLocation(
        payload.locationScope,
        payload.stateId,
        payload.cityId
    );

    if (!locationValidation.status) {
        return locationValidation;
    }

    return returnFormatter(true, "", {
        code: payload.code,
        title: payload.title,
        serviceTypeId: serviceTypeValidation.data.id,
        applicableTo: payload.applicableTo,
        discountType: payload.discountType,
        discountValue,
        maxDiscountAmount: payload.discountType === "PERCENTAGE" ? maxDiscountAmount : null,
        minOrderValue:
            payload.minOrderValue === null || payload.minOrderValue === undefined
                ? null
                : toNumber(payload.minOrderValue),
        usageLimit: payload.usageLimit ?? null,
        maxUsagePerUser: payload.maxUsagePerUser ?? null,
        expiryDate: payload.expiryDate,
        locationScope: payload.locationScope,
        stateId: locationValidation.data.stateId,
        cityId: locationValidation.data.cityId,
        isEnabled: payload.isEnabled ?? true
    });
};

export const createPromoCodeHelper = async (body, adminUser = null, merchantId = null) => {
    if (!merchantId) return returnFormatter(false, "Invalid merchant token.");

    const payload = promoCodeCreateFormatter(body);
    const validation = await validatePromoPayload(payload);
    if (!validation.status) return validation;

    const duplicatePromoCode = await findPromoCodeByCode(validation.data.code, merchantId);
    if (duplicatePromoCode) {
        return returnFormatter(false, promoCodeAlreadyExistMessage);
    }

    const promoCode = await prisma.promoCode.create({
        data: {
            ...validation.data,
            merchantId
        },
        include: promoCodeInclude
    });

    await writeAdminAuditLog(prisma, {
        adminUser,
        module: "PROMOTIONS",
        action: "CREATE_PROMO_CODE",
        entityId: promoCode.id,
        oldValue: null,
        newValue: promoCode
    });

    return returnFormatter(true, addPromoCodeSuccessMessage, formatPromoCodeItem(promoCode, 0));
};

export const getAllPromoCodesHelper = async (query, merchantId = null) => {
    if (!merchantId) return returnFormatter(false, "Invalid merchant token.");

    const payload = promoCodeListFormatter(query);
    const skip = (payload.page - 1) * payload.limit;
    const where = { merchantId };
    const now = new Date();

    if (payload.search) {
        const searchCode = payload.search.toUpperCase();
        where.OR = [
            { code: { contains: searchCode, mode: "insensitive" } },
            { serviceType: { is: { name: { contains: payload.search, mode: "insensitive" } } } },
            { state: { is: { name: { contains: payload.search, mode: "insensitive" } } } },
            { city: { is: { name: { contains: payload.search, mode: "insensitive" } } } }
        ];

        if (serviceTypeCodes.includes(searchCode)) {
            where.OR.splice(2, 0, { serviceType: { is: { code: searchCode } } });
        }
    }

    if (payload.locationScope && locationScopes.includes(payload.locationScope)) {
        where.locationScope = payload.locationScope;
    }
    if (payload.serviceType) {
        where.serviceType = {
            code: payload.serviceType
        };
    }
    if (payload.stateId) {
        where.AND = [
            ...(where.AND || []),
            {
                OR: [
                    { stateId: payload.stateId },
                    { city: { is: { stateId: payload.stateId } } }
                ]
            }
        ];
    }
    if (payload.cityId) where.cityId = payload.cityId;

    const expiryThreshold = getExpiryLookupThreshold(now);
    if (payload.status === "ACTIVE") {
        where.isEnabled = true;
        where.expiryDate = { gte: expiryThreshold };
    } else if (payload.status === "DISABLED") {
        where.isEnabled = false;
        where.expiryDate = { gte: expiryThreshold };
    } else if (payload.status === "EXPIRED") {
        where.expiryDate = { lt: expiryThreshold };
    }

    if (payload.fromDate || payload.toDate) {
        const dateFilter = {};
        if (payload.fromDate && !Number.isNaN(payload.fromDate.getTime())) {
            dateFilter.gte = payload.fromDate;
        }
        if (payload.toDate && !Number.isNaN(payload.toDate.getTime())) {
            const toDateEnd = new Date(payload.toDate);
            toDateEnd.setHours(23, 59, 59, 999);
            dateFilter.lte = toDateEnd;
        }
        if (Object.keys(dateFilter).length > 0) {
            where.createdAt = dateFilter;
        }
    }

    const [items, total] = await Promise.all([
        prisma.promoCode.findMany({
            where,
            skip,
            take: payload.limit,
            include: promoCodeInclude,
            orderBy: { createdAt: "desc" }
        }),
        prisma.promoCode.count({ where })
    ]);

    const discountTotals = await getDiscountTotalsByPromoIds(items.map((item) => item.id));

    return returnFormatter(true, promoCodeListSuccessMessage, {
        items: items.map((item) => formatPromoCodeItem(item, discountTotals.get(item.id) || 0)),
        pagination: {
            page: payload.page,
            limit: payload.limit,
            total,
            totalPages: Math.ceil(total / payload.limit)
        }
    });
};

export const getPromoCodeDetailsHelper = async (id, merchantId = null) => {
    if (!id) return returnFormatter(false, invalidPromoCodeIdMessage);
    if (!merchantId) return returnFormatter(false, "Invalid merchant token.");

    const promoCode = await prisma.promoCode.findFirst({
        where: { id, merchantId },
        include: promoCodeInclude
    });
    if (!promoCode) return returnFormatter(false, promoCodeNotFoundMessage);

    const discountGivenTotal = await getDiscountTotalByPromoId(promoCode.id);
    return returnFormatter(true, promoCodeDetailSuccessMessage, formatPromoCodeItem(promoCode, discountGivenTotal));
};

export const updatePromoCodeHelper = async (id, body, adminUser = null, merchantId = null) => {
    if (!id) return returnFormatter(false, invalidPromoCodeIdMessage);
    if (!merchantId) return returnFormatter(false, "Invalid merchant token.");

    const existingPromoCode = await prisma.promoCode.findFirst({ where: { id, merchantId } });
    if (!existingPromoCode) return returnFormatter(false, promoCodeNotFoundMessage);

    const payload = promoCodeUpdateFormatter(body);
    const mergedPayload = { ...existingPromoCode, ...payload };
    const validation = await validatePromoPayload(mergedPayload);
    if (!validation.status) return validation;

    const duplicatePromoCode = await findPromoCodeByCode(validation.data.code, merchantId, id);
    if (duplicatePromoCode) return returnFormatter(false, promoCodeAlreadyExistMessage);

    const promoCode = await prisma.promoCode.update({
        where: { id },
        data: validation.data,
        include: promoCodeInclude
    });

    await writeAdminAuditLog(prisma, {
        adminUser,
        module: "PROMOTIONS",
        action: "UPDATE_PROMO_CODE",
        entityId: promoCode.id,
        oldValue: existingPromoCode,
        newValue: promoCode
    });

    const discountGivenTotal = await getDiscountTotalByPromoId(promoCode.id);
    return returnFormatter(true, promoCodeUpdateMessage, formatPromoCodeItem(promoCode, discountGivenTotal));
};

export const changePromoCodeStatusHelper = async (id, body, adminUser = null, merchantId = null) => {
    if (!id) return returnFormatter(false, invalidPromoCodeIdMessage);
    if (!merchantId) return returnFormatter(false, "Invalid merchant token.");

    const existingPromoCode = await prisma.promoCode.findFirst({ where: { id, merchantId } });
    if (!existingPromoCode) return returnFormatter(false, promoCodeNotFoundMessage);

    const payload = promoCodeStatusFormatter(body);
    if (typeof payload.isEnabled !== "boolean") {
        return returnFormatter(false, invalidStatusMessage);
    }

    const promoCode = await prisma.promoCode.update({
        where: { id },
        data: payload,
        include: promoCodeInclude
    });

    await writeAdminAuditLog(prisma, {
        adminUser,
        module: "PROMOTIONS",
        action: "UPDATE_PROMO_CODE_STATUS",
        entityId: promoCode.id,
        oldValue: existingPromoCode,
        newValue: promoCode
    });

    const discountGivenTotal = await getDiscountTotalByPromoId(promoCode.id);
    return returnFormatter(true, promoCodeStatusUpdateMessage, formatPromoCodeItem(promoCode, discountGivenTotal));
};

export const deletePromoCodeHelper = async (id, adminUser = null, merchantId = null) => {
    if (!id) return returnFormatter(false, invalidPromoCodeIdMessage);
    if (!merchantId) return returnFormatter(false, "Invalid merchant token.");

    const existingPromoCode = await prisma.promoCode.findFirst({
        where: { id, merchantId },
        include: {
            _count: {
                select: {
                    usages: true,
                    bookings: true,
                    rules: true
                }
            }
        }
    });
    if (!existingPromoCode) return returnFormatter(false, promoCodeNotFoundMessage);

    if (
        existingPromoCode._count.usages > 0 ||
        existingPromoCode._count.bookings > 0 ||
        existingPromoCode._count.rules > 0
    ) {
        return returnFormatter(false, promoDeleteBlockedMessage);
    }

    await prisma.promoCode.delete({ where: { id } });
    await writeAdminAuditLog(prisma, {
        adminUser,
        module: "PROMOTIONS",
        action: "DELETE_PROMO_CODE",
        entityId: existingPromoCode.id,
        oldValue: existingPromoCode,
        newValue: null
    });
    return returnFormatter(true, promoCodeDeleteMessage, {});
};
