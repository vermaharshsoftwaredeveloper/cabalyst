import { z } from 'zod';
import prisma from '../../../config/db.js';
import { returnFormatter } from '../../../formatters/common.formatter.js';
import { enquiryFormatter } from '../../../formatters/user/enquiry/enquiry.formatter.js';

const parseMerchantContext = (merchantId = null) => String(merchantId || '').trim();

const createEnquirySchema = z.object({
    name: z.string({ required_error: 'Name is required' }).min(1, 'Name is required'),
    number: z.string({ required_error: 'Phone number is required' }).min(1, 'Phone number is required'),
    message: z.string({ required_error: 'Message is required' }).min(1, 'Message is required'),
    email: z.string().email('Invalid email address').optional().or(z.literal('')),
});

export const createEnquiryHelper = async (user = null, body = {}, merchantId = null) => {
    try {
        const resolvedMerchantId = parseMerchantContext(merchantId || user?.merchantId);

        if (!resolvedMerchantId) {
            return returnFormatter(false, 'Merchant context required', null);
        }

        const parseResult = createEnquirySchema.safeParse(body);
        if (!parseResult.success) {
            const errors = {};
            parseResult.error.errors.forEach((err) => {
                const path = err.path.join('.');
                if (path) {
                    errors[path] = err.message;
                }
            });
            return returnFormatter(false, 'Validation failed', errors);
        }

        const { name, number, message, email } = parseResult.data;

        const enquiry = await prisma.merchantEnquiry.create({
            data: {
                merchantId: resolvedMerchantId,
                userId: user?.uid || null,
                name: name.trim(),
                number: number.trim(),
                message: message.trim(),
                email: email && email.trim() ? email.trim() : null,
            },
        });

        return returnFormatter(true, 'Enquiry submitted successfully.', enquiryFormatter(enquiry));
    } catch (error) {
        console.error('createEnquiryHelper error :', error);
        return returnFormatter(false, 'Failed to submit enquiry.', error.message);
    }
};

export const getEnquiriesHelper = async (user = null, merchantId = null, query = {}) => {
    try {
        const resolvedMerchantId = parseMerchantContext(merchantId || user?.merchantId);

        if (!resolvedMerchantId) {
            return returnFormatter(false, 'Merchant context required', null);
        }

        const page = Math.max(1, parseInt(query.page || '1', 10));
        const limit = Math.max(1, Math.min(100, parseInt(query.limit || '20', 10)));
        const skip = (page - 1) * limit;

        const whereCondition = {
            merchantId: resolvedMerchantId,
        };

        if (user?.uid && !user?.isSuperAdmin) {
            // Filter by user if logged in user requesting their enquiries
            whereCondition.userId = user.uid;
        }

        const [totalRows, rows] = await prisma.$transaction([
            prisma.merchantEnquiry.count({ where: whereCondition }),
            prisma.merchantEnquiry.findMany({
                where: whereCondition,
                orderBy: { createdAt: 'desc' },
                skip,
                take: limit,
            }),
        ]);

        const formattedRows = rows.map(enquiryFormatter);

        return returnFormatter(true, 'Enquiries fetched successfully.', {
            rows: formattedRows,
            summary: {
                totalRows,
                page,
                limit,
                totalPages: Math.ceil(totalRows / limit) || 1,
            },
        });
    } catch (error) {
        console.error('getEnquiriesHelper error :', error);
        return returnFormatter(false, 'Failed to fetch enquiries.', error.message);
    }
};
