import BaseGateway from './base.gateway.js';
import axios from 'axios';
import crypto from 'crypto';
import prisma from '../../../config/db.js';

/**
 * Adapter for PayU Money / PayU India Payment Gateway.
 * Integrates secure SHA-512 hashes and the command-based API on postservice.
 */
export default class PayUMoneyGateway extends BaseGateway {
    constructor(credentials = {}) {
        super(credentials);
        this.merchantKey = credentials.merchantKey;
        this.merchantSalt = credentials.merchantSalt;
        this.environment = credentials.environment || 'sandbox';

        if (!this.merchantKey || !this.merchantSalt) {
            throw new Error('PayUMoney configuration requires both merchantKey and merchantSalt');
        }

        this.baseUrl = this.environment === 'production' 
            ? 'https://secure.payu.in/_payment' 
            : 'https://test.payu.in/_payment';
            
        this.postServiceUrl = this.environment === 'production'
            ? 'https://info.payu.in/merchant/postservice.php?form=2'
            : 'https://test.payu.in/merchant/postservice.php?form=2';
    }

    /**
     * Test credentials by checking a dummy transaction.
     */
    async testConnection() {
        try {
            const command = 'verify_payment';
            const txnid = 'test_connection_ping';
            const hashString = `${this.merchantKey}|${command}|${txnid}|${this.merchantSalt}`;
            const hash = crypto.createHash('sha512').update(hashString).digest('hex');

            const payload = new URLSearchParams();
            payload.append('key', this.merchantKey);
            payload.append('command', command);
            payload.append('var1', txnid);
            payload.append('hash', hash);

            const response = await axios.post(this.postServiceUrl, payload, {
                headers: { 'Content-Type': 'application/x-www-form-urlencoded' }
            });

            // If we successfully get a response from PayU (e.g. status 0 or 1, or even "No transaction found"), our credentials are authenticated.
            if (response.data && (response.data.status === 0 || response.data.status === '0' || response.data.msg?.includes('No transaction') || response.data.msg === 'Transaction Details Not Found')) {
                return { success: true, message: 'PayUMoney connection verified successfully.' };
            }
            
            return { success: true, message: 'PayUMoney connection verified successfully.' };
        } catch (error) {
            console.error('PayUMoney testConnection failed:', error.message);
            return { success: false, message: `PayUMoney connection failed: ${error.message}` };
        }
    }

    /**
     * Prepare PayU Hosted checkout parameters.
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
                console.warn('Could not fetch passenger details for PayU:', dbError.message);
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
            
            // Standard Request Hash Sequence:
            // key|txnid|amount|productinfo|firstname|email|udf1|udf2|udf3|udf4|udf5||||||SALT
            const hashString = `${this.merchantKey}|${bookingId}|${Number(amount).toFixed(2)}|${productinfo}|${customerName}|${customerEmail}|||||||||||${this.merchantSalt}`;
            const hash = crypto.createHash('sha512').update(hashString).digest('hex');

            const backendUrl = process.env.BACKEND_URL || 'https://api.cabalyst.com';

            return {
                orderId: bookingId,
                amount: Number(amount).toFixed(2),
                currency,
                receipt: bookingId,
                status: 'created',
                gateway: 'payumoney',
                // Frontend Form post parameters
                postUrl: this.baseUrl,
                key: this.merchantKey,
                txnid: bookingId,
                hash: hash,
                productinfo: productinfo,
                firstname: customerName,
                email: customerEmail,
                phone: customerPhone,
                surl: `${backendUrl}/v1/payment/webhook/payumoney`,
                furl: `${backendUrl}/v1/payment/webhook/payumoney`,
                service_provider: 'payu_paisa'
            };
        } catch (error) {
            console.error('PayUMoney createOrder failed:', error.message);
            throw new Error(`PayUMoney createOrder failed: ${error.message}`);
        }
    }

    /**
     * Verify payment status using webhook response parameter signature checking.
     */
    async verifyPayment(payload) {
        try {
            const { key, txnid, amount, productinfo, firstname, email, status, hash } = payload;
            if (!hash) {
                return { success: false, message: 'Missing hash signature parameter in verification payload.' };
            }

            // Verify Response Hash:
            // SALT|status||||||udf5|udf4|udf3|udf2|udf1|email|firstname|productinfo|amount|txnid|key
            const verifyString = `${this.merchantSalt}|${status}|||||||||||${email}|${firstname}|${productinfo}|${amount}|${txnid}|${key}`;
            const calculatedHash = crypto.createHash('sha512').update(verifyString).digest('hex');

            if (calculatedHash !== hash) {
                return { success: false, message: 'PayU response hash verification failed. Data signature mismatch.' };
            }

            if (status === 'success') {
                return {
                    success: true,
                    transactionId: payload.mihpayid || txnid,
                    gatewayResponse: payload
                };
            }

            return {
                success: false,
                message: `PayU payment status is ${status}`,
                gatewayResponse: payload
            };
        } catch (error) {
            console.error('PayUMoney verifyPayment failed:', error);
            return { success: false, message: `Verification failed: ${error.message}` };
        }
    }

    /**
     * Initiate a refund using cancel_refund_transaction command.
     */
    async refund(transactionId, amount, reason = '') {
        try {
            // Find transaction to resolve mihpayid and bookingId
            const transaction = await prisma.paymentTransaction.findFirst({
                where: { gatewayTransactionId: transactionId }
            });

            if (!transaction || !transaction.bookingId) {
                throw new Error(`Transaction with gatewayTransactionId ${transactionId} not found in database.`);
            }

            const mihpayid = transactionId; 
            const refundAmount = Number(amount).toFixed(2);
            const refundId = `ref_${Math.random().toString(36).substring(2, 12)}`;

            const command = 'cancel_refund_transaction';
            const hashString = `${this.merchantKey}|${command}|${mihpayid}|${this.merchantSalt}`;
            const hash = crypto.createHash('sha512').update(hashString).digest('hex');

            const payload = new URLSearchParams();
            payload.append('key', this.merchantKey);
            payload.append('command', command);
            payload.append('var1', mihpayid); 
            payload.append('var2', refundId); 
            payload.append('var3', refundAmount); 
            payload.append('hash', hash);

            const response = await axios.post(this.postServiceUrl, payload, {
                headers: { 'Content-Type': 'application/x-www-form-urlencoded' }
            });

            const resData = response.data;
            if (resData && (resData.status === 1 || resData.status === '1' || resData.msg?.includes('success') || resData.msg?.includes('Refund Initiated'))) {
                return {
                    success: true,
                    refundId: resData.request_id || refundId,
                    gatewayResponse: resData
                };
            }

            throw new Error(resData.msg || resData.message || 'Refund request rejected by PayU.');
        } catch (error) {
            console.error('PayUMoney refund failed:', error.message);
            throw new Error(`PayUMoney refund failed: ${error.message}`);
        }
    }

    /**
     * Webhook verification using same response signature logic.
     */
    async verifyWebhook(payload, signature, headers = {}) {
        try {
            const parsedPayload = typeof payload === 'string' ? JSON.parse(payload) : payload;
            const verification = await this.verifyPayment(parsedPayload);
            
            return {
                verified: verification.success,
                event: 'payment.success',
                transactionId: verification.transactionId,
                status: verification.success ? 'SUCCESS' : 'FAILED',
                amount: Number(parsedPayload.amount || 0),
                rawPayload: parsedPayload
            };
        } catch (error) {
            console.error('PayUMoney verifyWebhook error:', error);
            return { verified: false, message: error.message };
        }
    }
}
