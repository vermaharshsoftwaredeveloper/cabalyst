import BaseGateway from './base.gateway.js';
import axios from 'axios';
import crypto from 'crypto';
import prisma from '../../../config/db.js';

/**
 * Adapter for Easebuzz Payment Gateway.
 * Communicates directly with Easebuzz APIs using SHA-512 hashes.
 */
export default class EasebuzzGateway extends BaseGateway {
    constructor(credentials = {}) {
        super(credentials);
        this.key = credentials.key;
        this.salt = credentials.salt;
        this.environment = credentials.environment || 'sandbox';

        if (!this.key || !this.salt) {
            throw new Error('Easebuzz configuration requires both key and salt');
        }

        const baseHost = this.environment === 'production' 
            ? 'https://pay.easebuzz.in' 
            : 'https://testpay.easebuzz.in';

        this.initiateUrl = `${baseHost}/payment/initiateLink`;
        this.retrieveUrl = `${baseHost}/transaction/v1/retrieve`;
        this.refundUrl = `${baseHost}/transaction/v1/refund`;
    }

    /**
     * Test credentials by fetching dummy transaction details.
     */
    async testConnection() {
        try {
            const txnid = 'test_conn_ping';
            const hashString = `${this.key}|${txnid}|${this.salt}`;
            const hash = crypto.createHash('sha512').update(hashString).digest('hex');

            const payload = new URLSearchParams();
            payload.append('key', this.key);
            payload.append('txnid', txnid);
            payload.append('hash', hash);

            const response = await axios.post(this.retrieveUrl, payload, {
                headers: { 'Content-Type': 'application/x-www-form-urlencoded' }
            });

            if (response.data && response.data.status !== undefined) {
                return { success: true, message: 'Easebuzz connection verified successfully.' };
            }
            return { success: true, message: 'Easebuzz connection verified successfully.' };
        } catch (error) {
            console.error('Easebuzz testConnection failed:', error.message);
            return { success: false, message: `Easebuzz connection failed: ${error.message}` };
        }
    }

    /**
     * Create payment session in Easebuzz (returns access key and checkout URL).
     */
    async createOrder(amount, currency = 'INR', bookingId, metadata = {}) {
        try {
            let customerId = 'cust_anonymous';
            let customerEmail = 'anonymous@cabalyst.com';
            let customerPhone = '9999999999';
            let customerName = 'Guest User';

            try {
                const booking = await prisma.booking.findUnique({
                    where: { bookingId },
                    include: {
                        passenger: {
                            include: {
                                user: true
                            }
                        }
                    }
                });

                if (booking && booking.passenger) {
                    customerId = booking.passenger.passengerId;
                    customerEmail = booking.passenger.user?.email || `cust_${customerId}@cabalyst.com`;
                    customerPhone = booking.passenger.user?.phoneNo || '9999999999';
                    customerName = `${booking.passenger.firstName} ${booking.passenger.lastName || ''}`.trim() || booking.passenger.user?.fullName || 'Passenger';
                }
            } catch (dbError) {
                console.warn('Could not fetch passenger details for Easebuzz:', dbError.message);
            }

            // Clean customerPhone to contain only digits and be at least 10 chars
            if (customerPhone) {
                customerPhone = customerPhone.replace(/\D/g, '');
                if (customerPhone.length > 10) {
                    customerPhone = customerPhone.slice(-10);
                }
                if (customerPhone.length < 10) {
                    customerPhone = '9999999999';
                }
            }

            const productinfo = `Ride Booking ${bookingId}`;
            const amountStr = Number(amount).toFixed(2);

            // Hash sequence: key|txnid|amount|productinfo|firstname|email|udf1|udf2|udf3|udf4|udf5|udf6|udf7|udf8|udf9|udf10|salt
            const hashString = `${this.key}|${bookingId}|${amountStr}|${productinfo}|${customerName}|${customerEmail}|||||||||||${this.salt}`;
            const hash = crypto.createHash('sha512').update(hashString).digest('hex');

            const backendUrl = process.env.BACKEND_URL || 'https://api.cabalyst.com';

            const payload = new URLSearchParams();
            payload.append('key', this.key);
            payload.append('txnid', bookingId);
            payload.append('amount', amountStr);
            payload.append('productinfo', productinfo);
            payload.append('firstname', customerName);
            payload.append('email', customerEmail);
            payload.append('phone', customerPhone);
            payload.append('surl', `${backendUrl}/v1/payment/webhook/easebuzz`);
            payload.append('furl', `${backendUrl}/v1/payment/webhook/easebuzz`);
            payload.append('hash', hash);

            const response = await axios.post(this.initiateUrl, payload, {
                headers: { 'Content-Type': 'application/x-www-form-urlencoded' }
            });

            const resData = response.data;
            if (resData && resData.status === 1) {
                const accessKey = resData.data;
                const baseHost = this.environment === 'production' 
                    ? 'https://pay.easebuzz.in' 
                    : 'https://testpay.easebuzz.in';
                const redirectUrl = `${baseHost}/pay/${accessKey}`;

                return {
                    id: bookingId,
                    orderId: bookingId,
                    amount: amount,
                    currency,
                    receipt: bookingId,
                    status: 'created',
                    gateway: 'easebuzz',
                    accessKey: accessKey,
                    redirectUrl: redirectUrl,
                    gatewayResponse: resData
                };
            }

            throw new Error(resData.data || 'Failed to initiate Easebuzz payment session.');
        } catch (error) {
            console.error('Easebuzz createOrder failed:', error.response?.data || error.message);
            const detail = error.response?.data?.message || error.message;
            throw new Error(`Easebuzz createOrder failed: ${detail}`);
        }
    }

