import prisma from '../../../config/db.js';
import { returnFormatter } from '../../../formatters/common.formatter.js';
import { toRound2 } from '../../../utils/currency.js';
import pdfmake from 'pdfmake';

pdfmake.setFonts({
    Helvetica: {
        normal: 'Helvetica',
        bold: 'Helvetica-Bold',
        italics: 'Helvetica-Oblique',
        bolditalics: 'Helvetica-BoldOblique',
    }
});
pdfmake.setUrlAccessPolicy(() => true);
pdfmake.setLocalAccessPolicy(() => true);

export async function createDriverSubscriptionPlan(merchantId, data) {
    try {
        const {
            vehicleCategoryId,
            countryId,
            stateId,
            cityId,
            dailyPrice,
            weeklyPrice,
            monthlyPrice,
            description
        } = data;

        // 1. Check if the merchant's current plan has SUBSCRIPTION revenue model
        const merchant = await prisma.merchant.findUnique({
            where: { merchantId },
            include: { currentPlan: true }
        });

        if (!merchant) {
            return returnFormatter(false, 'Merchant not found.');
        }

        if (merchant.revenueModel !== 'SUBSCRIPTION') {
            return returnFormatter(false, 'Your revenue model does not support driver subscriptions.');
        }

        // 2. Validate Vehicle Category — must exist in VehicleCategoryMaster
        // Either global (merchantId = null) or belongs to this merchant, and must be active
        const category = await prisma.vehicleCategoryMaster.findFirst({
            where: {
                id: vehicleCategoryId,
                isActive: true,
                status: 'ACTIVE',
                OR: [
                    { merchantId: null },
                    { merchantId }
                ]
            }
        });

        if (!category) {
            return returnFormatter(false, 'Selected vehicle category is not available or approved.');
        }


        // 3. Validate Location (City must belong to State)
        const city = await prisma.city.findFirst({
            where: {
                id: cityId,
                stateId: stateId,
                isActive: true
            },
            include: { state: true }
        });

        if (!city || city.state.countryId !== countryId) {
            return returnFormatter(false, 'Invalid location hierarchy (City/State/Country mismatch).');
        }

        // 4. Create the subscription plan
        const newPlan = await prisma.driverSubscriptionPlan.create({
            data: {
                merchantId,
                vehicleCategoryId,
                countryId,
                stateId,
                cityId,
                dailyPrice: dailyPrice !== undefined && dailyPrice !== null ? toRound2(dailyPrice) : null,
                weeklyPrice: weeklyPrice !== undefined && weeklyPrice !== null ? toRound2(weeklyPrice) : null,
                monthlyPrice: monthlyPrice !== undefined && monthlyPrice !== null ? toRound2(monthlyPrice) : null,
                description,
                isActive: true
            }
        });

        return returnFormatter(true, 'Driver subscription plan created successfully.', newPlan);
    } catch (error) {
        console.error('createDriverSubscriptionPlan error:', error);
        return returnFormatter(false, error.message);
    }
}

export async function getDriverSubscriptionPlans(merchantId, query = {}) {
    try {
        const { isActive, cityId, vehicleCategoryId, search } = query;
        const page = Math.max(1, parseInt(query.page || 1, 10));
        const limit = Math.max(1, Math.min(100, parseInt(query.limit || 10, 10)));
        const skip = (page - 1) * limit;

        const whereClause = {
            merchantId,
            isDeleted: false,
            ...(isActive !== undefined ? { isActive: isActive === 'true' } : {}),
            ...(cityId ? { cityId } : {}),
            ...(vehicleCategoryId ? { vehicleCategoryId } : {})
        };

        // Search across description, vehicle category name, city name
        if (search && String(search).trim()) {
            const term = String(search).trim();
            whereClause.OR = [
                { description: { contains: term, mode: 'insensitive' } },
                { vehicleCategory: { name: { contains: term, mode: 'insensitive' } } },
                { city: { name: { contains: term, mode: 'insensitive' } } }
            ];
        }

        const [totalRows, plans] = await Promise.all([
            prisma.driverSubscriptionPlan.count({ where: whereClause }),
            prisma.driverSubscriptionPlan.findMany({
                where: whereClause,
                include: {
                    vehicleCategory: { select: { id: true, name: true } },
                    city: { select: { id: true, name: true } }
                },
                orderBy: { createdAt: 'desc' },
                skip,
                take: limit
            })
        ]);

        return returnFormatter(true, 'Driver subscription plans fetched successfully.', {
            items: plans,
            summary: { totalRows },
            pagination: {
                total: totalRows,
                page,
                limit,
                totalPages: Math.ceil(totalRows / limit) || 1
            }
        });
    } catch (error) {
        console.error('getDriverSubscriptionPlans error:', error);
        return returnFormatter(false, error.message);
    }
}


