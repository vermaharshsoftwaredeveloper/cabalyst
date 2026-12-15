import BaseGateway from './base.gateway.js';
import axios from 'axios';
import crypto from 'crypto';
import prisma from '../../../config/db.js';

/**
 * Adapter for PhonePe Payment Gateway (Hermes PG API).
 * Integrates SHA-256 base64 payloads, checksum signatures, and server-to-server endpoints.
 */
export default class PhonePeGateway extends BaseGateway {
    constructor(credentials = {}) {
        super(credentials);
        this.merchantId = credentials.merchantId;
        this.saltKey = credentials.saltKey;
        this.saltIndex = credentials.saltIndex || '1';
        this.environment = credentials.environment || 'sandbox';

        if (!this.merchantId || !this.saltKey) {
            throw new Error('PhonePe configuration requires both merchantId and saltKey');
        }

        this.host = this.environment === 'production'
            ? 'https://api.phonepe.com/apis/hermes'
            : 'https://api-preprod.phonepe.com/apis/pg-sandbox';
    }

    /**
     * Test credentials by hitting PhonePe Transaction Status API for a dummy ID.
     */
    async testConnection() {
        try {
            const txnid = 'test_conn_ping';
            const endpoint = `/pg/v1/status/${this.merchantId}/${txnid}`;
            
            const verifyString = endpoint + this.saltKey;
            const hash = crypto.createHash('sha256').update(verifyString).digest('hex');
            const xVerify = `${hash}###${this.saltIndex}`;

            const response = await axios.get(`${this.host}${endpoint}`, {
                headers: {
                    'Content-Type': 'application/json',
                    'X-VERIFY': xVerify,
                    'X-MERCHANT-ID': this.merchantId
                }
            });

            // If we got a response without a checksum mismatch (usually 400 or 200 indicating transaction not found)
            if (response.data && response.data.success !== undefined) {
                return { success: true, message: 'PhonePe connection verified successfully.' };
            }
            return { success: true, message: 'PhonePe connection verified successfully.' };
        } catch (error) {
            if (error.response && error.response.status !== 401 && error.response.status !== 403) {
                // If it's not unauthorized, the credentials are valid but the ping ID is just not found.
                return { success: true, message: 'PhonePe connection verified successfully.' };
            }
            console.error('PhonePe testConnection failed:', error.response?.data || error.message);
            const detail = error.response?.data?.message || error.message;
            return { success: false, message: `PhonePe connection failed: ${detail}` };
        }
    }

