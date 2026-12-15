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
    },
    Roboto: {
        normal: 'Helvetica',
        bold: 'Helvetica-Bold',
        italics: 'Helvetica-Oblique',
        bolditalics: 'Helvetica-BoldOblique',
    }
});
pdfmake.setUrlAccessPolicy(() => true);
pdfmake.setLocalAccessPolicy(() => true);

/**
 * Get Billing Overview Stats & Revenue Trend
 */
export const getBillingOverviewHelper = async (merchantId, query) => {
    try {
        const today = new Date();
        const startOfCurrentMonth = new Date(today.getFullYear(), today.getMonth(), 1);
        const startOfLastMonth = new Date(today.getFullYear(), today.getMonth() - 1, 1);

        // Find current week start (Monday)
        const currentDay = today.getDay();
        const distanceToMonday = currentDay === 0 ? 6 : currentDay - 1;
        const startOfWeek = new Date(today.getFullYear(), today.getMonth(), today.getDate() - distanceToMonday);
        startOfWeek.setHours(0, 0, 0, 0);

        const merchant = await prisma.merchant.findUnique({
            where: { merchantId },
            select: { revenueModel: true }
        });

        if (!merchant) {
            return returnFormatter(false, "Merchant not found", null);
        }

        const modelType = merchant.revenueModel || 'COMMISSION'; // COMMISSION or SUBSCRIPTION

        const revSetting = await prisma.merchantRevenueSetting.findUnique({
            where: { merchantId }
        });

        // Date range query filters
        let startDateObj = null;
        let endDateObj = null;

        if (query.fromDate || query.startDate) {
            startDateObj = new Date(query.fromDate || query.startDate);
            startDateObj.setHours(0, 0, 0, 0);
        }

        if (query.toDate || query.endDate) {
            endDateObj = new Date(query.toDate || query.endDate);
            endDateObj.setHours(23, 59, 59, 999);
        }

        const dateFilter = {};
        if (startDateObj) dateFilter.gte = startDateObj;
        if (endDateObj) dateFilter.lte = endDateObj;

        const hasDateFilter = Boolean(startDateObj || endDateObj);

        // Date filter for trend (default to current week if no filter is passed)
        const trendFilter = {
            gte: startDateObj || startOfWeek,
            ...(endDateObj ? { lte: endDateObj } : {})
        };

        const calcGrowth = (current, previous) => {
            if (!previous || previous === 0) return current > 0 ? 100 : 0;
            return Math.round(((current - previous) / previous) * 100);
        };

        const formatCurrency = (val) => {
            const num = Number(val || 0);
            if (num >= 1000) {
                return `₹${(num / 1000).toFixed(1)}K`;
            }
            if (num > 0) {
                return `₹${toRound2(num)}`;
            }
            return "₹0.0K";
        };

        const formatGrowthText = (growth) => `${growth >= 0 ? '+' : ''}${growth}% vs last month`;

        let cards = [];
        const dayLabels = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
        const trendRevenue = [0, 0, 0, 0, 0, 0, 0];

        if (modelType === 'COMMISSION') {
            const commissionRate = Number(revSetting?.commissionRate || 20);
            const defaultPlatformFee = Number(revSetting?.platformFee || 0);

            const [
                currentBookings,
                lastMonthBookings,
                weeklyBookings,
                paidInvoices,
                lastMonthInvoices,
                weeklyInvoices
            ] = await Promise.all([
                prisma.booking.findMany({
                    where: {
                        merchantId,
                        status: 'COMPLETED',
                        ...(hasDateFilter ? { createdAt: dateFilter } : { createdAt: { gte: startOfCurrentMonth } })
                    },
                    select: {
                        finalFare: true,
                        fare: true,
                        subtotal: true,
                        taxAmount: true,
                        tipAmount: true,
                        pricingSnapshot: true,
                        createdAt: true,
                    }
                }),
                prisma.booking.findMany({
                    where: {
                        merchantId,
                        status: 'COMPLETED',
                        createdAt: { gte: startOfLastMonth, lt: startOfCurrentMonth }
                    },
                    select: {
                        finalFare: true,
                        fare: true,
                        subtotal: true,
                        taxAmount: true,
                        tipAmount: true,
                        pricingSnapshot: true,
                    }
                }),
                prisma.booking.findMany({
                    where: {
                        merchantId,
                        status: 'COMPLETED',
                        createdAt: trendFilter
                    },
                    select: {
                        finalFare: true,
                        fare: true,
                        createdAt: true,
                    }
                }),
                prisma.merchantBillingInvoice.findMany({
                    where: {
                        merchantId,
                        status: 'PAID',
                        type: 'COMMISSION',
                        ...(hasDateFilter ? { issuedAt: dateFilter } : { issuedAt: { gte: startOfCurrentMonth } })
                    },
                    select: { amount: true }
                }),
                prisma.merchantBillingInvoice.findMany({
                    where: {
                        merchantId,
                        status: 'PAID',
                        type: 'COMMISSION',
                        issuedAt: { gte: startOfLastMonth, lt: startOfCurrentMonth }
                    },
                    select: { amount: true }
                }),
                prisma.merchantBillingInvoice.findMany({
                    where: {
                        merchantId,
                        status: 'PAID',
                        type: 'COMMISSION',
                        issuedAt: trendFilter
                    },
                    select: { amount: true, issuedAt: true }
                })
            ]);

            const currentBookingRevenue = toRound2(currentBookings.reduce((sum, b) => sum + Number(b.finalFare || b.fare || 0), 0));
            const lastMonthBookingRevenue = toRound2(lastMonthBookings.reduce((sum, b) => sum + Number(b.finalFare || b.fare || 0), 0));

            const invoiceRevenue = toRound2(paidInvoices.reduce((sum, inv) => sum + Number(inv.amount || 0), 0));
            const lastMonthInvoiceRevenue = toRound2(lastMonthInvoices.reduce((sum, inv) => sum + Number(inv.amount || 0), 0));

            const totalRevenue = invoiceRevenue > 0 ? invoiceRevenue : currentBookingRevenue;
            const lastMonthRevenue = lastMonthInvoiceRevenue > 0 ? lastMonthInvoiceRevenue : lastMonthBookingRevenue;
            const revenueGrowth = calcGrowth(totalRevenue, lastMonthRevenue);

            const currentCommission = toRound2(currentBookings.reduce((sum, b) => {
                const fare = Number(b.finalFare || b.fare || 0);
                const rate = Number(b.pricingSnapshot?.revenue?.commissionRate ?? commissionRate);
                return sum + toRound2((fare * rate) / 100);
            }, 0));
            const lastMonthCommission = toRound2(lastMonthBookings.reduce((sum, b) => {
                const fare = Number(b.finalFare || b.fare || 0);
                const rate = Number(b.pricingSnapshot?.revenue?.commissionRate ?? commissionRate);
                return sum + toRound2((fare * rate) / 100);
            }, 0));
            const commissionEarned = invoiceRevenue > 0 ? invoiceRevenue : currentCommission;
            const commissionGrowth = calcGrowth(commissionEarned, lastMonthCommission);

            const currentPlatformFees = toRound2(currentBookings.reduce((sum, b) => {
                const pFee = Number(b.pricingSnapshot?.revenue?.platformFee ?? (revSetting?.applyPlatformFeeOnAllRides ? defaultPlatformFee : 0));
                const tax = Number(b.taxAmount || 0);
                return sum + toRound2(pFee + tax);
            }, 0));
            const lastMonthPlatformFees = toRound2(lastMonthBookings.reduce((sum, b) => {
                const pFee = Number(b.pricingSnapshot?.revenue?.platformFee ?? (revSetting?.applyPlatformFeeOnAllRides ? defaultPlatformFee : 0));
                const tax = Number(b.taxAmount || 0);
                return sum + toRound2(pFee + tax);
            }, 0));
            const platformFeeGrowth = calcGrowth(currentPlatformFees, lastMonthPlatformFees);

            cards = [
                {
                    key: "totalRevenue",
                    title: "Total Revenue",
                    value: formatCurrency(totalRevenue),
                    changeText: formatGrowthText(revenueGrowth),
                    type: "CURRENCY"
                },
                {
                    key: "commissionEarned",
                    title: "Commission Earned",
                    value: formatCurrency(commissionEarned),
                    changeText: formatGrowthText(commissionGrowth),
                    type: "CURRENCY"
                },
                {
                    key: "platformFees",
                    title: "Platform Fees",
                    value: formatCurrency(currentPlatformFees),
                    changeText: formatGrowthText(platformFeeGrowth),
                    type: "CURRENCY"
                }
            ];

            for (const b of weeklyBookings) {
                const date = new Date(b.createdAt);
                let dayIndex = date.getDay() - 1;
                if (dayIndex === -1) dayIndex = 6;
                if (dayIndex >= 0 && dayIndex < 7) {
                    trendRevenue[dayIndex] = toRound2(trendRevenue[dayIndex] + Number(b.finalFare || b.fare || 0));
                }
            }
            for (const inv of weeklyInvoices) {
                const date = new Date(inv.issuedAt);
                let dayIndex = date.getDay() - 1;
                if (dayIndex === -1) dayIndex = 6;
                if (dayIndex >= 0 && dayIndex < 7) {
                    trendRevenue[dayIndex] = toRound2(trendRevenue[dayIndex] + Number(inv.amount || 0));
                }
            }
        } else {
            // SUBSCRIPTION Model
            const [
                subscriptionResult,
                lastMonthSubscriptionResult,
                activePassesCount,
                expiredPassesCount,
                weeklyInvoices
            ] = await Promise.all([
                prisma.driverSubscriptionPurchase.aggregate({
                    where: {
                        merchantId,
                        status: 'ACTIVE',
                        ...(hasDateFilter ? { createdAt: dateFilter } : { createdAt: { gte: startOfCurrentMonth } })
                    },
                    _sum: { amount: true }
                }),
                prisma.driverSubscriptionPurchase.aggregate({
                    where: {
                        merchantId,
                        status: 'ACTIVE',
                        createdAt: { gte: startOfLastMonth, lt: startOfCurrentMonth }
                    },
                    _sum: { amount: true }
                }),
                prisma.driverSubscriptionPurchase.count({
                    where: { merchantId, status: 'ACTIVE', endDate: { gte: today } }
                }),
                prisma.driverSubscriptionPurchase.count({
                    where: {
                        merchantId,
                        OR: [
                            { status: 'EXPIRED' },
                            { endDate: { lt: today } }
                        ]
                    }
                }),
                prisma.driverSubscriptionPurchase.findMany({
                    where: {
                        merchantId,
                        status: 'ACTIVE',
                        createdAt: trendFilter
                    },
                    select: { amount: true, createdAt: true }
                })
            ]);

            const subscriptions = toRound2(subscriptionResult._sum.amount || 0);
            const lastMonthSubscriptions = toRound2(lastMonthSubscriptionResult._sum.amount || 0);
            const subscriptionGrowth = calcGrowth(subscriptions, lastMonthSubscriptions);

            cards = [
                {
                    key: "totalRevenue",
                    title: "Total Revenue",
                    value: formatCurrency(subscriptions),
                    changeText: formatGrowthText(subscriptionGrowth),
                    type: "CURRENCY"
                },
                {
                    key: "subscriptionRevenue",
                    title: "Subscription Sales",
                    value: formatCurrency(subscriptions),
                    changeText: formatGrowthText(subscriptionGrowth),
                    type: "CURRENCY"
                },
                {
                    key: "activePasses",
                    title: "Active Driver Passes",
                    value: String(activePassesCount),
                    changeText: `${activePassesCount} active passes`,
                    type: "COUNT"
                },
                {
                    key: "expiredPasses",
                    title: "Expired Driver Passes",
                    value: String(expiredPassesCount),
                    changeText: `${expiredPassesCount} expired passes`,
                    type: "COUNT"
                }
            ];

            for (const sub of weeklyInvoices) {
                const date = new Date(sub.createdAt);
                let dayIndex = date.getDay() - 1;
                if (dayIndex === -1) dayIndex = 6;
                if (dayIndex >= 0 && dayIndex < 7) {
                    trendRevenue[dayIndex] = toRound2(trendRevenue[dayIndex] + Number(sub.amount || 0));
                }
            }
        }

        const data = {
            revenueModel: modelType,
            cards,
            revenueTrend: {
                labels: dayLabels,
                data: trendRevenue
            }
        };

        return returnFormatter(true, "Billing overview metrics fetched successfully", data);
    } catch (error) {
        console.error("getBillingOverviewHelper error:", error);
        return returnFormatter(false, error.message, null);
    }
};