export async function getDriverSubscriptionPlanDetails(merchantId, planId) {
    try {
        const plan = await prisma.driverSubscriptionPlan.findFirst({
            where: {
                id: planId,
                merchantId,
                isDeleted: false
            },
            include: {
                vehicleCategory: true,
                state: true,
                city: true
            }
        });

        if (!plan) {
            return returnFormatter(false, 'Driver subscription plan not found.');
        }

        return returnFormatter(true, 'Driver subscription plan details fetched successfully.', plan);
    } catch (error) {
        console.error('getDriverSubscriptionPlanDetails error:', error);
        return returnFormatter(false, error.message);
    }
}

export async function updateDriverSubscriptionPlan(merchantId, planId, data) {
    try {
        const plan = await prisma.driverSubscriptionPlan.findFirst({
            where: {
                id: planId,
                merchantId,
                isDeleted: false
            }
        });

        if (!plan) {
            return returnFormatter(false, 'Driver subscription plan not found.');
        }

        const {
            dailyPrice,
            weeklyPrice,
            monthlyPrice,
            description,
            isActive
        } = data;

        const updatedPlan = await prisma.driverSubscriptionPlan.update({
            where: { id: planId },
            data: {
                dailyPrice: dailyPrice !== undefined ? (dailyPrice !== null ? toRound2(dailyPrice) : null) : undefined,
                weeklyPrice: weeklyPrice !== undefined ? (weeklyPrice !== null ? toRound2(weeklyPrice) : null) : undefined,
                monthlyPrice: monthlyPrice !== undefined ? (monthlyPrice !== null ? toRound2(monthlyPrice) : null) : undefined,
                description: description !== undefined ? description : undefined,
                isActive: isActive !== undefined ? Boolean(isActive) : undefined
            }
        });

        return returnFormatter(true, 'Driver subscription plan updated successfully.', updatedPlan);
    } catch (error) {
        console.error('updateDriverSubscriptionPlan error:', error);
        return returnFormatter(false, error.message);
    }
}

export async function deleteDriverSubscriptionPlan(merchantId, planId) {
    try {
        const plan = await prisma.driverSubscriptionPlan.findFirst({
            where: {
                id: planId,
                merchantId,
                isDeleted: false
            }
        });

        if (!plan) {
            return returnFormatter(false, 'Driver subscription plan not found.');
        }

        // Soft delete the plan
        await prisma.driverSubscriptionPlan.update({
            where: { id: planId },
            data: { isDeleted: true }
        });

        return returnFormatter(true, 'Driver subscription plan deleted successfully.');
    } catch (error) {
        console.error('deleteDriverSubscriptionPlan error:', error);
        return returnFormatter(false, error.message);
    }
}

