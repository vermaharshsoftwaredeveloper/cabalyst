import prisma from "../../../../config/db.js";
import { returnFormatter } from "../../../../formatters/common.formatter.js";
import { writeMerchantAuditLog } from "../../audit/merchantAudit.helper.js";
import { buildInclusiveDateRange } from "../../../../utils/dateRange.util.js";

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
    bannerCreateFormatter,
    bannerListFormatter,
    bannerStatusFormatter,
    bannerUpdateFormatter,
    isValidBannerAppTarget
} from "../../../../formatters/merchant/promotional/banner/banner.formatter.js";
import {
    addBannerSuccessMessage,
    bannerAlreadyExistMessage,
    bannerAppTargetRequiredMessage,
    bannerDeleteMessage,
    bannerDetailSuccessMessage,
    bannerImageRequiredMessage,
    bannerListSuccessMessage,
    bannerNotFoundMessage,
    bannerPositionRequiredMessage,
    bannerStatusUpdateMessage,
    bannerTitleRequiredMessage,
    bannerUpdateMessage,
    invalidBannerAppTargetMessage
} from "../../../../constants/adminMessage.constant.js";

const formatBannerItem = (banner) => {
    const now = new Date();
    let computedStatus = "ACTIVE";

    if (!banner.isActive) {
        computedStatus = "DISABLED";
    } else if (banner.startsAt && new Date(banner.startsAt) > now) {
        computedStatus = "UPCOMING";
    } else if (banner.endsAt && new Date(banner.endsAt) < now) {
        computedStatus = "EXPIRED";
    }

    return {
        id: banner.id,
        title: banner.title,
        imageUrl: banner.imageUrl,
        appTarget: banner.appTarget,
        position: banner.position,
        redirectUrl: banner.redirectUrl,
        isActive: banner.isActive,
        status: computedStatus,
        sortOrder: banner.sortOrder,
        startsAt: banner.startsAt,
        endsAt: banner.endsAt,
        createdAt: banner.createdAt,
        updatedAt: banner.updatedAt
    };
};

const validateBannerPayload = (payload) => {
    if (!payload.title) return returnFormatter(false, bannerTitleRequiredMessage);
    if (!payload.imageUrl) return returnFormatter(false, bannerImageRequiredMessage);
    if (!payload.position) return returnFormatter(false, bannerPositionRequiredMessage);
    if (!payload.appTarget) return returnFormatter(false, bannerAppTargetRequiredMessage);
    if (!isValidBannerAppTarget(payload.appTarget)) {
        return returnFormatter(false, invalidBannerAppTargetMessage);
    }
    if (payload.startsAt && payload.endsAt && payload.startsAt > payload.endsAt) {
        return returnFormatter(false, "Banner start date must be earlier than end date");
    }

    return returnFormatter(true, "", payload);
};

export const createBannerHelper = async (body, adminUser = null, merchantId = null) => {
    if (!merchantId) return returnFormatter(false, "Invalid merchant token.");

    const payload = bannerCreateFormatter(body);
    const validation = validateBannerPayload(payload);
    if (!validation.status) return validation;

    const duplicate = await prisma.adminBanner.findFirst({
        where: {
            merchantId,
            title: {
                equals: validation.data.title,
                mode: "insensitive"
            },
            position: validation.data.position,
            appTarget: validation.data.appTarget
        }
    });
    if (duplicate) return returnFormatter(false, bannerAlreadyExistMessage);

    const banner = await prisma.adminBanner.create({
        data: {
            ...validation.data,
            merchantId,
        }
    });
    await writeAdminAuditLog(prisma, {
        adminUser,
        module: "PROMOTIONS",
        action: "CREATE_BANNER",
        entityId: banner.id,
        oldValue: null,
        newValue: banner
    });
    return returnFormatter(true, addBannerSuccessMessage, formatBannerItem(banner));
};

