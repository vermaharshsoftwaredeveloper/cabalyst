import prisma from '../../../config/db.js';
import { returnFormatter } from '../../../formatters/common.formatter.js';

// Reuse same seeding functions locally in tenant context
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

// ================= TENANT PUBLIC ACTIONS =================
export const getPublishedContentHelper = async (merchantId, query) => {
    try {
        await seedDefaultContentHelper(merchantId);
        const pageNum = query.page && Number(query.page) > 0 ? Number(query.page) : 1;
        const limitNum = query.limit && Number(query.limit) > 0 ? Number(query.limit) : 10;
        const skip = (pageNum - 1) * limitNum;

        const where = { merchantId, status: 'published' };

        if (query.contentType) {
            where.contentType = query.contentType.toLowerCase();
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

        return returnFormatter(true, 'Content pages fetched successfully', {
            rows: data,
            summary: {
                totalRows: total,
                page: pageNum,
                limit: limitNum,
                totalPages: Math.ceil(total / limitNum),
            }
        });
    } catch (error) {
        console.error('getPublishedContentHelper error:', error);
        return returnFormatter(false, error.message, null);
    }
};

export const getPublishedContentPageBySlugOrIdHelper = async (merchantId, idOrSlug, shouldIncrementView = false) => {
    try {
        await seedDefaultContentHelper(merchantId);

        // Find by either id or urlSlug
        const content = await prisma.cmsContent.findFirst({
            where: {
                merchantId,
                status: 'published',
                OR: [
                    { id: idOrSlug },
                    { id: idOrSlug.toUpperCase() },
                    { urlSlug: idOrSlug },
                    { urlSlug: idOrSlug.startsWith('/') ? idOrSlug : `/${idOrSlug}` },
                ],
            },
        });

        if (!content) {
            return returnFormatter(false, 'Content page not found', null);
        }

        if (shouldIncrementView) {
            await prisma.cmsContent.update({
                where: { id: content.id },
                data: { views: { increment: 1 } },
            });
            content.views += 1;
        }

        return returnFormatter(true, 'Content page fetched successfully', content);
    } catch (error) {
        console.error('getPublishedContentPageBySlugOrIdHelper error:', error);
        return returnFormatter(false, error.message, null);
    }
};

export const getPublishedFaqsHelper = async (merchantId, query = {}) => {
    try {
        const where = { merchantId };

        const rawRole = String(query.userRole || query.role || 'PASSENGER').trim().toUpperCase();
        if (rawRole === 'PASSENGER' || rawRole === 'DRIVER') {
            where.userRole = rawRole;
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

        const data = await prisma.cmsFaq.findMany({
            where,
            orderBy: [{ displayOrder: 'asc' }, { createdAt: 'desc' }],
        });

        return returnFormatter(true, 'FAQs fetched successfully', data);
    } catch (error) {
        console.error('getPublishedFaqsHelper error:', error);
        return returnFormatter(false, error.message, null);
    }
};

export const getMediaConfigHelper = async (merchantId) => {
    try {
        const record = await getOrCreateMediaRecord(merchantId);
        return returnFormatter(true, 'Media configuration fetched successfully', {
            customer_splash_image: record.customerSplashImage,
            driver_splash_image: record.driverSplashImage,
        });
    } catch (error) {
        console.error('getMediaConfigHelper error:', error);
        return returnFormatter(false, error.message, null);
    }
};

