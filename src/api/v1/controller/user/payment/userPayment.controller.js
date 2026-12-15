import { success, badRequest, unknownError } from '../../../helper/response.helper.js';
import { verifyPayment } from '../../../services/payment/payment.service.js';
import prisma from '../../../config/db.js';

/**
 * Verify client payment completion for Advance Payments (or full bookings).
 */
export const verifyAdvancePayment = async (req, res) => {
    try {
        const merchantId = req.merchantId || null;
        const { bookingId } = req.body;
        
        if (!bookingId) {
            return badRequest(res, 'bookingId is required.');
        }

        const verification = await verifyPayment(merchantId, bookingId, req.body);
        
        if (!verification.status) {
            return badRequest(res, verification.message, verification.data);
        }

        const booking = await prisma.booking.findUnique({ where: { bookingId } });
        if (!booking) {
            return badRequest(res, 'Booking not found');
        }

        if (booking.advancePaymentStatus === 'PENDING') {
            const finalFare = Number(booking.finalFare || booking.fare || 0);
            const advanceAmount = Number(booking.advanceAmount || 0);
            const remainingDue = Math.max(0, finalFare - advanceAmount);
            await prisma.booking.update({
                where: { bookingId },
                data: {
                    advancePaymentStatus: 'PAID',
                    paymentStatus: (remainingDue === 0 && finalFare > 0) ? 'PAID' : 'PENDING',
                }
            });
            // Note: Driver dispatch logic can be triggered here if skipDispatch was true
        }

        return success(res, 'Advance payment verified successfully', verification.data);
    } catch (error) {
        console.error('verifyAdvancePayment controller error:', error);
        return unknownError(res, error.message);
    }
};
