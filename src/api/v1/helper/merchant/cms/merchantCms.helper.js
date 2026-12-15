import prisma from '../../../config/db.js';
import { returnFormatter } from '../../../formatters/common.formatter.js';

// ================= SEEDING DEFAULTS ON-DEMAND =================
const seedDefaultContentHelper = async (merchantId) => {
    try {
        const count = await prisma.cmsContent.count({
            where: { merchantId }
        });
        if (count === 0) {
            const defaults = [
                {
                    id: `CMS-${merchantId.slice(0, 4).toUpperCase()}-0001`,
                    merchantId,
                    title: 'About Us',
                    contentType: 'page',
                    urlSlug: '/about-us',
                    content: '<h1>About Us</h1><p>Welcome to our platform. We are dedicated to providing the best service possible.</p>',
                    author: 'Admin',
                    status: 'published',
                    views: 12453,
                    isSystemDefault: true,
                },
                {
                    id: `CMS-${merchantId.slice(0, 4).toUpperCase()}-0002`,
                    merchantId,
                    title: 'Terms and Conditions',
                    contentType: 'terms',
                    urlSlug: '/terms-and-conditions',
                    content: '<h1>Terms and Conditions</h1><p>Please read these terms and conditions carefully before using our service.</p>',
                    author: 'Legal Team',
                    status: 'published',
                    views: 8934,
                    isSystemDefault: true,
                },
                {
                    id: `CMS-${merchantId.slice(0, 4).toUpperCase()}-0003`,
                    merchantId,
                    title: 'Privacy Policy',
                    contentType: 'policy',
                    urlSlug: '/privacy-policy',
                    content: '<h1>Privacy Policy</h1><p>We value your privacy and are committed to protecting your personal data.</p>',
                    author: 'Legal Team',
                    status: 'published',
                    views: 7821,
                    isSystemDefault: true,
                },
                {
                    id: `CMS-${merchantId.slice(0, 4).toUpperCase()}-0004`,
                    merchantId,
                    title: 'Refund Policy',
                    contentType: 'policy',
                    urlSlug: '/refund-policy',
                    content: '<h1>Refund Policy</h1><p>Our refund policy details the conditions under which refunds may be provided.</p>',
                    author: 'Legal Team',
                    status: 'published',
                    views: 0,
                    isSystemDefault: true,
                },
            ];

            for (const item of defaults) {
                await prisma.cmsContent.create({
                    data: item,
                });
            }
        }
    } catch (error) {
        console.error('Failed to seed default CMS content:', error);
    }
};

const getOrCreateMediaRecord = async (merchantId) => {
    const recordId = `MED-DEFAULT-${merchantId.toUpperCase()}`;
    let media = await prisma.cmsMedia.findUnique({
        where: { id: recordId }
    });

    if (!media) {
        media = await prisma.cmsMedia.create({
            data: {
                id: recordId,
                merchantId,
                customerSplashImage: 'https://storage.googleapis.com/gcc-bucket/media/splash1.png',
                driverSplashImage: 'https://storage.googleapis.com/gcc-bucket/media/splash2.png',
            },
        });
    }

    return media;
};

// ================= CMS CONTENT ACTIONS =================
export const getStatsHelper = async (merchantId) => {
    try {
        await seedDefaultContentHelper(merchantId);
        const [totalContent, published, drafts, aggregateViews] = await Promise.all([
            prisma.cmsContent.count({ where: { merchantId } }),
            prisma.cmsContent.count({ where: { merchantId, status: 'published' } }),
            prisma.cmsContent.count({ where: { merchantId, status: 'draft' } }),
            prisma.cmsContent.aggregate({
                where: { merchantId },
                _sum: { views: true }
            }),
        ]);

        return returnFormatter(true, 'Stats fetched successfully', {
            totalContent,
            published,
            drafts,
            totalViews: aggregateViews._sum.views || 0,
        });
    } catch (error) {
        console.error('getStatsHelper error:', error);
        return returnFormatter(false, error.message, null);
    }
};

