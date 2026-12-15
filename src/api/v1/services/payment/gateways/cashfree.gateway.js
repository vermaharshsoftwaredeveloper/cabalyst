import BaseGateway from './base.gateway.js';
import axios from 'axios';
import crypto from 'crypto';
import prisma from '../../../config/db.js';

/**
 * Adapter for Cashfree Payment Gateway (Production & Sandbox Integration).
 * Communicates directly with Cashfree PG REST API v3.
 */
export default class CashfreeGateway extends BaseGateway {
    constructor(credentials = {}) {
        super(credentials);
        this.appId = credentials.appId;
        this.secretKey = credentials.secretKey;
        // Check environment parameter, default to sandbox unless explicitly set to production
        this.environment = credentials.environment || 'sandbox';

        if (!this.appId || !this.secretKey) {
            throw new Error('Cashfree configuration requires both appId and secretKey');
        }

        const baseUrl = this.environment === 'production'
            ? 'https://api.cashfree.com/pg'
            : 'https://sandbox.cashfree.com/pg';

        this.client = axios.create({
            baseURL: baseUrl,
            headers: {
                'x-api-version': '2023-08-01',
                'x-client-id': this.appId,
                'x-client-secret': this.secretKey,
                'Content-Type': 'application/json',
            },
        });
    }

    /**
     * Test connection to Cashfree by sending a request to get a non-existent order.
     * 404 means auth was successful but order was not found.
     */
    async testConnection() {
        try {
            await this.client.get('/orders/ping_test_connection');
            return { success: true, message: 'Cashfree connection verified successfully.' };
        } catch (error) {
            if (error.response && error.response.status === 404) {
                return { success: true, message: 'Cashfree connection verified successfully.' };
            }
            console.error('Cashfree testConnection failed:', error.response?.data || error.message);
            const detail = error.response?.data?.message || error.message;
            return { success: false, message: `Cashfree connection failed: ${detail}` };
        }
    }