/**
 * Get Invoices List with Pagination and Filters
 */
export const getBillingInvoicesHelper = async (merchantId, query) => {
    try {
        const page = Math.max(Number(query.page || 1), 1);
        const limit = Math.max(Number(query.limit || 10), 1);
        const { search, status, startDate, endDate, fromDate, toDate } = query;

        const merchant = await prisma.merchant.findUnique({
            where: { merchantId },
            select: { revenueModel: true }
        });

        if (!merchant) {
            return returnFormatter(false, "Merchant not found", null);
        }

        const setting = await prisma.merchantRevenueSetting.findUnique({
            where: { merchantId },
            select: { taxInvoicePrefix: true }
        });
        const prefix = setting?.taxInvoicePrefix || 'RS-INV-';

        const where = {
            merchantId,
            type: merchant.revenueModel
        };

        const validInvoiceStatuses = {
            PAID: 'PAID',
            PENDING: 'PENDING',
            FAILED: 'FAILED',
            CANCELLED: 'FAILED'
        };

        if (status && status !== 'ALL') {
            const normalizedStatus = String(status).toUpperCase();
            if (validInvoiceStatuses[normalizedStatus]) {
                where.status = validInvoiceStatuses[normalizedStatus];
            }
        }

        const startVal = fromDate || startDate;
        const endVal = toDate || endDate;

        if (startVal || endVal) {
            let gte = undefined;
            let lte = undefined;
            if (startVal) {
                const parsed = new Date(startVal);
                if (!Number.isNaN(parsed.getTime())) {
                    gte = parsed;
                }
            }
            if (endVal) {
                const parsed = new Date(endVal);
                if (!Number.isNaN(parsed.getTime())) {
                    const lteEnd = new Date(parsed);
                    lteEnd.setHours(23, 59, 59, 999);
                    lte = lteEnd;
                }
            }

            if (gte || lte) {
                where.issuedAt = {
                    ...(gte ? { gte } : {}),
                    ...(lte ? { lte } : {})
                };
            }
        }

        if (search) {
            where.OR = [
                { invoiceId: { contains: search, mode: 'insensitive' } },
                { invoiceNumber: { contains: search, mode: 'insensitive' } },
                { driverId: { contains: search, mode: 'insensitive' } },
                {
                    driver: {
                        OR: [
                            { firstName: { contains: search, mode: 'insensitive' } },
                            { lastName: { contains: search, mode: 'insensitive' } },
                            {
                                user: {
                                    OR: [
                                        { email: { contains: search, mode: 'insensitive' } },
                                        { phoneNo: { contains: search, mode: 'insensitive' } }
                                    ]
                                }
                            }
                        ]
                    }
                }
            ];
        }

        const [invoices, total] = await Promise.all([
            prisma.merchantBillingInvoice.findMany({
                where,
                include: {
                    driver: {
                        select: {
                            driverId: true,
                            firstName: true,
                            lastName: true
                        }
                    }
                },
                orderBy: { issuedAt: 'desc' },
                skip: (page - 1) * limit,
                take: limit
            }),
            prisma.merchantBillingInvoice.count({ where })
        ]);

        let mappedInvoices = invoices.map(inv => ({
            invoiceId: inv.invoiceId,
            invoiceNumber: inv.invoiceNumber,
            driver: inv.driver ? {
                driverId: inv.driver.driverId,
                name: `${inv.driver.firstName} ${inv.driver.lastName}`.trim()
            } : null,
            amount: toRound2(inv.amount),
            type: inv.type,
            date: inv.issuedAt,
            status: inv.status
        }));

        const data = {
            invoices: mappedInvoices,
            pagination: {
                total,
                page,
                limit,
                pages: Math.ceil(total / limit) || 1
            }
        };

        return returnFormatter(true, "Invoices list fetched successfully", data);
    } catch (error) {
        console.error("getBillingInvoicesHelper error:", error);
        return returnFormatter(false, error.message, null);
    }
};

