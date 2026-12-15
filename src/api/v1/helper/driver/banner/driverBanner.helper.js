import prisma from "../../../config/db.js";
import { returnFormatter } from "../../../formatters/common.formatter.js";
import {
    driverBannersFetchedSuccessMessage,
    driverBannerDetailsFetchedSuccessMessage,
    driverBannerNotFoundMessage,
    driverBannerIdRequiredMessage,
    failedToFetchDriverBannersMessage,
    failedToFetchDriverBannerDetailsMessage,
} from "../../../constants/driverMessage.constant.js";

/**
 * Format single driver banner item for API response
 */
export const formatDriverBannerItem = (banner) => ({
    id: banner.id,
    title: banner.title,
    imageUrl: banner.imageUrl,
    appTarget: banner.appTarget,
    position: banner.position,
    redirectUrl: banner.redirectUrl,
    sortOrder: banner.sortOrder ?? 0,
    startsAt: banner.startsAt,
    endsAt: banner.endsAt,
    createdAt: banner.createdAt,
    updatedAt: banner.updatedAt,
});

/**
 * Fetch active in-app banners for driver
 *
 * @param {Object} query - Query parameters (position, search, page, limit)
 * @param {Object} user - Authenticated driver user object
 * @param {string|null} merchantId - Merchant ID resolved from context
 * @returns {Promise<Object>} returnFormatter envelope
 */
export const getDriverBannersHelper = async (query = {}, user = {}, merchantId = null) => {
    try {
        const effectiveMerchantId = merchantId || user?.merchantId || null;
        if (!effectiveMerchantId) {
            return returnFormatter(false, "Merchant ID is required", null);
        }

        const page = Math.max(1, Number(query?.page) || 1);
        const limit = Math.max(1, Math.min(100, Number(query?.limit) || 10));
        const skip = (page - 1) * limit;

        const now = new Date();
        const where = {
            merchantId: effectiveMerchantId,
            appTarget: "DRIVER",
            isActive: true,
            AND: [
                {
                    OR: [
                        { startsAt: null },
                        { startsAt: { lte: now } },
                    ],
                },
                {
                    OR: [
                        { endsAt: null },
                        { endsAt: { gte: now } },
                    ],
                },
            ],
        };

        if (query?.position && String(query.position).trim()) {
            where.position = {
                equals: String(query.position).trim(),
                mode: "insensitive",
            };
        }

        if (query?.search && String(query.search).trim()) {
            where.title = {
                contains: String(query.search).trim(),
                mode: "insensitive",
            };
        }

        const [banners, total] = await Promise.all([
            prisma.adminBanner.findMany({
                where,
                skip,
                take: limit,
                orderBy: [
                    { sortOrder: "asc" },
                    { createdAt: "desc" },
                ],
            }),
            prisma.adminBanner.count({ where }),
        ]);

        return returnFormatter(true, driverBannersFetchedSuccessMessage, {
            banners: banners.map(formatDriverBannerItem),
            pagination: {
                page,
                limit,
                total,
                totalPages: Math.ceil(total / limit),
            },
        });
    } catch (error) {
        console.error("getDriverBannersHelper error:", error);
        return returnFormatter(false, error.message || failedToFetchDriverBannersMessage, null);
    }
};

/**
 * Fetch specific driver banner details by ID
 *
 * @param {string} id - Banner UUID
 * @param {Object} user - Authenticated driver user object
 * @param {string|null} merchantId - Merchant ID resolved from context
 * @returns {Promise<Object>} returnFormatter envelope
 */
export const getDriverBannerDetailsHelper = async (id, user = {}, merchantId = null) => {
    try {
        if (!id || typeof id !== "string" || !id.trim()) {
            return returnFormatter(false, driverBannerIdRequiredMessage, null);
        }

        const effectiveMerchantId = merchantId || user?.merchantId || null;
        if (!effectiveMerchantId) {
            return returnFormatter(false, "Merchant ID is required", null);
        }

        const banner = await prisma.adminBanner.findFirst({
            where: {
                id: id.trim(),
                merchantId: effectiveMerchantId,
                appTarget: "DRIVER",
            },
        });

        if (!banner) {
            return returnFormatter(false, driverBannerNotFoundMessage, null);
        }

        return returnFormatter(true, driverBannerDetailsFetchedSuccessMessage, formatDriverBannerItem(banner));
    } catch (error) {
        console.error("getDriverBannerDetailsHelper error:", error);
        return returnFormatter(false, error.message || failedToFetchDriverBannerDetailsMessage, null);
    }
};