    /**
     * Create an order/payment session in Cashfree.
     */
    async createOrder(amount, currency = 'INR', bookingId, metadata = {}) {
        try {
            // Fetch passenger details from booking if possible
            let customerId = metadata?.savedPaymentMethod?.gatewayCustomerId
                || metadata?.gatewayCustomerId
                || (metadata?.userId ? `cust_${metadata.userId.replace(/-/g, '').slice(0, 30)}` : 'cust_anonymous');
            let customerEmail = 'anonymous@cabalyst.com';
            let customerPhone = '9999999999';
            let customerName = 'Guest User';

            try {
                if (bookingId && bookingId.startsWith('WALLET_')) {
                    const resolvedUserId = metadata?.userId || (bookingId.split('_')[1] || null);
                    if (resolvedUserId) {
                        const user = await prisma.user.findFirst({
                            where: {
                                OR: [
                                    { uid: resolvedUserId },
                                    { uid: { startsWith: resolvedUserId } }
                                ]
                            }
                        });
                        if (user) {
                            customerId = metadata?.savedPaymentMethod?.gatewayCustomerId
                                || metadata?.gatewayCustomerId
                                || `cust_${user.uid.replace(/-/g, '').slice(0, 30)}`;
                            customerEmail = user.email || `cust_${customerId}@cabalyst.com`;
                            customerPhone = user.phoneNo || '9999999999';
                            customerName = user.fullName || 'Passenger';
                        }
                    }
                } else {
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
                        const uid = booking.passenger.user?.uid || booking.passenger.passengerId;
                        customerId = metadata?.savedPaymentMethod?.gatewayCustomerId
                            || metadata?.gatewayCustomerId
                            || (uid ? `cust_${uid.replace(/-/g, '').slice(0, 30)}` : customerId);
                        customerEmail = booking.passenger.user?.email || `cust_${customerId}@cabalyst.com`;
                        customerPhone = booking.passenger.user?.phoneNo || '9999999999';
                        customerName = `${booking.passenger.firstName} ${booking.passenger.lastName || ''}`.trim() || booking.passenger.user?.fullName || 'Passenger';
                    }
                }
            } catch (dbError) {
                console.warn('Could not fetch passenger details for Cashfree order:', dbError.message);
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

            // Generate guaranteed unique order_id for Cashfree (max 45 chars, alphanumeric + _ -)
            const cleanBase = String(bookingId || 'ORDER').replace(/[^a-zA-Z0-9_-]/g, '');
            const suffix = `_${Date.now().toString().slice(-6)}_${Math.floor(100 + Math.random() * 900)}`;
            const safeOrderId = `${cleanBase.slice(0, 45 - suffix.length)}${suffix}`;

            const payload = {
                order_amount: Math.round((Number(amount) + Number.EPSILON) * 100) / 100,
                order_currency: currency || 'INR',
                order_id: safeOrderId,
                customer_details: {
                    customer_id: customerId,
                    customer_phone: customerPhone,
                    customer_email: customerEmail,
                    customer_name: customerName,
                },
                order_meta: {
                    notify_url: `${process.env.BACKEND_URL || 'https://api.cabalyst.com'}/v1/payment/webhook/cashfree`
                },
                order_note: `Payment for booking ${bookingId}`
            };

            const response = await this.client.post('/orders', payload);

            return {
                id: response.data.order_id,
                orderId: response.data.order_id,
                paymentSessionId: response.data.payment_session_id,
                cfOrderId: response.data.cf_order_id,
                orderStatus: response.data.order_status,
                ...response.data
            };
        } catch (error) {
            // Auto-recovery: If Cashfree returns order_already_exists, retry with another unique attempt suffix
            if (error.response?.data?.code === 'order_already_exists' || error.response?.data?.message?.includes('already present')) {
                try {
                    const cleanBase = String(bookingId || 'ORDER').replace(/[^a-zA-Z0-9_-]/g, '');
                    const retrySuffix = `_${Date.now().toString().slice(-7)}_${Math.floor(1000 + Math.random() * 9000)}`;
                    const retryOrderId = `${cleanBase.slice(0, 45 - retrySuffix.length)}${retrySuffix}`;
                    payload.order_id = retryOrderId;
                    const retryRes = await this.client.post('/orders', payload);
                    return {
                        id: retryRes.data.order_id,
                        orderId: retryRes.data.order_id,
                        paymentSessionId: retryRes.data.payment_session_id,
                        cfOrderId: retryRes.data.cf_order_id,
                        orderStatus: retryRes.data.order_status,
                        ...retryRes.data
                    };
                } catch (retryErr) {
                    console.error('Cashfree createOrder auto-retry failed:', retryErr.response?.data || retryErr.message);
                }
            }
            console.error('Cashfree createOrder failed:', error.response?.data || error.message);
            const detail = error.response?.data?.message || error.message;
            throw new Error(`Cashfree createOrder failed: ${detail}`);
        }
    }

    /**
     * Verify payment status using Cashfree Get Order API.
     */
    async verifyPayment(payload) {
        try {
            const orderId = payload.orderId || payload.order_id || payload.cf_order_id || payload.transactionId;
            if (!orderId) {
                return { success: false, message: 'Missing orderId parameter for verification.' };
            }

            const response = await this.client.get(`/orders/${orderId}`);
            const orderData = response.data;

            if (orderData.order_status === 'PAID') {
                // Fetch payments to get a valid gateway reference transaction ID
                let transactionId = orderId;
                try {
                    const paymentsResponse = await this.client.get(`/orders/${orderId}/payments`);
                    if (Array.isArray(paymentsResponse.data) && paymentsResponse.data.length > 0) {
                        const successPayment = paymentsResponse.data.find(p => p.payment_status === 'SUCCESS') || paymentsResponse.data[0];
                        transactionId = successPayment.cf_payment_id || successPayment.payment_gateway_details?.gateway_payment_id || transactionId;
                    }
                } catch (payError) {
                    console.warn('Could not fetch Cashfree payments list:', payError.message);
                }

                return {
                    success: true,
                    transactionId,
                    gatewayResponse: orderData
                };
            } else {
                return {
                    success: false,
                    message: `Payment status is ${orderData.order_status}`,
                    gatewayResponse: orderData
                };
            }
        } catch (error) {
            console.error('Cashfree verifyPayment failed:', error.response?.data || error.message);
            const detail = error.response?.data?.message || error.message;
            return { success: false, message: `Verification failed: ${detail}` };
        }
    }