export const findAllContentHelper = async (merchantId, query) => {
    try {
        await seedDefaultContentHelper(merchantId);
        const pageNum = query.page && Number(query.page) > 0 ? Number(query.page) : 1;
        const limitNum = query.limit && Number(query.limit) > 0 ? Number(query.limit) : 10;
        const skip = (pageNum - 1) * limitNum;

        const where = { merchantId };

        if (query.contentType) {
            where.contentType = query.contentType.toLowerCase();
        }

        if (query.status) {
            where.status = query.status.toLowerCase();
        }

        if (query.search) {
            where.OR = [
                { title: { contains: query.search, mode: 'insensitive' } },
                { urlSlug: { contains: query.search, mode: 'insensitive' } },
                { author: { contains: query.search, mode: 'insensitive' } },
            ];
        }

        const [data, total] = await Promise.all([
            prisma.cmsContent.findMany({
                where,
                skip,
                take: limitNum,
                orderBy: { updatedAt: 'desc' },
            }),
            prisma.cmsContent.count({ where }),
        ]);

        return returnFormatter(true, 'Content fetched successfully', {
            rows: data,
            summary: {
                totalRows: total,
                page: pageNum,
                limit: limitNum,
                totalPages: Math.ceil(total / limitNum),
            }
        });
    } catch (error) {
        console.error('findAllContentHelper error:', error);
        return returnFormatter(false, error.message, null);
    }
};

export const findOneContentHelper = async (merchantId, id) => {
    try {
        await seedDefaultContentHelper(merchantId);
        const content = await prisma.cmsContent.findFirst({
            where: {
                merchantId,
                id
            },
        });

        if (!content) {
            return returnFormatter(false, 'Content not found', null);
        }

        return returnFormatter(true, 'Content fetched successfully', content);
    } catch (error) {
        console.error('findOneContentHelper error:', error);
        return returnFormatter(false, error.message, null);
    }
};

export const updateContentHelper = async (merchantId, id, dto) => {
    try {
        const content = await prisma.cmsContent.findFirst({
            where: { merchantId, id }
        });

        if (!content) {
            return returnFormatter(false, 'Content not found', null);
        }

        if (dto.urlSlug && dto.urlSlug !== content.urlSlug) {
            const duplicateSlug = await prisma.cmsContent.findFirst({
                where: {
                    merchantId,
                    urlSlug: dto.urlSlug,
                    NOT: { id: content.id }
                },
            });
            if (duplicateSlug) {
                return returnFormatter(false, `URL slug '${dto.urlSlug}' already in use`, null);
            }
        }

        const updated = await prisma.cmsContent.update({
            where: { id: content.id },
            data: {
                ...(dto.title !== undefined && { title: dto.title }),
                ...(dto.urlSlug !== undefined && { urlSlug: dto.urlSlug }),
                ...(dto.contentType !== undefined && { contentType: dto.contentType.toLowerCase() }),
                ...(dto.content !== undefined && { content: dto.content }),
                ...(dto.author !== undefined && { author: dto.author }),
                ...(dto.status !== undefined && { status: dto.status.toLowerCase() }),
            },
        });

        return returnFormatter(true, 'Content updated successfully', updated);
    } catch (error) {
        console.error('updateContentHelper error:', error);
        return returnFormatter(false, error.message, null);
    }
};

// ================= CMS FAQ ACTIONS =================
const VALID_FAQ_ROLES = new Set(['PASSENGER', 'DRIVER']);

const resolveFaqUserRole = (rawRole, { allowEmpty = false } = {}) => {
    if (rawRole === undefined || rawRole === null || String(rawRole).trim() === '') {
        return allowEmpty ? null : 'PASSENGER';
    }
    const normalized = String(rawRole).trim().toUpperCase();
    if (!VALID_FAQ_ROLES.has(normalized)) {
        return false;
    }
    return normalized;
};

export const createFaqHelper = async (merchantId, dto) => {
    try {
        const userRole = resolveFaqUserRole(dto.userRole ?? dto.role);
        if (userRole === false) {
            return returnFormatter(false, 'Invalid userRole. Allowed values: PASSENGER, DRIVER', null);
        }

        const id = `FAQ-${merchantId.slice(0, 4).toUpperCase()}-${Date.now()}`;
        const faq = await prisma.cmsFaq.create({
            data: {
                id,
                merchantId,
                userRole,
                question: dto.question,
                answer: dto.answer,
                category: dto.category ? dto.category.toLowerCase() : 'general',
                displayOrder: dto.displayOrder ?? 1,
            },
        });

        return returnFormatter(true, 'FAQ created successfully', faq);
    } catch (error) {
        console.error('createFaqHelper error:', error);
        return returnFormatter(false, error.message, null);
    }
};