/**
 * Get Settlements List with Pagination and Filters
 */
export const getBillingSettlementsHelper = async (merchantId, query) => {
    try {
        const page = Math.max(Number(query.page || 1), 1);
        const limit = Math.max(Number(query.limit || 10), 1);
        const { search, status, startDate, endDate, fromDate, toDate } = query;

        const where = { merchantId };

        const validPayoutStatuses = {
            COMPLETED: 'COMPLETED',
            SETTLED: 'COMPLETED',
            PROCESSING: 'PROCESSING',
            PENDING: 'PROCESSING',
            UNSETTLED: 'PROCESSING',
            FAILED: 'FAILED'
        };

        if (status && status !== 'ALL') {
            const normalizedStatus = String(status).toUpperCase();
            if (validPayoutStatuses[normalizedStatus]) {
                where.status = validPayoutStatuses[normalizedStatus];
            }
        }

        const startVal = fromDate || startDate;
        const endVal = toDate || endDate;

        if (startVal || endVal) {
            let gte = undefined;
            let lte = undefined;
            if (startVal) {
                const parsed = new Date(startVal);
                if (!Number.isNaN(parsed.getTime())) {
                    gte = parsed;
                }
            }
            if (endVal) {
                const parsed = new Date(endVal);
                if (!Number.isNaN(parsed.getTime())) {
                    const lteEnd = new Date(parsed);
                    lteEnd.setHours(23, 59, 59, 999);
                    lte = lteEnd;
                }
            }

            if (gte || lte) {
                where.createdAt = {
                    ...(gte ? { gte } : {}),
                    ...(lte ? { lte } : {})
                };
            }
        }

        if (search) {
            where.OR = [
                { payoutId: { contains: search, mode: 'insensitive' } },
                { referenceId: { contains: search, mode: 'insensitive' } },
                { driverId: { contains: search, mode: 'insensitive' } },
                {
                    driver: {
                        OR: [
                            { firstName: { contains: search, mode: 'insensitive' } },
                            { lastName: { contains: search, mode: 'insensitive' } },
                            {
                                user: {
                                    OR: [
                                        { email: { contains: search, mode: 'insensitive' } },
                                        { phoneNo: { contains: search, mode: 'insensitive' } }
                                    ]
                                }
                            }
                        ]
                    }
                }
            ];
        }

        const [payouts, total] = await Promise.all([
            prisma.merchantPayout.findMany({
                where,
                include: {
                    driver: {
                        select: {
                            driverId: true,
                            firstName: true,
                            lastName: true
                        }
                    }
                },
                orderBy: { createdAt: 'desc' },
                skip: (page - 1) * limit,
                take: limit
            }),
            prisma.merchantPayout.count({ where })
        ]);

        let mappedSettlements = payouts.map(p => ({
            settlementId: p.payoutId,
            driver: {
                driverId: p.driver.driverId,
                name: `${p.driver.firstName} ${p.driver.lastName}`.trim()
            },
            amount: toRound2(p.amount),
            paymentMethod: p.method,
            date: p.payoutDate,
            status: p.status
        }));

        const data = {
            settlements: mappedSettlements,
            pagination: {
                total,
                page,
                limit,
                pages: Math.ceil(total / limit) || 1
            }
        };

        return returnFormatter(true, "Settlements list fetched successfully", data);
    } catch (error) {
        console.error("getBillingSettlementsHelper error:", error);
        return returnFormatter(false, error.message, null);
    }
};