    /**
     * Process a refund for a transaction.
     */
    async refund(transactionId, amount, reason = '') {
        try {
            // Find transaction to resolve bookingId/order_id
            const transaction = await prisma.paymentTransaction.findFirst({
                where: { gatewayTransactionId: transactionId }
            });

            if (!transaction || !transaction.bookingId) {
                throw new Error(`Transaction with gatewayTransactionId ${transactionId} not found in database.`);
            }

            const orderId = transaction.bookingId;
            const refundId = `ref_${Math.random().toString(36).substring(2, 12)}`;

            const payload = {
                refund_amount: Number(amount),
                refund_id: refundId,
                refund_note: reason || 'Refund for booking cancelation',
                refund_speed: 'STANDARD'
            };

            const response = await this.client.post(`/orders/${orderId}/refunds`, payload, {
                headers: {
                    'x-idempotency-key': crypto.randomUUID()
                }
            });

            return {
                success: true,
                refundId: response.data.refund_id,
                gatewayResponse: response.data
            };
        } catch (error) {
            console.error('Cashfree refund failed:', error.response?.data || error.message);
            const detail = error.response?.data?.message || error.message;
            throw new Error(`Cashfree refund failed: ${detail}`);
        }
    }

    /**
     * Verify and parse webhook events.
     */
    async verifyWebhook(payload, signature, headers = {}) {
        try {
            if (!signature) {
                return { verified: false, message: 'Missing x-webhook-signature header.' };
            }

            const timestamp = headers['x-webhook-timestamp'];
            if (!timestamp) {
                return { verified: false, message: 'Missing x-webhook-timestamp header.' };
            }

            const rawBody = typeof payload === 'string' ? payload : JSON.stringify(payload);
            const parsedPayload = typeof payload === 'string' ? JSON.parse(payload) : payload;

            const signStr = timestamp + rawBody;
            const expectedSignature = crypto
                .createHmac('sha256', this.secretKey)
                .update(signStr)
                .digest('base64');

            if (expectedSignature !== signature) {
                return { verified: false, message: 'Cashfree webhook signature verification failed.' };
            }

            const event = parsedPayload.type || parsedPayload.event;
            const data = parsedPayload.data || {};

            let status = 'PENDING';
            let transactionId = null;
            let amount = 0;

            if (data.payment) {
                const rawTxId = data.payment.cf_payment_id || data.payment.payment_id;
                transactionId = rawTxId ? String(rawTxId) : null;
                amount = Number(data.payment.payment_amount || 0);

                if (data.payment.payment_status === 'SUCCESS') {
                    status = 'SUCCESS';
                } else if (data.payment.payment_status === 'FAILED') {
                    status = 'FAILED';
                }
            } else if (data.order) {
                amount = Number(data.order.order_amount || 0);
            } else if (parsedPayload.txStatus) {
                // Cashfree V2 fallback
                transactionId = parsedPayload.referenceId ? String(parsedPayload.referenceId) : null;
                amount = Number(parsedPayload.orderAmount || 0);
                if (parsedPayload.txStatus === 'SUCCESS') status = 'SUCCESS';
                else if (parsedPayload.txStatus === 'FAILED') status = 'FAILED';
            }

            return {
                verified: true,
                event,
                transactionId,
                status,
                amount,
                rawPayload: parsedPayload
            };
        } catch (error) {
            console.error('Cashfree verifyWebhook error:', error);
            return { verified: false, message: error.message };
        }
    }