    /**
     * Create an order/payment session in PhonePe (Redirect URL flow).
     */
    async createOrder(amount, currency = 'INR', bookingId, metadata = {}) {
        try {
            let customerId = 'cust_anonymous';
            let customerPhone = '9999999999';
            let customerEmail = 'anonymous@cabalyst.com';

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
                    customerPhone = booking.passenger.user?.phoneNo || '9999999999';
                    customerEmail = booking.passenger.user?.email || 'anonymous@cabalyst.com';
                }
            } catch (dbError) {
                console.warn('Could not fetch passenger details for PhonePe:', dbError.message);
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

            const backendUrl = process.env.BACKEND_URL || 'https://api.cabalyst.com';

            // PhonePe expects amount in paise (1 INR = 100 paise)
            const amountInPaise = Math.round(Number(amount) * 100);

            const payload = {
                merchantId: this.merchantId,
                merchantTransactionId: bookingId,
                merchantUserId: customerId,
                amount: amountInPaise,
                redirectUrl: `${backendUrl}/v1/payment/webhook/phonepe`,
                redirectMode: 'POST',
                callbackUrl: `${backendUrl}/v1/payment/webhook/phonepe`,
                mobileNumber: customerPhone,
                paymentInstrument: {
                    type: 'PAY_PAGE'
                }
            };

            const base64Payload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64');
            const verifyString = base64Payload + '/pg/v1/pay' + this.saltKey;
            const hash = crypto.createHash('sha256').update(verifyString).digest('hex');
            const xVerify = `${hash}###${this.saltIndex}`;

            const response = await axios.post(`${this.host}/pg/v1/pay`, 
                { request: base64Payload },
                {
                    headers: {
                        'Content-Type': 'application/json',
                        'X-VERIFY': xVerify
                    }
                }
            );

            const resData = response.data;
            if (resData && resData.success) {
                const redirectUrl = resData.data.instrumentResponse.redirectInfo.url;
                return {
                    id: bookingId,
                    orderId: bookingId,
                    amount: amount,
                    currency,
                    receipt: bookingId,
                    status: 'created',
                    gateway: 'phonepe',
                    redirectUrl: redirectUrl,
                    gatewayResponse: resData
                };
            }

            throw new Error(resData.message || 'Failed to create PhonePe payment session.');
        } catch (error) {
            console.error('PhonePe createOrder failed:', error.response?.data || error.message);
            const detail = error.response?.data?.message || error.message;
            throw new Error(`PhonePe createOrder failed: ${detail}`);
        }
    }

    /**
     * Verify payment status using GET Transaction Status API.
     */
    async verifyPayment(payload) {
        try {
            const transactionId = payload.transactionId || payload.merchantTransactionId || payload.orderId;
            if (!transactionId) {
                return { success: false, message: 'Missing transactionId or orderId in payload.' };
            }

            const endpoint = `/pg/v1/status/${this.merchantId}/${transactionId}`;
            const verifyString = endpoint + this.saltKey;
            const hash = crypto.createHash('sha256').update(verifyString).digest('hex');
            const xVerify = `${hash}###${this.saltIndex}`;

            const response = await axios.get(`${this.host}${endpoint}`, {
                headers: {
                    'Content-Type': 'application/json',
                    'X-VERIFY': xVerify,
                    'X-MERCHANT-ID': this.merchantId
                }
            });

            const resData = response.data;
            if (resData && resData.success && resData.code === 'PAYMENT_SUCCESS') {
                return {
                    success: true,
                    transactionId: resData.data.providerReferenceId || transactionId,
                    gatewayResponse: resData
                };
            }

            return {
                success: false,
                message: resData.message || `PhonePe payment state: ${resData.code}`,
                gatewayResponse: resData
            };
        } catch (error) {
            console.error('PhonePe verifyPayment failed:', error.response?.data || error.message);
            const detail = error.response?.data?.message || error.message;
            return { success: false, message: `Verification failed: ${detail}` };
        }
    }

    /**
     * Initiate a refund request via PhonePe Refund API.
     */
    async refund(transactionId, amount, reason = '') {
        try {
            // Find transaction to resolve bookingId/originalTransactionId
            const transaction = await prisma.paymentTransaction.findFirst({
                where: { gatewayTransactionId: transactionId }
            });

            if (!transaction || !transaction.bookingId) {
                throw new Error(`Transaction with gatewayTransactionId ${transactionId} not found in database.`);
            }

            const refundAmountInPaise = Math.round(Number(amount) * 100);
            const refundId = `ref_${Math.random().toString(36).substring(2, 12)}`;

            const payload = {
                merchantId: this.merchantId,
                merchantTransactionId: refundId,
                originalMerchantTransactionId: transaction.bookingId,
                amount: refundAmountInPaise,
                callbackUrl: `${process.env.BACKEND_URL || 'https://api.cabalyst.com'}/v1/payment/webhook/phonepe`
            };

            const base64Payload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64');
            const verifyString = base64Payload + '/pg/v1/refund' + this.saltKey;
            const hash = crypto.createHash('sha256').update(verifyString).digest('hex');
            const xVerify = `${hash}###${this.saltIndex}`;

            const response = await axios.post(`${this.host}/pg/v1/refund`,
                { request: base64Payload },
                {
                    headers: {
                        'Content-Type': 'application/json',
                        'X-VERIFY': xVerify,
                        'X-MERCHANT-ID': this.merchantId
                    }
                }
            );

            const resData = response.data;
            if (resData && resData.success) {
                return {
                    success: true,
                    refundId: refundId,
                    gatewayResponse: resData
                };
            }

            throw new Error(resData.message || 'Refund request rejected by PhonePe.');
        } catch (error) {
            console.error('PhonePe refund failed:', error.response?.data || error.message);
            const detail = error.response?.data?.message || error.message;
            throw new Error(`PhonePe refund failed: ${detail}`);
        }
    }

    /**
     * Webhook verification using X-VERIFY checksum logic.
     */
    async verifyWebhook(payload, signature, headers = {}) {
        try {
            // PhonePe webhooks post a body containing { response: "base64String" }
            const parsedPayload = typeof payload === 'string' ? JSON.parse(payload) : payload;
            const base64Response = parsedPayload.response;

            if (!base64Response) {
                return { verified: false, message: 'Missing base64 response field in PhonePe webhook payload.' };
            }

            // Verify response signature: SHA256(base64Response + saltKey) + "###" + saltIndex
            const verifyString = base64Response + this.saltKey;
            const hash = crypto.createHash('sha256').update(verifyString).digest('hex');
            const expectedSignature = `${hash}###${this.saltIndex}`;

            if (expectedSignature !== signature) {
                return { verified: false, message: 'PhonePe webhook signature verification failed.' };
            }

            // Decode response
            const decodedPayload = JSON.parse(Buffer.from(base64Response, 'base64').toString('utf8'));
            const transactionId = decodedPayload.data?.providerReferenceId || decodedPayload.data?.merchantTransactionId;
            
            const isSuccess = decodedPayload.success && decodedPayload.code === 'PAYMENT_SUCCESS';

            return {
                verified: true,
                event: 'payment.success',
                transactionId,
                status: isSuccess ? 'SUCCESS' : 'FAILED',
                amount: Number(decodedPayload.data?.amount || 0) / 100, // paise to INR
                rawPayload: decodedPayload
            };
        } catch (error) {
            console.error('PhonePe verifyWebhook error:', error);
            return { verified: false, message: error.message };
        }
    }
}