export async function getDriverSubscriptionPurchases(merchantId, query = {}) {
    try {
        const page = Math.max(1, parseInt(query.page || 1, 10));
        const limit = Math.max(1, Math.min(100, parseInt(query.limit || 10, 10)));
        const skip = (page - 1) * limit;

        const where = { merchantId };

        // 1. Date Range Handling (Default to current month if no date filter specified)
        const now = new Date();
        let startDateObj = null;
        let endDateObj = null;

        if (query.fromDate) {
            startDateObj = new Date(query.fromDate);
            startDateObj.setHours(0, 0, 0, 0);
        }

        if (query.toDate) {
            endDateObj = new Date(query.toDate);
            endDateObj.setHours(23, 59, 59, 999);
        }

        if (!startDateObj && !endDateObj) {
            startDateObj = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
            endDateObj = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);
        }

        where.createdAt = {};
        if (startDateObj) {
            where.createdAt.gte = startDateObj;
        }
        if (endDateObj) {
            where.createdAt.lte = endDateObj;
        }

        // 2. Duration Unit Filter (DAY / WEEK / MONTH or DAILY / WEEKLY / MONTHLY)
        if (query.durationUnit) {
            const rawUnit = String(query.durationUnit).trim().toUpperCase();
            let mappedUnit = rawUnit;
            if (rawUnit === 'DAY') mappedUnit = 'DAILY';
            if (rawUnit === 'WEEK') mappedUnit = 'WEEKLY';
            if (rawUnit === 'MONTH') mappedUnit = 'MONTHLY';

            if (['DAILY', 'WEEKLY', 'MONTHLY'].includes(mappedUnit)) {
                where.type = mappedUnit;
            }
        }

        // 3. Status Filter
        if (query.status && query.status.toUpperCase() !== 'ALL') {
            where.status = query.status.toUpperCase();
        }

        // 4. Vehicle Category Filter
        if (query.vehicleCategoryId) {
            where.plan = {
                vehicleCategoryId: query.vehicleCategoryId,
            };
        }

        // 5. Search Filter (Driver Name, Phone, Category)
        if (query.search && String(query.search).trim()) {
            const searchTerm = String(query.search).trim();
            where.OR = [
                { driver: { firstName: { contains: searchTerm, mode: 'insensitive' } } },
                { driver: { lastName: { contains: searchTerm, mode: 'insensitive' } } },
                { driver: { user: { phoneNo: { contains: searchTerm, mode: 'insensitive' } } } },
                { plan: { vehicleCategory: { name: { contains: searchTerm, mode: 'insensitive' } } } },
            ];
        }

        // Fetch total count and summary aggregations
        const [totalCount, allMatchingPurchases] = await Promise.all([
            prisma.driverSubscriptionPurchase.count({ where }),
            prisma.driverSubscriptionPurchase.findMany({
                where,
                select: {
                    pricePaid: true,
                    gstPaid: true,
                    status: true,
                    endDate: true,
                },
            }),
        ]);

        let totalBaseAmount = 0;
        let totalGstCollected = 0;
        let activeCount = 0;
        let expiredCount = 0;

        for (const p of allMatchingPurchases) {
            const base = Number(p.pricePaid || 0);
            const gst = Number(p.gstPaid || 0);
            totalBaseAmount += base;
            totalGstCollected += gst;

            if (p.status === 'ACTIVE' && new Date(p.endDate) >= now) {
                activeCount += 1;
            } else {
                expiredCount += 1;
            }
        }

        const purchases = await prisma.driverSubscriptionPurchase.findMany({
            where,
            include: {
                driver: {
                    select: {
                        driverId: true,
                        firstName: true,
                        lastName: true,
                        profilePic: true,
                        user: {
                            select: {
                                phoneNo: true,
                            },
                        },
                    },
                },
                plan: {
                    include: {
                        vehicleCategory: { select: { id: true, name: true } },
                    },
                },
            },
            orderBy: { createdAt: 'desc' },
            skip,
            take: limit,
        });

        const formattedPurchases = purchases.map((p) => ({
            purchaseId: p.id,
            driver: {
                driverId: p.driver?.driverId || p.driverId,
                fullName: `${p.driver?.firstName || ''} ${p.driver?.lastName || ''}`.trim() || 'N/A',
                phoneNo: p.driver?.user?.phoneNo || 'N/A',
                profilePic: p.driver?.profilePic || null,
            },
            plan: {
                planId: p.subscriptionPlanId,
                vehicleCategoryId: p.plan?.vehicleCategoryId || null,
                vehicleCategoryName: p.plan?.vehicleCategory?.name || 'N/A',
                durationUnit: p.type,
            },
            pricing: {
                basePrice: toRound2(p.pricePaid),
                gstPaid: toRound2(p.gstPaid),
                totalPricePaid: toRound2(Number(p.pricePaid || 0) + Number(p.gstPaid || 0)),
            },
            validity: {
                startDate: p.startDate,
                endDate: p.endDate,
                status: p.status,
                isCurrentlyActive: p.status === 'ACTIVE' && new Date(p.endDate) >= now,
            },
            createdAt: p.createdAt,
        }));

        const totalPages = Math.ceil(totalCount / limit) || 1;

        return returnFormatter(true, 'Driver subscription purchase history fetched successfully.', {
            summary: {
                totalPurchases: totalCount,
                activeSubscriptions: activeCount,
                expiredSubscriptions: expiredCount,
                totalBaseAmount: toRound2(totalBaseAmount),
                totalGstCollected: toRound2(totalGstCollected),
                totalRevenueCollected: toRound2(totalBaseAmount + totalGstCollected),
            },
            pagination: {
                total: totalCount,
                page,
                limit,
                totalPages,
            },
            purchases: formattedPurchases,
        });
    } catch (error) {
        console.error('getDriverSubscriptionPurchases error:', error);
        return returnFormatter(false, error.message);
    }
}

