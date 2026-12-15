import prisma from "../../../config/db.js";
import { returnFormatter } from "../../../formatters/common.formatter.js";
import {
    addMerchantInfoPageSuccessMessage,
    merchantInfoPageFetchedMessage,
    merchantInfoPageUpdatedMessage,
    merchantInfoPageDeletedMessage,
    merchantInfoPageNotFoundMessage,
    merchantInfoPageAlreadyExistsMessage,
    merchantInfoPageTitleRequiredMessage,
    merchantInfoPageSlugRequiredMessage,
    merchantInfoPageContentRequiredMessage,
} from "../../../constants/merchantPortalMessage.constant.js";
import { writeMerchantAuditLog } from "../audit/merchantAudit.helper.js";
import {
    infoPageFormatter,
    updateInfoPageFormatter,
} from "../../../formatters/merchant/infoPages/infoPage.formatter.js";

const parsePagination = (query = {}) => {
    const page = Math.max(Number.parseInt(query.page, 10) || 1, 1);
    const limit = Math.min(Math.max(Number.parseInt(query.limit, 10) || 20, 1), 100);
    return { page, limit, skip: (page - 1) * limit };
};

const normalizeText = (value) => String(value || "").trim();

const ensureMerchantContext = (merchantId = null) => {
    const resolvedMerchantId = normalizeText(merchantId);
    if (!resolvedMerchantId) {
        return returnFormatter(false, "Invalid merchant token.");
    }
    return returnFormatter(true, "", resolvedMerchantId);
};

const validateCreatePayload = (payload) => {
    if (!normalizeText(payload.title)) return returnFormatter(false, merchantInfoPageTitleRequiredMessage);
    if (!normalizeText(payload.slug)) return returnFormatter(false, merchantInfoPageSlugRequiredMessage);
    if (!normalizeText(payload.content)) return returnFormatter(false, merchantInfoPageContentRequiredMessage);
    return returnFormatter(true, "", payload);
};

const validateUpdatePayload = (payload) => {
    if (payload.title !== undefined && !normalizeText(payload.title)) return returnFormatter(false, merchantInfoPageTitleRequiredMessage);
    if (payload.slug !== undefined && !normalizeText(payload.slug)) return returnFormatter(false, merchantInfoPageSlugRequiredMessage);
    if (payload.content !== undefined && !normalizeText(payload.content)) return returnFormatter(false, merchantInfoPageContentRequiredMessage);
    return returnFormatter(true, "", payload);
};

export async function addInfoPage(requestData, merchantId = null, performedBy = null) {
    try {
        const merchantContext = ensureMerchantContext(merchantId);
        if (!merchantContext.status) return merchantContext;

        const formattedData = infoPageFormatter(requestData);
        const validation = validateCreatePayload(formattedData);
        if (!validation.status) return validation;

        const exist = await prisma.merchantInfoPage.findFirst({
            where: {
                merchantId: merchantContext.data,
                slug: normalizeText(formattedData.slug),
            },
        });

        if (exist) {
            return returnFormatter(false, merchantInfoPageAlreadyExistsMessage);
        }

        const newInfoPage = await prisma.merchantInfoPage.create({
            data: {
                merchantId: merchantContext.data,
                title: normalizeText(formattedData.title),
                slug: normalizeText(formattedData.slug),
                content: formattedData.content,
                isPublished: formattedData.isPublished ?? true,
            },
        });

        await writeMerchantAuditLog(prisma, {
            merchantId: merchantContext.data,
            performedBy,
            action: "CREATE_INFO_PAGE",
            entityId: newInfoPage.id,
            oldValue: null,
            newValue: newInfoPage,
        });

        return returnFormatter(true, addMerchantInfoPageSuccessMessage, { item: newInfoPage });
    } catch (error) {
        return returnFormatter(false, error.message);
    }
}

