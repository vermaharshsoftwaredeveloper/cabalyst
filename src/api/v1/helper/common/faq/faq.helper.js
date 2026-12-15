import prisma from '../../../config/db.js';
import { returnFormatter } from '../../../formatters/common.formatter.js';

const VALID_FAQ_ROLES = new Set(['PASSENGER', 'DRIVER']);

/**
 * Common helper to get published FAQs for user (passenger) and driver apps.
 * Scoped strictly to the authenticated/resolved merchantId and token userRole.
 */
export const getCommonFaqsHelper = async ({ merchantId, tokenUserRole = null, query = {} }) => {
    try {
        if (!merchantId) {
            return returnFormatter(false, 'Merchant context required to fetch FAQs.', null);
        }

        const pageNum = query.page && Number(query.page) > 0 ? Number(query.page) : 1;
        const limitNum = query.limit && Number(query.limit) > 0 ? Number(query.limit) : 20;
        const skip = (pageNum - 1) * limitNum;

        const normalizedTokenRole = String(tokenUserRole || '').trim().toUpperCase();
        const normalizedQueryRole = String(query.userRole || query.role || '').trim().toUpperCase();

        let effectiveUserRole = null;
        if (VALID_FAQ_ROLES.has(normalizedTokenRole)) {
            // Strictly enforce token role for PASSENGER / DRIVER callers
            effectiveUserRole = normalizedTokenRole;
        } else if (VALID_FAQ_ROLES.has(normalizedQueryRole)) {
            // Allow Merchant/Admin previewing via ?userRole=PASSENGER|DRIVER
            effectiveUserRole = normalizedQueryRole;
        }

        const where = {
            merchantId,
            ...(effectiveUserRole ? { userRole: effectiveUserRole } : {}),
        };

        // Filter by category if provided (case-insensitive, ignoring 'ALL')
        if (query.category && String(query.category).trim() && String(query.category).trim().toUpperCase() !== 'ALL') {
            where.category = {
                equals: String(query.category).trim().toLowerCase(),
                mode: 'insensitive',
            };
        }

        // Search text in question or answer
        if (query.search && String(query.search).trim()) {
            const searchTerm = String(query.search).trim();
            where.OR = [
                { question: { contains: searchTerm, mode: 'insensitive' } },
                { answer: { contains: searchTerm, mode: 'insensitive' } },
            ];
        }

        const [faqs, total, distinctCategories] = await Promise.all([
            prisma.cmsFaq.findMany({
                where,
                skip,
                take: limitNum,
                orderBy: [
                    { displayOrder: 'asc' },
                    { createdAt: 'desc' },
                ],
                select: {
                    id: true,
                    merchantId: true,
                    userRole: true,
                    question: true,
                    answer: true,
                    category: true,
                    displayOrder: true,
                    createdAt: true,
                    updatedAt: true,
                },
            }),
            prisma.cmsFaq.count({ where }),
            prisma.cmsFaq.findMany({
                where: {
                    merchantId,
                    ...(effectiveUserRole ? { userRole: effectiveUserRole } : {}),
                },
                select: { category: true },
                distinct: ['category'],
            }),
        ]);

        const categories = distinctCategories.map((item) => item.category).filter(Boolean);

        return returnFormatter(true, 'FAQs fetched successfully.', {
            userRole: effectiveUserRole || 'ALL',
            faqs,
            categories,
            pagination: {
                total,
                page: pageNum,
                limit: limitNum,
                totalPages: Math.ceil(total / limitNum) || 1,
            },
        });
    } catch (error) {
        console.error('getCommonFaqsHelper error:', error);
        return returnFormatter(false, 'Failed to fetch FAQs.', error);
    }
};