/**
 * Generate PDF Buffer for a Driver Subscription Purchase Invoice
 */
export async function generateSubscriptionPurchasePdfHelper(merchantId, purchaseId) {
    try {
        const merchant = await prisma.merchant.findUnique({
            where: { merchantId },
            select: { merchantId: true, legalName: true, gstNo: true }
        });

        if (!merchant) {
            return returnFormatter(false, 'Merchant not found.');
        }

        const setting = await prisma.merchantRevenueSetting.findUnique({
            where: { merchantId },
            select: { taxInvoicePrefix: true, gstOnSubscription: true }
        });
        const prefix = setting?.taxInvoicePrefix || 'RS-INV-';
        const gstRate = Number(setting?.gstOnSubscription || 18);

        const purchase = await prisma.driverSubscriptionPurchase.findFirst({
            where: { id: purchaseId, merchantId },
            include: {
                driver: {
                    select: {
                        driverId: true,
                        firstName: true,
                        lastName: true,
                        user: { select: { phoneNo: true, email: true } }
                    }
                },
                plan: {
                    include: {
                        vehicleCategory: { select: { id: true, name: true } },
                        city: { select: { id: true, name: true } },
                        state: { select: { id: true, name: true } }
                    }
                }
            }
        });

        if (!purchase) {
            return returnFormatter(false, 'Subscription purchase not found.');
        }

        const basePrice = toRound2(purchase.pricePaid || 0);
        const gstAmount = toRound2(purchase.gstPaid || 0);
        const totalPaid = toRound2(basePrice + gstAmount);

        const driverName = `${purchase.driver?.firstName || ''} ${purchase.driver?.lastName || ''}`.trim() || 'N/A';
        const driverPhone = purchase.driver?.user?.phoneNo || 'N/A';

        const durationMap = { DAILY: 'Daily (1 Day)', WEEKLY: 'Weekly (7 Days)', MONTHLY: 'Monthly (30 Days)' };
        const durationLabel = durationMap[purchase.type] || purchase.type;

        const formatDate = (d) => d ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : 'N/A';
        const invoiceNumber = `${prefix}${purchase.id.slice(-6).toUpperCase()}`;

        const docDefinition = {
            pageMargins: [40, 60, 40, 60],
            content: [
                // Header
                { text: 'DRIVER SUBSCRIPTION INVOICE', style: 'mainHeader', alignment: 'center' },
                { canvas: [{ type: 'line', x1: 0, y1: 2, x2: 515, y2: 2, lineWidth: 1.5, lineColor: '#333333' }], margin: [0, 0, 0, 10] },

                // Invoice Meta
                {
                    columns: [
                        [
                            { text: `Invoice No: ${invoiceNumber}`, style: 'metaLabel' },
                            { text: `Date: ${formatDate(purchase.createdAt)}`, style: 'metaLabel' },
                            { text: `Status: ${purchase.status}`, style: 'metaLabel' }
                        ],
                        [
                            { text: `Valid From: ${formatDate(purchase.startDate)}`, style: 'metaLabel', alignment: 'right' },
                            { text: `Valid Till: ${formatDate(purchase.endDate)}`, style: 'metaLabel', alignment: 'right' }
                        ]
                    ],
                    margin: [0, 0, 0, 15]
                },

                { canvas: [{ type: 'line', x1: 0, y1: 0, x2: 515, y2: 0, lineWidth: 0.5, lineColor: '#cccccc' }], margin: [0, 0, 0, 10] },

                // Merchant + Driver Info
                {
                    columns: [
                        [
                            { text: 'MERCHANT DETAILS', style: 'sectionLabel' },
                            { text: merchant.legalName || 'Cabalyst Partner', style: 'infoValue' },
                            { text: `GST No: ${merchant.gstNo || 'N/A'}`, style: 'infoText' }
                        ],
                        [
                            { text: 'DRIVER DETAILS', style: 'sectionLabel', alignment: 'right' },
                            { text: driverName, style: 'infoValue', alignment: 'right' },
                            { text: `Phone: ${driverPhone}`, style: 'infoText', alignment: 'right' }
                        ]
                    ],
                    margin: [0, 0, 0, 15]
                },

                { canvas: [{ type: 'line', x1: 0, y1: 0, x2: 515, y2: 0, lineWidth: 0.5, lineColor: '#cccccc' }], margin: [0, 0, 0, 10] },

                // Plan Details
                { text: 'PLAN DETAILS', style: 'sectionLabel', margin: [0, 0, 0, 5] },
                {
                    table: {
                        headerRows: 1,
                        widths: ['*', 'auto', 'auto', 'auto'],
                        body: [
                            [
                                { text: 'Description', style: 'tableHeader' },
                                { text: 'Vehicle Category', style: 'tableHeader' },
                                { text: 'Duration', style: 'tableHeader' },
                                { text: 'City', style: 'tableHeader' }
                            ],
                            [
                                { text: purchase.plan?.description || 'Driver Subscription Pass', style: 'tableCell' },
                                { text: purchase.plan?.vehicleCategory?.name || 'N/A', style: 'tableCell' },
                                { text: durationLabel, style: 'tableCell' },
                                { text: purchase.plan?.city?.name || 'N/A', style: 'tableCell' }
                            ]
                        ]
                    },
                    margin: [0, 0, 0, 15]
                },

                // Price Breakdown Table
                { text: 'PRICE BREAKDOWN', style: 'sectionLabel', margin: [0, 0, 0, 5] },
                {
                    table: {
                        headerRows: 1,
                        widths: ['*', 'auto'],
                        body: [
                            [
                                { text: 'Description', style: 'tableHeader' },
                                { text: 'Amount (INR)', style: 'tableHeader', alignment: 'right' }
                            ],
                            [
                                { text: `Base Subscription Price (${durationLabel})`, style: 'tableCell' },
                                { text: `RS ${basePrice.toFixed(2)}`, style: 'tableCell', alignment: 'right' }
                            ],
                            [
                                { text: `GST @ ${gstRate.toFixed(1)}%`, style: 'tableCell' },
                                { text: `RS ${gstAmount.toFixed(2)}`, style: 'tableCell', alignment: 'right' }
                            ],
                            [
                                { text: 'TOTAL PAID', bold: true, fontSize: 11 },
                                { text: `RS ${totalPaid.toFixed(2)}`, bold: true, fontSize: 11, alignment: 'right' }
                            ]
                        ]
                    },
                    margin: [0, 0, 0, 20]
                },

                // Footer
                { canvas: [{ type: 'line', x1: 0, y1: 0, x2: 515, y2: 0, lineWidth: 0.5, lineColor: '#cccccc' }] },
                { text: 'Powered by Cabalyst', style: 'poweredBy', alignment: 'center', margin: [0, 8, 0, 2] },
                { text: 'This is a system-generated invoice. No signature required.', style: 'footer', alignment: 'center', margin: [0, 0, 0, 0] }
            ],
            styles: {
                mainHeader: { fontSize: 18, bold: true, margin: [0, 0, 0, 8] },
                sectionLabel: { fontSize: 9, bold: true, color: '#666666', margin: [0, 0, 0, 4] },
                metaLabel: { fontSize: 9, color: '#333333', margin: [0, 1, 0, 1] },
                infoValue: { fontSize: 11, bold: true, margin: [0, 0, 0, 2] },
                infoText: { fontSize: 9, color: '#555555' },
                tableHeader: { bold: true, fontSize: 9, fillColor: '#f2f2f2' },
                tableCell: { fontSize: 9, margin: [0, 2, 0, 2] },
                footer: { fontSize: 8, color: '#888888', italics: true },
                poweredBy: { fontSize: 8.5, bold: true, color: '#4b5563' }
            },
            defaultStyle: { font: 'Helvetica' }
        };

        const pdfBuffer = await pdfmake.createPdf(docDefinition).getBuffer();
        return returnFormatter(true, 'Subscription invoice PDF generated successfully.', pdfBuffer);
    } catch (error) {
        console.error('generateSubscriptionPurchasePdfHelper error:', error);
        return returnFormatter(false, error.message);
    }
}