export async function updateInfoPage(requestData, merchantId = null, performedBy = null) {
    try {
        const merchantContext = ensureMerchantContext(merchantId);
        if (!merchantContext.status) return merchantContext;

        const id = requestData?.body?.id || requestData?.body?.infoPageId;
        if (!id) return returnFormatter(false, merchantInfoPageNotFoundMessage);

        const infoPageData = await prisma.merchantInfoPage.findFirst({
            where: { id, merchantId: merchantContext.data },
        });

        if (!infoPageData) {
            return returnFormatter(false, merchantInfoPageNotFoundMessage);
        }

        const formattedData = updateInfoPageFormatter(requestData);
        const validation = validateUpdatePayload(formattedData);
        if (!validation.status) return validation;

        if (formattedData.slug) {
            const slugExist = await prisma.merchantInfoPage.findFirst({
                where: {
                    merchantId: merchantContext.data,
                    slug: normalizeText(formattedData.slug),
                    NOT: { id },
                },
            });

            if (slugExist) {
                return returnFormatter(false, merchantInfoPageAlreadyExistsMessage);
            }
        }

        const updatedInfoPage = await prisma.merchantInfoPage.update({
            where: { id },
            data: {
                ...(formattedData.title !== undefined ? { title: normalizeText(formattedData.title) } : {}),
                ...(formattedData.slug !== undefined ? { slug: normalizeText(formattedData.slug) } : {}),
                ...(formattedData.content !== undefined ? { content: formattedData.content } : {}),
                ...(formattedData.isPublished !== undefined ? { isPublished: formattedData.isPublished } : {}),
            },
        });

        await writeMerchantAuditLog(prisma, {
            merchantId: merchantContext.data,
            performedBy,
            action: "UPDATE_INFO_PAGE",
            entityId: updatedInfoPage.id,
            oldValue: infoPageData,
            newValue: updatedInfoPage,
        });

        return returnFormatter(true, merchantInfoPageUpdatedMessage, { item: updatedInfoPage });
    } catch (error) {
        return returnFormatter(false, error.message);
    }
}

export async function getInfoPageInfo(id, merchantId = null) {
    try {
        const merchantContext = ensureMerchantContext(merchantId);
        if (!merchantContext.status) return merchantContext;

        const infoPageData = await prisma.merchantInfoPage.findFirst({
            where: { id, merchantId: merchantContext.data },
        });

        if (!infoPageData) {
            return returnFormatter(false, merchantInfoPageNotFoundMessage);
        }

        return returnFormatter(true, merchantInfoPageFetchedMessage, { item: infoPageData });
    } catch (error) {
        return returnFormatter(false, error.message);
    }
}

export async function getAllInfoPageInfo(query = {}, merchantId = null) {
    try {
        const merchantContext = ensureMerchantContext(merchantId);
        if (!merchantContext.status) return merchantContext;

        const { page, limit, skip } = parsePagination(query);
        const where = {
            merchantId: merchantContext.data,
        };

        if (query.search) {
            const search = normalizeText(query.search);
            where.OR = [
                { title: { contains: search, mode: "insensitive" } },
                { slug: { contains: search, mode: "insensitive" } },
            ];
        }

        if (query.isPublished !== undefined && query.isPublished !== "") {
            where.isPublished = query.isPublished === true || query.isPublished === "true";
        }

        const [totalRows, rows] = await Promise.all([
            prisma.merchantInfoPage.count({ where }),
            prisma.merchantInfoPage.findMany({
                where,
                orderBy: { createdAt: "desc" },
                skip,
                take: limit,
            }),
        ]);

        return returnFormatter(true, merchantInfoPageFetchedMessage, {
            rows,
            summary: {
                totalRows,
                page,
                limit,
                totalPages: Math.max(Math.ceil(totalRows / limit), 1),
            },
        });
    } catch (error) {
        return returnFormatter(false, error.message);
    }
}

export async function deleteInfoPageInfo(id, merchantId = null, performedBy = null) {
    try {
        const merchantContext = ensureMerchantContext(merchantId);
        if (!merchantContext.status) return merchantContext;

        const infoPageData = await prisma.merchantInfoPage.findFirst({
            where: { id, merchantId: merchantContext.data },
        });

        if (!infoPageData) {
            return returnFormatter(false, merchantInfoPageNotFoundMessage);
        }

        await prisma.merchantInfoPage.delete({
            where: { id },
        });

        await writeMerchantAuditLog(prisma, {
            merchantId: merchantContext.data,
            performedBy,
            action: "DELETE_INFO_PAGE",
            entityId: infoPageData.id,
            oldValue: infoPageData,
            newValue: null,
        });

        return returnFormatter(true, merchantInfoPageDeletedMessage, {});
    } catch (error) {
        return returnFormatter(false, error.message);
    }
}