/**
 * Get Single Billing Invoice Details with Fare Breakdown Snapshot
 */
export const getBillingInvoiceDetailsHelper = async (merchantId, invoiceId) => {
    try {
        const merchant = await prisma.merchant.findUnique({
            where: { merchantId },
            select: { merchantId: true, legalName: true, gstNo: true }
        });

        if (!merchant) {
            return returnFormatter(false, "Merchant not found", null);
        }

        const setting = await prisma.merchantRevenueSetting.findUnique({
            where: { merchantId },
            select: { taxInvoicePrefix: true }
        });
        const prefix = setting?.taxInvoicePrefix || 'RS-INV-';

        const invoice = await prisma.merchantBillingInvoice.findFirst({
            where: {
                merchantId,
                OR: [
                    { invoiceId },
                    { invoiceNumber: invoiceId }
                ]
            },
            include: {
                driver: {
                    select: {
                        driverId: true,
                        firstName: true,
                        lastName: true,
                        user: {
                            select: {
                                phoneNo: true,
                                email: true
                            }
                        }
                    }
                }
            }
        });

        if (!invoice) {
            return returnFormatter(false, "Invoice not found", null);
        }

        // Fetch associated booking (match exact booking from COM-<ref> invoice number when present, fallback to latest by driverId)
        let bookingDetails = null;
        let fareBreakdownSnapshot = null;

        if (invoice.driverId) {
            const comMatch = String(invoice.invoiceNumber || '').match(/COM-(.+)$/);
            const bookingRef = comMatch?.[1] || null;
            let booking = bookingRef
                ? await prisma.booking.findFirst({
                      where: {
                          merchantId,
                          OR: [{ displayId: bookingRef }, { bookingId: bookingRef }],
                      },
                      include: {
                          vehicleCategory: { select: { name: true } },
                      },
                  })
                : null;

            if (!booking) {
                booking = await prisma.booking.findFirst({
                    where: {
                        merchantId,
                        driverId: invoice.driverId,
                    },
                    orderBy: { createdAt: 'desc' },
                    include: {
                        vehicleCategory: {
                            select: { name: true },
                        },
                    },
                });
            }

            if (booking) {
                bookingDetails = {
                    bookingId: booking.bookingId,
                    displayId: booking.displayId,
                    bookingType: booking.bookingType, // NORMAL, RENTAL, OUTSTATION, AIRPORT, PARCEL
                    vehicleCategoryName: booking.vehicleCategory?.name || "Standard",
                    pickupAddress: booking.pickupAddress,
                    dropAddress: booking.dropAddress
                };

                fareBreakdownSnapshot = booking.fareBreakdownSnapshot || {
                    baseFare: toRound2(booking.fare || invoice.amount),
                    subtotal: toRound2(booking.subtotal || invoice.amount),
                    discount: toRound2(booking.discount || 0),
                    taxAmount: toRound2(booking.taxAmount || 0),
                    finalFare: toRound2(booking.finalFare || invoice.amount),
                    currency: "INR",
                    currencySymbol: "₹"
                };
            }
        }

        if (!fareBreakdownSnapshot) {
            fareBreakdownSnapshot = {
                baseFare: toRound2(invoice.amount),
                subtotal: toRound2(invoice.amount),
                discount: 0,
                taxAmount: 0,
                finalFare: toRound2(invoice.amount),
                currency: "INR",
                currencySymbol: "₹"
            };
        }

        const data = {
            invoiceId: invoice.invoiceId,
            invoiceNumber: invoice.invoiceNumber,
            issuedAt: invoice.issuedAt,
            status: invoice.status,
            paymentMethod: "ONLINE",
            pdfUrl: `/v1/merchant/billing/invoices/${invoice.invoiceId}/pdf`,
            merchantDetails: {
                merchantId: merchant.merchantId,
                businessName: merchant.legalName,
                gstNo: merchant.gstNo
            },
            bookingDetails,
            driverDetails: invoice.driver ? {
                driverId: invoice.driver.driverId,
                firstName: invoice.driver.firstName,
                lastName: invoice.driver.lastName,
                phoneNo: invoice.driver.user?.phoneNo || null
            } : null,
            fareBreakdownSnapshot
        };

        return returnFormatter(true, "Invoice details fetched successfully", data);
    } catch (error) {
        console.error("getBillingInvoiceDetailsHelper error:", error);
        return returnFormatter(false, error.message, null);
    }
};

