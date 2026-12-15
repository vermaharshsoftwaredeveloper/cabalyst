import prisma from '../../../config/db.js';
import { toRound2 } from '../../../utils/currency.js';

const VALID_PAYMENT_METHODS = new Set(['CASH', 'ONLINE', 'CASHFREE', 'WALLET', 'CARD', 'UPI']);

const normalizePaymentMethod = (value) => {
    const upper = String(value || '').trim().toUpperCase();
    return VALID_PAYMENT_METHODS.has(upper) ? upper : null;
};

const formatFullName = (profile, fallback = 'N/A') => {
    if (!profile) return fallback;
    const full = [profile.firstName, profile.lastName].filter(Boolean).join(' ').trim();
    return full || profile.user?.fullName || profile.user?.phoneNo || fallback;
};

export const resolveMerchantInvoicePrefix = async (client = prisma, merchantId = null) => {
    if (!merchantId) return 'RS-INV-';
    try {
        const setting = await client.merchantRevenueSetting.findUnique({
            where: { merchantId },
            select: { taxInvoicePrefix: true },
        });
        const prefix = String(setting?.taxInvoicePrefix || '').trim();
        return prefix || 'RS-INV-';
    } catch {
        return 'RS-INV-';
    }
};

const allocateUniqueInvoiceNumber = async (client, modelName, baseNumber) => {
    const existing = await client[modelName].findUnique({
        where: { invoiceNumber: baseNumber },
        select: { invoiceNumber: true },
    });
    if (!existing) return baseNumber;
    return `${baseNumber}-${Date.now().toString(36).toUpperCase()}`;
};

/**
 * Idempotently creates (or updates status to PAID) the per-booking ride Invoice row (`invoice_table`).
 */
export const ensureRideInvoiceForBooking = async (client = prisma, bookingInput = null) => {
    try {
        if (!bookingInput?.bookingId || !bookingInput?.passengerId || !bookingInput?.driverId) {
            return null;
        }

        const existing = await client.invoice.findUnique({
            where: { bookingId: bookingInput.bookingId },
        });

        const isBookingPaid = String(bookingInput.paymentStatus || '').toUpperCase() === 'PAID';
        if (existing) {
            if (isBookingPaid && existing.status !== 'PAID') {
                return await client.invoice.update({
                    where: { id: existing.id },
                    data: { status: 'PAID' },
                });
            }
            return existing;
        }

        let passenger = bookingInput.passenger;
        let driver = bookingInput.driver;
        if (!passenger || !driver) {
            const fullBooking = await client.booking.findUnique({
                where: { bookingId: bookingInput.bookingId },
                select: {
                    passenger: { select: { firstName: true, lastName: true, user: { select: { fullName: true, phoneNo: true } } } },
                    driver: { select: { firstName: true, lastName: true, user: { select: { fullName: true, phoneNo: true } } } },
                },
            }).catch(() => null);
            passenger = passenger || fullBooking?.passenger;
            driver = driver || fullBooking?.driver;
        }

        const prefix = await resolveMerchantInvoicePrefix(client, bookingInput.merchantId);
        const refToken = bookingInput.displayId || bookingInput.bookingId;
        const invoiceNumber = await allocateUniqueInvoiceNumber(client, 'invoice', `${prefix}${refToken}`);

        const baseFare = toRound2(Number(bookingInput.subtotal ?? bookingInput.fare ?? bookingInput.finalFare ?? 0));
        const totalDiscount = toRound2(Number(bookingInput.discount || 0) + Number(bookingInput.rewardDiscountAmount || 0));
        const subTotal = toRound2(Math.max(0, baseFare - totalDiscount));
        const taxPercentage = toRound2(Number(bookingInput.taxPercentage || 0));
        const taxAmount = toRound2(Number(bookingInput.taxAmount || 0));
        const finalFare = toRound2(Number(bookingInput.finalFare ?? bookingInput.fare ?? 0));

        return await client.invoice.create({
            data: {
                invoiceNumber,
                bookingId: bookingInput.bookingId,
                passengerId: bookingInput.passengerId,
                driverId: bookingInput.driverId,
                passengerName: formatFullName(passenger, 'Passenger'),
                driverName: formatFullName(driver, 'Driver'),
                pickupAddress: bookingInput.pickupAddress || 'N/A',
                dropAddress: bookingInput.dropAddress || null,
                completedAt: bookingInput.completedAt ? new Date(bookingInput.completedAt) : new Date(),
                baseFare,
                discount: totalDiscount,
                subTotal,
                taxPercentage,
                taxAmount,
                finalFare,
                paymentMethod: normalizePaymentMethod(bookingInput.paymentMethod),
                status: isBookingPaid ? 'PAID' : 'ISSUED',
            },
        });
    } catch (err) {
        console.error('[RideInvoice] ensureRideInvoiceForBooking error:', err?.message || err);
        return null;
    }
};

/**
 * Idempotently creates a MerchantBillingInvoice (type: COMMISSION) for Merchant Panel billing & PDF export.
 */
export const ensureMerchantCommissionInvoice = async (
    client = prisma,
    { booking, commissionAmount = 0, commissionGstAmount = 0, status = 'PAID' } = {},
) => {
    try {
        if (!booking?.merchantId || !booking?.bookingId || !booking?.driverId) {
            return null;
        }

        const totalCommission = toRound2(Number(commissionAmount || 0) + Number(commissionGstAmount || 0));
        if (!(totalCommission > 0)) {
            return null;
        }

        const prefix = await resolveMerchantInvoicePrefix(client, booking.merchantId);
        const refToken = booking.displayId || booking.bookingId;
        const invoiceNumber = `${prefix}COM-${refToken}`;

        const existing = await client.merchantBillingInvoice.findUnique({
            where: { invoiceNumber },
        });
        if (existing) {
            if (status === 'PAID' && existing.status !== 'PAID') {
                return await client.merchantBillingInvoice.update({
                    where: { invoiceId: existing.invoiceId },
                    data: { status: 'PAID' },
                });
            }
            return existing;
        }

        return await client.merchantBillingInvoice.create({
            data: {
                invoiceNumber,
                merchantId: booking.merchantId,
                driverId: booking.driverId,
                amount: totalCommission,
                type: 'COMMISSION',
                status: status === 'PENDING' || status === 'FAILED' ? status : 'PAID',
            },
        });
    } catch (err) {
        console.error('[RideInvoice] ensureMerchantCommissionInvoice error:', err?.message || err);
        return null;
    }
};

/**
 * Creates a MerchantBillingInvoice (type: SUBSCRIPTION) when a driver purchases a merchant subscription plan.
 */
export const createMerchantSubscriptionInvoice = async (
    client = prisma,
    { merchantId, driverId, purchaseId, totalAmount = 0 } = {},
) => {
    try {
        if (!merchantId || !purchaseId || !(Number(totalAmount) > 0)) {
            return null;
        }

        const prefix = await resolveMerchantInvoicePrefix(client, merchantId);
        const suffix = String(purchaseId).slice(-8).toUpperCase();
        const invoiceNumber = await allocateUniqueInvoiceNumber(client, 'merchantBillingInvoice', `${prefix}SUB-${suffix}`);

        return await client.merchantBillingInvoice.create({
            data: {
                invoiceNumber,
                merchantId,
                driverId: driverId || null,
                amount: toRound2(Number(totalAmount)),
                type: 'SUBSCRIPTION',
                status: 'PAID',
            },
        });
    } catch (err) {
        console.error('[RideInvoice] createMerchantSubscriptionInvoice error:', err?.message || err);
        return null;
    }
};

