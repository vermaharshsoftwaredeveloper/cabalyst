import prisma from '../../../config/db.js';
import { returnFormatter } from '../../../formatters/common.formatter.js';
import { toRound2 } from '../../../utils/currency.js';

// Helper to format date ranges
const buildDateRange = (startDate, endDate, field = 'createdAt') => {
    const range = {};
    if (startDate) {
        const start = new Date(startDate);
        if (!Number.isNaN(start.getTime())) {
            start.setHours(0, 0, 0, 0);
            range.gte = start;
        }
    }
    if (endDate) {
        const end = new Date(endDate);
        if (!Number.isNaN(end.getTime())) {
            end.setHours(23, 59, 59, 999);
            range.lte = end;
        }
    }
    if (Object.keys(range).length > 0) {
        return { [field]: range };
    }
    return {};
};

/**
 * Get aggregated overview metrics for merchant payments.
 */
export const getPaymentsOverviewHelper = async (merchantId, query) => {
    try {
        const { startDate, endDate } = query;
        const dateRange = buildDateRange(startDate, endDate);

        // 1. Ride Payments: Sum of finalFare/fare for completed bookings of this merchant
        const ridePaymentsResult = await prisma.booking.aggregate({
            where: {
                merchantId,
                status: 'COMPLETED',
                paymentStatus: 'PAID',
                ...dateRange,
            },
            _sum: {
                finalFare: true,
                fare: true,
            },
        });
        const ridePayments = toRound2(ridePaymentsResult._sum.finalFare || ridePaymentsResult._sum.fare || 0);

        // 2. Wallet Top-ups: Sum of credit transactions from wallets of users in this merchant
        const walletTopUpsResult = await prisma.walletTransaction.aggregate({
            where: {
                wallet: {
                    user: {
                        merchantId,
                    },
                },
                type: 'CREDIT',
                referenceType: { in: ['MANUAL', 'PROMO'] },
                status: 'COMPLETED',
                ...buildDateRange(startDate, endDate, 'createdAt'),
            },
            _sum: {
                amount: true,
            },
        });
        const walletTopUps = toRound2(walletTopUpsResult._sum.amount || 0);

        // 3. Refunds: Sum actual refunded payment transactions + any refunded bookings not already covered
        const [refundedTxRows, refundedBookingRows] = await Promise.all([
            prisma.paymentTransaction.findMany({
                where: {
                    merchantId,
                    status: 'REFUNDED',
                    ...dateRange,
                },
                select: {
                    amount: true,
                    bookingId: true,
                },
            }),
            prisma.booking.findMany({
                where: {
                    merchantId,
                    paymentStatus: 'REFUNDED',
                    ...dateRange,
                },
                select: {
                    bookingId: true,
                    finalFare: true,
                    fare: true,
                },
            }),
        ]);

        const refundedTxBookingIds = new Set(
            refundedTxRows.map((tx) => tx.bookingId).filter(Boolean)
        );
        const txRefundTotal = refundedTxRows.reduce(
            (sum, tx) => sum + Number(tx.amount || 0),
            0
        );
        const extraBookingRefundTotal = refundedBookingRows
            .filter((b) => !refundedTxBookingIds.has(b.bookingId))
            .reduce((sum, b) => sum + Number(b.finalFare ?? b.fare ?? 0), 0);

        const refunds = toRound2(txRefundTotal + extraBookingRefundTotal);

        // 4. Total transactions sum
        const totalTransactions = toRound2(ridePayments + walletTopUps);

        return returnFormatter(true, 'Overview metrics fetched successfully', {
            totalTransactions,
            totalTransactionsGrowth: 0,
            ridePayments,
            walletTopUps,
            refunds,
        });
    } catch (error) {
        console.error('getPaymentsOverviewHelper error:', error);
        return returnFormatter(false, error.message, null);
    }
};

/**
 * Get consolidated transaction ledger with multi-key search and pagination.
 */