export const findAllFaqsHelper = async (merchantId, query) => {
    try {
        const pageNum = query.page && Number(query.page) > 0 ? Number(query.page) : 1;
        const limitNum = query.limit && Number(query.limit) > 0 ? Number(query.limit) : 20;
        const skip = (pageNum - 1) * limitNum;

        const where = { merchantId };

        const rawRoleFilter = query.userRole ?? query.role;
        if (rawRoleFilter && String(rawRoleFilter).trim().toUpperCase() !== 'ALL') {
            const roleFilter = resolveFaqUserRole(rawRoleFilter, { allowEmpty: true });
            if (roleFilter === false) {
                return returnFormatter(false, 'Invalid userRole filter. Allowed values: ALL, PASSENGER, DRIVER', null);
            }
            if (roleFilter) {
                where.userRole = roleFilter;
            }
        }

        if (query.category) {
            where.category = query.category.toLowerCase();
        }

        if (query.search) {
            where.OR = [
                { question: { contains: query.search, mode: 'insensitive' } },
                { answer: { contains: query.search, mode: 'insensitive' } },
            ];
        }

        const [data, total] = await Promise.all([
            prisma.cmsFaq.findMany({
                where,
                skip,
                take: limitNum,
                orderBy: [{ displayOrder: 'asc' }, { createdAt: 'desc' }],
            }),
            prisma.cmsFaq.count({ where }),
        ]);

        return returnFormatter(true, 'FAQs fetched successfully', {
            rows: data,
            summary: {
                totalRows: total,
                page: pageNum,
                limit: limitNum,
                totalPages: Math.ceil(total / limitNum),
            }
        });
    } catch (error) {
        console.error('findAllFaqsHelper error:', error);
        return returnFormatter(false, error.message, null);
    }
};

export const findOneFaqHelper = async (merchantId, id) => {
    try {
        const faq = await prisma.cmsFaq.findFirst({
            where: { merchantId, id },
        });

        if (!faq) {
            return returnFormatter(false, 'FAQ not found', null);
        }

        return returnFormatter(true, 'FAQ fetched successfully', faq);
    } catch (error) {
        console.error('findOneFaqHelper error:', error);
        return returnFormatter(false, error.message, null);
    }
};

export const updateFaqHelper = async (merchantId, id, dto) => {
    try {
        const faq = await prisma.cmsFaq.findFirst({
            where: { merchantId, id }
        });

        if (!faq) {
            return returnFormatter(false, 'FAQ not found', null);
        }

        const rawRoleUpdate = dto.userRole !== undefined ? dto.userRole : dto.role;
        const resolvedRole = rawRoleUpdate !== undefined
            ? resolveFaqUserRole(rawRoleUpdate, { allowEmpty: true })
            : undefined;
        if (resolvedRole === false) {
            return returnFormatter(false, 'Invalid userRole. Allowed values: PASSENGER, DRIVER', null);
        }

        const updated = await prisma.cmsFaq.update({
            where: { id: faq.id },
            data: {
                ...(dto.question !== undefined && { question: dto.question }),
                ...(dto.answer !== undefined && { answer: dto.answer }),
                ...(dto.category !== undefined && { category: dto.category.toLowerCase() }),
                ...(dto.displayOrder !== undefined && { displayOrder: dto.displayOrder }),
                ...(resolvedRole ? { userRole: resolvedRole } : {}),
            },
        });

        return returnFormatter(true, 'FAQ updated successfully', updated);
    } catch (error) {
        console.error('updateFaqHelper error:', error);
        return returnFormatter(false, error.message, null);
    }
};

export const removeFaqHelper = async (merchantId, id) => {
    try {
        const faq = await prisma.cmsFaq.findFirst({
            where: { merchantId, id }
        });

        if (!faq) {
            return returnFormatter(false, 'FAQ not found', null);
        }

        await prisma.cmsFaq.delete({
            where: { id: faq.id },
        });

        return returnFormatter(true, 'FAQ deleted successfully', null);
    } catch (error) {
        console.error('removeFaqHelper error:', error);
        return returnFormatter(false, error.message, null);
    }
};

// ================= CMS MEDIA ACTIONS =================
export const getMediaHelper = async (merchantId) => {
    try {
        const record = await getOrCreateMediaRecord(merchantId);
        return returnFormatter(true, 'Media fetched successfully', {
            customer_splash_image: record.customerSplashImage,
            driver_splash_image: record.driverSplashImage,
        });
    } catch (error) {
        console.error('getMediaHelper error:', error);
        return returnFormatter(false, error.message, null);
    }
};

export const updateMediaHelper = async (merchantId, dto) => {
    try {
        const record = await getOrCreateMediaRecord(merchantId);
        const updated = await prisma.cmsMedia.update({
            where: { id: record.id },
            data: {
                ...(dto.customer_splash_image !== undefined && {
                    customerSplashImage: dto.customer_splash_image,
                }),
                ...(dto.driver_splash_image !== undefined && {
                    driverSplashImage: dto.driver_splash_image,
                }),
            },
        });

        return returnFormatter(true, 'Media updated successfully', {
            customer_splash_image: updated.customerSplashImage,
            driver_splash_image: updated.driverSplashImage,
        });
    } catch (error) {
        console.error('updateMediaHelper error:', error);
        return returnFormatter(false, error.message, null);
    }
};