    /**
     * Get saved instruments for a customer from Cashfree Token Vault.
     * @param {string} customerId
     * @returns {Promise<Array>}
     */
    async getSavedInstruments(customerId, instrumentType = 'card') {
        try {
            if (!customerId) return [];
            const response = await this.client.get(`/customers/${customerId}/instruments`, {
                params: { instrument_type: instrumentType }
            });
            return Array.isArray(response.data) ? response.data : [];
        } catch (error) {
            if (error.response?.status === 404 || error.response?.status === 400) {
                return [];
            }
            console.warn('Cashfree getSavedInstruments notice:', error.response?.data?.message || error.message);
            return [];
        }
    }

    /**
     * Get all payment attempts and method details for an order from Cashfree.
     * @param {string} orderId
     * @returns {Promise<Array>}
     */
    async getOrderPayments(orderId) {
        try {
            if (!orderId) return [];
            const cleanOrderId = String(orderId).trim();
            const response = await this.client.get(`/orders/${cleanOrderId}/payments`);
            return Array.isArray(response.data) ? response.data : [];
        } catch (error) {
            console.error('Cashfree getOrderPayments error:', error.response?.data || error.message);
            return [];
        }
    }

    /**
     * Delete a saved instrument for a customer from Cashfree Token Vault.
     * @param {string} customerId
     * @param {string} instrumentId
     * @returns {Promise<{success: boolean, message: string}>}
     */
    async deleteSavedInstrument(customerId, instrumentId) {
        try {
            if (!customerId || !instrumentId) {
                throw new Error('customerId and instrumentId are required to delete instrument.');
            }
            const response = await this.client.delete(`/customers/${customerId}/instruments/${instrumentId}`);
            return {
                success: true,
                message: 'Instrument deleted successfully from Cashfree.',
                data: response.data
            };
        } catch (error) {
            console.error('Cashfree deleteSavedInstrument error:', error.response?.data || error.message);
            const detail = error.response?.data?.message || error.message;
            return {
                success: false,
                message: `Failed to delete instrument from Cashfree: ${detail}`
            };
        }
    }