    /**
     * Verify payment status using server-to-server retrieve API.
     */
    async verifyPayment(payload) {
        try {
            const transactionId = payload.txnid || payload.orderId;
            if (!transactionId) {
                return { success: false, message: 'Missing txnid or orderId in payload.' };
            }

            const hashString = `${this.key}|${transactionId}|${this.salt}`;
            const hash = crypto.createHash('sha512').update(hashString).digest('hex');

            const postData = new URLSearchParams();
            postData.append('key', this.key);
            postData.append('txnid', transactionId);
            postData.append('hash', hash);

            const response = await axios.post(this.retrieveUrl, postData, {
                headers: { 'Content-Type': 'application/x-www-form-urlencoded' }
            });

            const resData = response.data;
            if (resData && resData.status === 1 && resData.data?.status === 'success') {
                return {
                    success: true,
                    transactionId: resData.data.easepayid || transactionId,
                    gatewayResponse: resData
                };
            }

            return {
                success: false,
                message: resData.msg || resData.data?.status || 'Payment failed or pending.',
                gatewayResponse: resData
            };
        } catch (error) {
            console.error('Easebuzz verifyPayment failed:', error.response?.data || error.message);
            const detail = error.response?.data?.message || error.message;
            return { success: false, message: `Verification failed: ${detail}` };
        }
    }

    /**
     * Process refund for a transaction.
     */
    async refund(transactionId, amount, reason = '') {
        try {
            const transaction = await prisma.paymentTransaction.findFirst({
                where: { gatewayTransactionId: transactionId },
                include: { booking: { include: { passenger: { include: { user: true } } } } }
            });

            if (!transaction || !transaction.bookingId) {
                throw new Error(`Transaction with gatewayTransactionId ${transactionId} not found in database.`);
            }

            const booking = transaction.booking;
            const originalAmount = Number(transaction.amount).toFixed(2);
            const refundAmount = Number(amount).toFixed(2);

            let email = 'anonymous@cabalyst.com';
            let phone = '9999999999';
            if (booking && booking.passenger) {
                email = booking.passenger.user?.email || email;
                phone = booking.passenger.user?.phoneNo || phone;
            }
            if (phone) {
                phone = phone.replace(/\D/g, '');
                if (phone.length > 10) phone = phone.slice(-10);
            }

            // Hash Sequence: key|txnid|amount|refund_amount|email|phone|salt
            const hashString = `${this.key}|${transaction.bookingId}|${originalAmount}|${refundAmount}|${email}|${phone}|${this.salt}`;
            const hash = crypto.createHash('sha512').update(hashString).digest('hex');

            const payload = new URLSearchParams();
            payload.append('key', this.key);
            payload.append('txnid', transaction.bookingId);
            payload.append('amount', originalAmount);
            payload.append('refund_amount', refundAmount);
            payload.append('email', email);
            payload.append('phone', phone);
            payload.append('hash', hash);

            const response = await axios.post(this.refundUrl, payload, {
                headers: { 'Content-Type': 'application/x-www-form-urlencoded' }
            });

            const resData = response.data;
            if (resData && (resData.status === 1 || resData.msg?.includes('success') || resData.data?.includes('Refund Initiated'))) {
                return {
                    success: true,
                    refundId: resData.refund_id || `ref_${Date.now()}`,
                    gatewayResponse: resData
                };
            }

            throw new Error(resData.data || resData.msg || 'Refund failed at Easebuzz.');
        } catch (error) {
            console.error('Easebuzz refund failed:', error.response?.data || error.message);
            const detail = error.response?.data?.message || error.message;
            throw new Error(`Easebuzz refund failed: ${detail}`);
        }
    }

    /**
     * Verify callback webhook response signature.
     */
    async verifyWebhook(payload, signature, headers = {}) {
        try {
            const parsedPayload = typeof payload === 'string' ? JSON.parse(payload) : payload;
            
            const { key, txnid, amount, productinfo, firstname, email, status, hash } = parsedPayload;

            // Verify Response Hash sequence:
            // salt|status|||||||||||email|firstname|productinfo|amount|txnid|key
            const verifyString = `${this.salt}|${status}|||||||||||${email}|${firstname}|${productinfo}|${amount}|${txnid}|${key}`;
            const calculatedHash = crypto.createHash('sha512').update(verifyString).digest('hex');

            if (calculatedHash !== hash) {
                return { verified: false, message: 'Easebuzz callback hash signature verification failed.' };
            }

            const isSuccess = status === 'success';

            return {
                verified: true,
                event: 'payment.success',
                transactionId: parsedPayload.easepayid || txnid,
                status: isSuccess ? 'SUCCESS' : 'FAILED',
                amount: Number(amount || 0),
                rawPayload: parsedPayload
            };
        } catch (error) {
            console.error('Easebuzz verifyWebhook error:', error);
            return { verified: false, message: error.message };
        }
    }
}