export const getPaymentsTransactionsHelper = async (merchantId, query) => {
    try {
        const { startDate, endDate, search, type } = query;
        const page = Math.max(Number(query.page || 1), 1);
        const limit = Math.max(Number(query.limit || 20), 1);
        const fetchCap = Math.max(page * limit, 200);

        let mergedTransactions = [];

        // Build search conditions for PAID digital/wallet bookings only (exclude CASH)
        const bookingWhere = {
            merchantId,
            paymentStatus: 'PAID',
            // paymentMethod: { in: ['ONLINE', 'WALLET', 'CASHFREE', 'CARD', 'UPI'] },
            status: { not: 'CANCELED' },
            ...buildDateRange(startDate, endDate, 'createdAt'),
        };

        if (search) {
            const s = String(search).trim();
            bookingWhere.OR = [
                { bookingId: { contains: s, mode: 'insensitive' } },
                { displayId: { contains: s, mode: 'insensitive' } },
                { paymentTransactionId: { contains: s, mode: 'insensitive' } },
                { passenger: { firstName: { contains: s, mode: 'insensitive' } } },
                { passenger: { lastName: { contains: s, mode: 'insensitive' } } },
                { driver: { firstName: { contains: s, mode: 'insensitive' } } },
                { driver: { lastName: { contains: s, mode: 'insensitive' } } },
            ];
        }

        // Fetch bookings if requested or ALL
        if (!type || type === 'ALL' || type === 'RIDE') {
            const bookings = await prisma.booking.findMany({
                where: bookingWhere,
                include: {
                    passenger: { select: { firstName: true, lastName: true } },
                    driver: { select: { firstName: true, lastName: true } },
                },
                orderBy: { createdAt: 'desc' },
                take: fetchCap,
            });

            bookings.forEach((b) => {
                const user = b.passenger ? `${b.passenger.firstName} ${b.passenger.lastName}`.trim() : 'N/A';

                mergedTransactions.push({
                    id: b.displayId || b.bookingId,
                    userName: user,
                    type: 'Ride Payment',
                    amount: toRound2(b.finalFare || b.fare || 0),
                    method: b.paymentMethod || 'Wallet',
                    category: 'Ride',
                    date: b.createdAt,
                    status: 'COMPLETED',
                });
            });
        }

        // Build wallet search conditions (COMPLETED wallet transactions only)
        const walletTxWhere = {
            status: 'COMPLETED',
            wallet: {
                user: {
                    merchantId,
                },
            },
            ...buildDateRange(startDate, endDate, 'createdAt'),
        };

        if (search) {
            const s = String(search).trim();
            walletTxWhere.OR = [
                { id: { contains: s, mode: 'insensitive' } },
                { description: { contains: s, mode: 'insensitive' } },
                { wallet: { user: { fullName: { contains: s, mode: 'insensitive' } } } },
            ];
        }

        // Fetch wallet transactions if requested or ALL
        if (!type || type === 'ALL' || type === 'WALLET' || type === 'REFERRAL') {
            const walletTxs = await prisma.walletTransaction.findMany({
                where: walletTxWhere,
                include: {
                    wallet: {
                        include: {
                            user: { select: { fullName: true, userRole: true } },
                        },
                    },
                },
                orderBy: { createdAt: 'desc' },
                take: fetchCap,
            });

            walletTxs.forEach((tx) => {
                const isReferral = tx.referenceType === 'REFERRAL';
                if (type === 'REFERRAL' && !isReferral) return;
                if (type === 'WALLET' && isReferral) return;

                mergedTransactions.push({
                    id: `TXN-${tx.id.substring(0, 4).toUpperCase()}`,
                    userName: tx.wallet.user.fullName || 'N/A',
                    type: isReferral ? 'Referral Bonus' : 'Wallet Top-up',
                    amount: toRound2(tx.amount),
                    method: isReferral ? 'System' : 'Credit Card',
                    category: isReferral ? 'Referral' : 'Wallet',
                    date: tx.createdAt,
                    status: 'COMPLETED',
                });
            });
        }

        // Fetch completed/settled driver settlements if requested or ALL
        if (!type || type === 'ALL' || type === 'WITHDRAWAL') {
            const settlements = await prisma.merchantSettlement.findMany({
                where: {
                    merchantId,
                    status: 'SETTLED',
                    ...buildDateRange(startDate, endDate, 'createdAt'),
                },
                include: {
                    driver: { select: { firstName: true, lastName: true } },
                },
                orderBy: { createdAt: 'desc' },
                take: fetchCap,
            });

            settlements.forEach((s) => {
                mergedTransactions.push({
                    id: `SET-${s.settlementId.substring(0, 4).toUpperCase()}`,
                    userName: `${s.driver.firstName} ${s.driver.lastName}`.trim(),
                    type: 'Withdrawal',
                    amount: toRound2(s.netAmount ?? s.grossAmount ?? 0),
                    method: 'Bank Transfer',
                    category: 'Wallet',
                    date: s.createdAt,
                    status: 'COMPLETED',
                });
            });
        }

        // Sorting combined array by date descending
        mergedTransactions.sort((a, b) => new Date(b.date) - new Date(a.date));

        // Keyword text search over merged list if search string given
        if (search) {
            const s = String(search).trim().toLowerCase();
            mergedTransactions = mergedTransactions.filter(
                (t) =>
                    t.id.toLowerCase().includes(s) ||
                    t.userName.toLowerCase().includes(s) ||
                    t.method.toLowerCase().includes(s) ||
                    t.type.toLowerCase().includes(s)
            );
        }

        const totalRecords = mergedTransactions.length;


        // Apply in-memory pagination
        const startIndex = (page - 1) * limit;
        const paginatedTransactions = mergedTransactions.slice(startIndex, startIndex + limit);

        return returnFormatter(true, 'Transactions fetched successfully', {
            transactions: paginatedTransactions,
            pagination: {
                total: totalRecords,
                page,
                limit,
                totalPages: Math.ceil(totalRecords / limit) || 1,
            },
        });
    } catch (error) {
        console.error('getPaymentsTransactionsHelper error:', error);
        return returnFormatter(false, error.message, null);
    }
};