export const getAllBannersHelper = async (query, merchantId = null) => {
    if (!merchantId) return returnFormatter(false, "Invalid merchant token.");

    const payload = bannerListFormatter(query);
    const skip = (payload.page - 1) * payload.limit;
    const where = { merchantId };

    if (payload.search) {
        where.OR = [
            { title: { contains: payload.search, mode: "insensitive" } },
            { position: { contains: payload.search, mode: "insensitive" } }
        ];
    }
    if (payload.appTarget && isValidBannerAppTarget(payload.appTarget)) where.appTarget = payload.appTarget;
    if (payload.position) where.position = { contains: payload.position, mode: "insensitive" };
    const andConditions = [];
    const now = new Date();

    if (payload.isActive !== undefined && payload.isActive !== "") {
        const isQueryingActive = payload.isActive === "true";
        if (isQueryingActive) {
            where.isActive = true;
            andConditions.push({
                OR: [
                    { startsAt: null },
                    { startsAt: { lte: now } }
                ]
            });
            andConditions.push({
                OR: [
                    { endsAt: null },
                    { endsAt: { gte: now } }
                ]
            });
        } else {
            andConditions.push({
                OR: [
                    { isActive: false },
                    { startsAt: { gt: now } },
                    { endsAt: { lt: now } }
                ]
            });
        }
    }
    const createdRange = buildInclusiveDateRange(payload.fromDate, payload.toDate);
    if (createdRange) {
        andConditions.push({ createdAt: createdRange });
    }

    if (payload.displayStatus) {
        if (payload.displayStatus === "UPCOMING") {
            andConditions.push({ startsAt: { gt: now } });
        } else if (payload.displayStatus === "RUNNING") {
            andConditions.push({ isActive: true });
            andConditions.push({
                OR: [
                    { startsAt: null },
                    { startsAt: { lte: now } }
                ]
            });
            andConditions.push({
                OR: [
                    { endsAt: null },
                    { endsAt: { gte: now } }
                ]
            });
        } else if (payload.displayStatus === "EXPIRED") {
            andConditions.push({ endsAt: { lt: now } });
        }
    }

    if (payload.hasRedirect !== undefined && payload.hasRedirect !== "") {
        if (payload.hasRedirect === "true") {
            andConditions.push({ redirectUrl: { not: null } });
            andConditions.push({ redirectUrl: { not: "" } });
        } else if (payload.hasRedirect === "false") {
            andConditions.push({
                OR: [
                    { redirectUrl: null },
                    { redirectUrl: "" }
                ]
            });
        }
    }

    if (andConditions.length > 0) {
        where.AND = andConditions;
    }

    const [items, total] = await Promise.all([
        prisma.adminBanner.findMany({
            where,
            skip,
            take: payload.limit,
            orderBy: [{ sortOrder: "asc" }, { createdAt: "desc" }]
        }),
        prisma.adminBanner.count({ where })
    ]);

    return returnFormatter(true, bannerListSuccessMessage, {
        items: items.map(formatBannerItem),
        pagination: {
            page: payload.page,
            limit: payload.limit,
            total,
            totalPages: Math.ceil(total / payload.limit)
        }
    });
};

export const getBannerDetailsHelper = async (id, merchantId = null) => {
    if (!merchantId) return returnFormatter(false, "Invalid merchant token.");

    const banner = await prisma.adminBanner.findFirst({ where: { id, merchantId } });
    if (!banner) return returnFormatter(false, bannerNotFoundMessage);
    return returnFormatter(true, bannerDetailSuccessMessage, formatBannerItem(banner));
};

export const updateBannerHelper = async (id, body, adminUser = null, merchantId = null) => {
    if (!merchantId) return returnFormatter(false, "Invalid merchant token.");

    const existingBanner = await prisma.adminBanner.findFirst({ where: { id, merchantId } });
    if (!existingBanner) return returnFormatter(false, bannerNotFoundMessage);

    const payload = bannerUpdateFormatter(body);
    const finalPayload = { ...existingBanner, ...payload };
    const validation = validateBannerPayload(finalPayload);
    if (!validation.status) return validation;

    const duplicate = await prisma.adminBanner.findFirst({
        where: {
            merchantId,
            id: { not: id },
            title: {
                equals: validation.data.title,
                mode: "insensitive"
            },
            position: validation.data.position,
            appTarget: validation.data.appTarget
        }
    });
    if (duplicate) return returnFormatter(false, bannerAlreadyExistMessage);

    const banner = await prisma.adminBanner.update({
        where: { id },
        data: validation.data
    });

    await writeAdminAuditLog(prisma, {
        adminUser,
        module: "PROMOTIONS",
        action: "UPDATE_BANNER",
        entityId: banner.id,
        oldValue: existingBanner,
        newValue: banner
    });

    return returnFormatter(true, bannerUpdateMessage, formatBannerItem(banner));
};

export const changeBannerStatusHelper = async (id, body, adminUser = null, merchantId = null) => {
    if (!merchantId) return returnFormatter(false, "Invalid merchant token.");

    const existingBanner = await prisma.adminBanner.findFirst({ where: { id, merchantId } });
    if (!existingBanner) return returnFormatter(false, bannerNotFoundMessage);

    const payload = bannerStatusFormatter(body);
    const banner = await prisma.adminBanner.update({
        where: { id },
        data: payload
    });

    await writeAdminAuditLog(prisma, {
        adminUser,
        module: "PROMOTIONS",
        action: "UPDATE_BANNER_STATUS",
        entityId: banner.id,
        oldValue: existingBanner,
        newValue: banner
    });
    return returnFormatter(true, bannerStatusUpdateMessage, formatBannerItem(banner));
};

export const deleteBannerHelper = async (id, adminUser = null, merchantId = null) => {
    if (!merchantId) return returnFormatter(false, "Invalid merchant token.");

    const existingBanner = await prisma.adminBanner.findFirst({ where: { id, merchantId } });
    if (!existingBanner) return returnFormatter(false, bannerNotFoundMessage);

    await prisma.adminBanner.delete({ where: { id } });
    await writeAdminAuditLog(prisma, {
        adminUser,
        module: "PROMOTIONS",
        action: "DELETE_BANNER",
        entityId: existingBanner.id,
        oldValue: existingBanner,
        newValue: null
    });
    return returnFormatter(true, bannerDeleteMessage, {});
};