/**
 * Generate PDF Buffer for an Invoice
 */
export const generateBillingInvoicePdfHelper = async (merchantId, invoiceId) => {
    try {
        const detailsResult = await getBillingInvoiceDetailsHelper(merchantId, invoiceId);
        if (!detailsResult.status) {
            return detailsResult;
        }

        const inv = detailsResult.data;
        const docDefinition = {
            content: [
                { text: 'TAX INVOICE', style: 'header', alignment: 'center' },
                { text: `Invoice No: ${inv.invoiceNumber}`, style: 'subheader' },
                { text: `Date: ${new Date(inv.issuedAt).toLocaleDateString()}`, margin: [0, 0, 0, 10] },
                { text: `Merchant: ${inv.merchantDetails.businessName} (GST: ${inv.merchantDetails.gstNo || 'N/A'})`, margin: [0, 0, 0, 5] },
                { text: `Driver: ${inv.driverDetails ? `${inv.driverDetails.firstName} ${inv.driverDetails.lastName}` : 'N/A'}`, margin: [0, 0, 0, 15] },
                {
                    table: {
                        headerRows: 1,
                        widths: ['*', 'auto'],
                        body: [
                            ['Description', 'Amount (INR)'],
                            ['Base Amount', `RS ${toRound2(inv.fareBreakdownSnapshot.baseFare || inv.fareBreakdownSnapshot.subtotal || 0).toFixed(2)}`],
                            ['Taxes / GST', `RS ${toRound2(inv.fareBreakdownSnapshot.taxAmount || 0).toFixed(2)}`],
                            ['Total Paid Amount', `RS ${toRound2(inv.fareBreakdownSnapshot.finalFare || 0).toFixed(2)}`]
                        ]
                    }
                },
                // Footer
                { canvas: [{ type: 'line', x1: 0, y1: 0, x2: 515, y2: 0, lineWidth: 0.5, lineColor: '#cccccc' }], margin: [0, 24, 0, 8] },
                { text: 'Powered by Cabalyst', style: 'poweredBy', alignment: 'center', margin: [0, 0, 0, 2] },
                { text: 'Official billing statement generated by Cabalyst Platform.', style: 'footer', alignment: 'center' }
            ],
            styles: {
                header: { fontSize: 18, bold: true, margin: [0, 0, 0, 10] },
                subheader: { fontSize: 14, bold: true, margin: [0, 0, 0, 5] },
                footer: { fontSize: 8, color: '#888888', italics: true },
                poweredBy: { fontSize: 8.5, bold: true, color: '#4b5563' }
            },
            defaultStyle: { font: 'Helvetica' }
        };

        const pdfBuffer = await pdfmake.createPdf(docDefinition).getBuffer();
        return returnFormatter(true, "PDF generated successfully", pdfBuffer);

    } catch (error) {
        console.error("generateBillingInvoicePdfHelper error:", error);
        return returnFormatter(false, error.message, null);
    }
};