    /**
     * Create a setup authorization session for saving a payment instrument via Cashfree SDK.
     * @param {Object} customer
     * @param {string} setupId
     * @returns {Promise<Object>}
     */
    async createSetupOrder(customer, setupId) {
        try {
            const cleanPhone = (customer.phoneNo || '9999999999').replace(/\D/g, '').slice(-10) || '9999999999';
            const cleanCustomerId = (customer.customerId || customer.userId || 'cust_user').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 45);
            const safeOrderId = setupId && setupId.length > 45 ? setupId.slice(0, 45) : setupId;

            const payload = {
                order_amount: 1.00,
                order_currency: 'INR',
                order_id: safeOrderId,
                customer_details: {
                    customer_id: cleanCustomerId,
                    customer_phone: cleanPhone,
                    customer_email: customer.email || `cust_${cleanCustomerId}@rideswift.com`,
                    customer_name: customer.fullName || 'Passenger'
                },
                order_meta: {
                    notify_url: `${process.env.BACKEND_URL || 'https://api.cabalyst.com'}/v1/payment/webhook/cashfree`,
                    payment_methods: 'cc,dc,upi'
                },
                order_note: `Card/UPI setup authorization for ${cleanCustomerId}`
            };

            const response = await this.client.post('/orders', payload);
            return {
                orderId: response.data.order_id,
                paymentSessionId: response.data.payment_session_id,
                cfOrderId: response.data.cf_order_id,
                customerId: cleanCustomerId,
                orderStatus: response.data.order_status,
                ...response.data
            };
        } catch (error) {
            console.error('Cashfree createSetupOrder failed:', error.response?.data || error.message);
            const detail = error.response?.data?.message || error.message;
            throw new Error(`Cashfree createSetupOrder failed: ${detail}`);
        }
    }

    /**
     * S2S Direct Order Pay Session:
     * Directly charges a tokenized card (with CVV) or saved UPI handle without opening Cashfree Drop UI.
     * @param {string} paymentSessionId
     * @param {Object} details
     * @returns {Promise<Object>}
     */
    async payOrderSession(paymentSessionId, details = {}) {
        try {
            const { savedPaymentMethod, cvv } = details;
            if (!paymentSessionId) {
                throw new Error('paymentSessionId is required for S2S order session payment.');
            }

            const isCard = savedPaymentMethod?.type === 'CARD' || Boolean(savedPaymentMethod?.gatewayTokenId);
            const isUpi = savedPaymentMethod?.type === 'UPI' || Boolean(savedPaymentMethod?.upiId);

            let instrumentId = savedPaymentMethod?.gatewayTokenId;
            const customerId = savedPaymentMethod?.gatewayCustomerId;

            // Auto-resolve real Token Vault instrument_id if token is currently an Order ID (SETUP_..., ORDER_..., WALLET_...)
            if (isCard && customerId && (!instrumentId || instrumentId.startsWith('SETUP_') || instrumentId.startsWith('ORDER_') || instrumentId.startsWith('WALLET_'))) {
                try {
                    const instruments = await this.getSavedInstruments(customerId, 'card');
                    const matched = Array.isArray(instruments) && instruments.length > 0
                        ? (savedPaymentMethod.cardLast4
                            ? instruments.find(i => i.instrument_details?.card?.card_number?.endsWith(savedPaymentMethod.cardLast4)) || instruments[0]
                            : instruments[0])
                        : null;

                    if (matched?.instrument_id) {
                        instrumentId = matched.instrument_id;
                        if (savedPaymentMethod.id) {
                            prisma.savedPaymentMethod.update({
                                where: { id: savedPaymentMethod.id },
                                data: { gatewayTokenId: instrumentId }
                            }).catch(err => console.warn('[payOrderSession] Could not update gatewayTokenId in DB:', err.message));
                        }
                    }
                } catch (resErr) {
                    console.warn('[payOrderSession] Could not auto-resolve Token Vault instrument_id:', resErr.message);
                }
            }

            if (isCard && (!instrumentId || instrumentId.startsWith('ORDER_') || instrumentId.startsWith('SETUP_') || instrumentId.startsWith('WALLET_'))) {
                return {
                    success: false,
                    isS2S: false,
                    message: 'Payment method is not registered as a tokenized instrument in Cashfree Token Vault. Falling back to Drop-in SDK.',
                };
            }

            let paymentMethodPayload = null;

            if (isCard && instrumentId) {
                paymentMethodPayload = {
                    card: {
                        channel: 'link',
                        instrument_id: instrumentId,
                        ...(cvv ? { card_cvv: String(cvv) } : {})
                    }
                };
            } else if (isUpi && savedPaymentMethod?.upiId) {
                paymentMethodPayload = {
                    upi: {
                        channel: 'collect',
                        upi_id: savedPaymentMethod.upiId
                    }
                };
            } else {
                throw new Error('Unsupported saved payment method for S2S order pay.');
            }

            const response = await this.client.post('/orders/sessions', {
                payment_session_id: paymentSessionId,
                payment_method: paymentMethodPayload
            });

            const data = response.data || {};
            const redirectUrl = data.data?.url || data.url || null;

            return {
                success: true,
                isS2S: true,
                cfPaymentId: data.cf_payment_id || null,
                paymentMethod: data.payment_method || (isCard ? 'CARD' : 'UPI'),
                channel: data.channel || (isCard ? 'link' : 'collect'),
                action: data.action || (isCard ? 'custom_redirect' : 'collect'),
                paymentUrl: redirectUrl,
                paymentStatus: data.payment_status || 'PENDING',
                gatewayResponse: data
            };
        } catch (error) {
            console.error('Cashfree payOrderSession failed:', error.response?.data || error.message);
            const detail = error.response?.data?.message || error.message;
            return {
                success: false,
                isS2S: true,
                message: `Cashfree S2S payment failed: ${detail}`,
                error: error.response?.data || error.message
            };
        }
    }
}