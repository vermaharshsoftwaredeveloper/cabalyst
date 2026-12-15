import BaseGateway from './base.gateway.js';
import axios from 'axios';
import crypto from 'crypto';
import prisma from '../../../config/db.js';

/**
 * Adapter for Razorpay Payment Gateway.
 * Communicates directly with Razorpay REST API using basic authorization.
 */
export default class RazorpayGateway extends BaseGateway {
    constructor(credentials = {}) {
        super(credentials);
        this.keyId = typeof credentials.keyId === 'string' ? credentials.keyId.trim() : credentials.keyId;
        this.keySecret = typeof credentials.keySecret === 'string' ? credentials.keySecret.trim() : credentials.keySecret;
        this.webhookSecret = typeof credentials.webhookSecret === 'string' ? credentials.webhookSecret.trim() : credentials.webhookSecret;

        if (!this.keyId || !this.keySecret) {
            throw new Error('Razorpay configuration requires both keyId and keySecret');
        }

        // Basic authentication header: Base64(keyId:keySecret)
        const authHeaderString = Buffer.from(`${this.keyId}:${this.keySecret}`).toString('base64');
        this.client = axios.create({
            baseURL: 'https://api.razorpay.com/v1',
            headers: {
                Authorization: `Basic ${authHeaderString}`,
                'Content-Type': 'application/json',
            },
        });
    }

    /**
     * Test connection to Razorpay by retrieving orders with count=1.
     * @returns {Promise<{success: boolean, message: string}>}
     */
    async testConnection() {
        try {
            await this.client.get('/orders?count=1');
            return { success: true, message: 'Razorpay connection verified successfully.' };
        } catch (error) {
            console.error('Razorpay testConnection failed:', error.response?.data || error.message);
            const detail = error.response?.data?.error?.description || error.message;
            return { success: false, message: `Razorpay connection failed: ${detail}` };
        }
    }

    /**
     * Create an order in Razorpay.
     * @param {number} amount - Amount in INR (will be converted to paise)
     * @param {string} currency - 'INR'
     * @param {string} bookingId - Local booking displayId or bookingId
     * @param {Object} metadata - Additional metadata
     * @returns {Promise<Object>} Razorpay Order Object
     */
    async createOrder(amount, currency = 'INR', bookingId, metadata = {}) {
        try {
            // Razorpay expects amount in paise (e.g. 10 INR = 1000 paise)
            const amountInPaise = Math.round(Number(amount) * 100);
            const customerId = metadata?.customer_id
                || metadata?.customerId
                || metadata?.savedPaymentMethod?.gatewayCustomerId
                || metadata?.gatewayCustomerId
                || null;

            // Clean notes: only include clean bookkeeping scalars, avoid dumping customer_id / nested objects
            const cleanNotes = {
                merchantId: metadata?.merchantId ? String(metadata.merchantId) : undefined,
                bookingId: bookingId ? String(bookingId) : (metadata?.bookingId ? String(metadata.bookingId) : undefined),
                userId: metadata?.userId ? String(metadata.userId) : undefined,
            };

            const payload = {
                amount: amountInPaise,
                currency: currency || 'INR',
                receipt: bookingId ? String(bookingId).substring(0, 40) : undefined,
                ...(customerId ? { customer_id: customerId } : {}),
                notes: cleanNotes,
            };

            const response = await this.client.post('/orders', payload);
            if (response.data && customerId) {
                response.data.customer_id = customerId;
                response.data.customerId = customerId;
            }
            return response.data;
        } catch (error) {
            console.error('Razorpay createOrder failed:', error.response?.data || error.message);
            const detail = error.response?.data?.error?.description || error.message;
            throw new Error(`Razorpay createOrder failed: ${detail}`);
        }
    }

    /**
     * Verify payment status using HMAC SHA256.
     * @param {Object} payload - { razorpay_order_id, razorpay_payment_id, razorpay_signature }
     * @returns {Promise<{success: boolean, transactionId: string, gatewayResponse: Object}>}
     */
    async verifyPayment(payload) {
        try {
            const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = payload;
            if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
                return { success: false, message: 'Missing Razorpay signature verification parameters.' };
            }

            const text = `${razorpay_order_id}|${razorpay_payment_id}`;
            const generatedSignature = crypto
                .createHmac('sha256', this.keySecret)
                .update(text)
                .digest('hex');

            if (generatedSignature !== razorpay_signature) {
                return { success: false, message: 'Razorpay signature verification failed.' };
            }

            return {
                success: true,
                transactionId: razorpay_payment_id,
                gatewayResponse: payload,
            };
        } catch (error) {
            console.error('Razorpay verifyPayment failed:', error);
            return { success: false, message: `Verification error: ${error.message}` };
        }
    }

    /**
     * Initiate refund.
     * @param {string} transactionId - Razorpay Payment ID
     * @param {number} amount - Refund amount in INR
     * @param {string} reason - Refund reason
     * @returns {Promise<{success: boolean, refundId: string, gatewayResponse: Object}>}
     */
    async refund(transactionId, amount, reason = '') {
        try {
            const amountInPaise = Math.round(Number(amount) * 100);
            const response = await this.client.post(`/payments/${transactionId}/refund`, {
                amount: amountInPaise,
                notes: { reason },
            });
            return {
                success: true,
                refundId: response.data.id,
                gatewayResponse: response.data,
            };
        } catch (error) {
            console.error('Razorpay refund failed:', error.response?.data || error.message);
            const detail = error.response?.data?.error?.description || error.message;
            throw new Error(`Razorpay refund failed: ${detail}`);
        }
    }

    /**
     * Verify and process webhook payload.
     * @param {Object|string} payload - Webhook payload (raw body ideally)
     * @param {string} signature - x-razorpay-signature header
     * @param {Object} headers - All request headers
     * @returns {Promise<{verified: boolean, event: string, transactionId: string, status: string, amount: number, rawPayload: Object}>}
     */
    async verifyWebhook(payload, signature, headers = {}) {
        try {
            const candidateSecrets = [
                this.webhookSecret,
                this.keySecret,
                process.env.RAZORPAY_WEBHOOK_SECRET,
            ].filter(Boolean);

            if (candidateSecrets.length === 0) {
                return { verified: false, message: 'Webhook secret is not configured' };
            }

            const payloadString = typeof payload === 'string' ? payload : JSON.stringify(payload);
            const parsedPayload = typeof payload === 'string' ? JSON.parse(payload) : payload;

            let isVerified = false;
            for (const secret of candidateSecrets) {
                const expectedSignature = crypto
                    .createHmac('sha256', secret)
                    .update(payloadString)
                    .digest('hex');

                if (expectedSignature === signature) {
                    isVerified = true;
                    break;
                }
            }

            if (!isVerified) {
                return { verified: false, message: 'Webhook signature verification failed.' };
            }

            const event = parsedPayload.event;
            let status = 'PENDING';
            let transactionId = null;
            let amount = 0;

            const paymentEntity = parsedPayload.payload?.payment?.entity;
            const orderEntity = parsedPayload.payload?.order?.entity;
            if (paymentEntity) {
                transactionId = paymentEntity.id;
                amount = Number(paymentEntity.amount) / 100;
            } else if (orderEntity) {
                transactionId = orderEntity.id;
                amount = Number(orderEntity.amount_paid || orderEntity.amount || 0) / 100;
            }

            if (event === 'payment.captured' || event === 'order.paid' || event === 'payment.authorized') {
                status = 'SUCCESS';
            } else if (event === 'payment.failed') {
                status = 'FAILED';
            }

            return {
                verified: true,
                event,
                transactionId,
                status,
                amount,
                rawPayload: parsedPayload,
            };
        } catch (error) {
            console.error('Razorpay verifyWebhook error:', error);
            return { verified: false, message: error.message };
        }
    }

    /**
     * Create or retrieve a customer in Razorpay.
     * @param {Object} customerData - { name, email, contact, fail_existing: 0 }
     * @returns {Promise<Object>}
     */
    async createCustomer(customerData = {}) {
        const cleanContact = (customerData.contact || customerData.phoneNo || '9999999999').replace(/\D/g, '').slice(-10) || '9999999999';
        try {
            const payload = {
                name: customerData.name || customerData.fullName || 'Passenger',
                email: customerData.email || `cust_${Date.now()}@rideswift.com`,
                contact: cleanContact,
                fail_existing: '0',
                notes: customerData.notes || {}
            };
            const response = await this.client.post('/customers', payload);
            return response.data;
        } catch (error) {
            console.error('Razorpay createCustomer error:', error.response?.data || error.message);
            const detail = error.response?.data?.error?.description || error.message;

            // Fallback: If customer already exists, fetch their existing record from Razorpay directly
            if (String(detail).toLowerCase().includes('already exists')) {
                try {
                    const listResponse = await this.client.get('/customers?count=100');
                    const existing = listResponse.data?.items?.find((c) =>
                        (c.contact && c.contact.replace(/\D/g, '').slice(-10) === cleanContact) ||
                        (customerData.email && c.email === customerData.email)
                    );
                    if (existing) {
                        return existing;
                    }
                } catch (fallbackErr) {
                    console.error('Failed to fallback fetch existing Razorpay customer:', fallbackErr.message);
                }
            }

            throw new Error(`Razorpay createCustomer failed: ${detail}`);
        }
    }

    /**
     * Fetch payment details by payment ID.
     * @param {string} paymentId
     * @returns {Promise<Object|null>}
     */
    async getPaymentDetails(paymentId) {
        try {
            if (!paymentId) return null;
            const cleanId = String(paymentId).trim();
            const response = await this.client.get(`/payments/${cleanId}`);
            return response.data || null;
        } catch (error) {
            console.error('Razorpay getPaymentDetails error:', error.response?.data || error.message);
            return null;
        }
    }

    /**
     * Fetch all saved tokens for a customer from Razorpay.
     * @param {string} customerId
     * @returns {Promise<Array>} List of token entities
     */
    async getCustomerTokens(customerId) {
        try {
            if (!customerId) return [];
            const response = await this.client.get(`/customers/${customerId}/tokens`);
            return response.data?.items || [];
        } catch (error) {
            if (error.response?.status === 404) {
                return [];
            }
            console.error('Razorpay getCustomerTokens error:', error.response?.data || error.message);
            throw new Error(`Failed to fetch Razorpay customer tokens: ${error.response?.data?.error?.description || error.message}`);
        }
    }

    /**
     * Delete a saved token for a customer from Razorpay.
     * @param {string} customerId
     * @param {string} tokenId
     * @returns {Promise<{success: boolean, message: string}>}
     */
    async deleteToken(customerId, tokenId) {
        try {
            if (!customerId || !tokenId) {
                throw new Error('customerId and tokenId are required to delete token.');
            }
            const response = await this.client.delete(`/customers/${customerId}/tokens/${tokenId}`);
            return {
                success: true,
                message: 'Token deleted successfully from Razorpay.',
                data: response.data
            };
        } catch (error) {
            console.error('Razorpay deleteToken error:', error.response?.data || error.message);
            const detail = error.response?.data?.error?.description || error.message;
            return {
                success: false,
                message: `Failed to delete token from Razorpay: ${detail}`
            };
        }
    }

    /**
     * S2S Direct Order Pay Session for Razorpay:
     * Directly charges a saved tokenized card or instrument via /payments/create/json
     * @param {string} orderId - Razorpay order ID (e.g. order_xxx)
     * @param {Object} details - { savedPaymentMethod, cvv, amount, customerInfo }
     * @returns {Promise<Object>}
     */
    async payOrderSession(orderId, details = {}) {
        try {
            const { savedPaymentMethod, cvv, amount, customerInfo } = details;
            if (!orderId) {
                throw new Error('orderId is required for S2S order session payment.');
            }

            const customerId = savedPaymentMethod?.gatewayCustomerId || customerInfo?.customerId || null;
            let token = savedPaymentMethod?.gatewayTokenId || null;

            // If token starts with pay_ (a Payment ID), try to look up real token or card ID
            if (token && token.startsWith('pay_')) {
                if (customerId) {
                    try {
                        const tokens = await this.getCustomerTokens(customerId);
                        if (Array.isArray(tokens) && tokens.length > 0) {
                            const matched = savedPaymentMethod.cardLast4
                                ? tokens.find(t => t.card?.last4 === savedPaymentMethod.cardLast4) || tokens[0]
                                : tokens[0];
                            if (matched?.id || matched?.token) {
                                token = matched.id || matched.token;
                                if (savedPaymentMethod.id) {
                                    prisma.savedPaymentMethod.update({
                                        where: { id: savedPaymentMethod.id },
                                        data: { gatewayTokenId: token }
                                    }).catch(() => null);
                                }
                            }
                        }
                    } catch (_) {}
                }

                if (token.startsWith('pay_')) {
                    try {
                        const pDetail = await this.getPaymentDetails(token);
                        const cardId = pDetail?.card_id || pDetail?.card?.id;
                        const tokenId = pDetail?.token_id;
                        if (tokenId || cardId) {
                            token = tokenId || cardId;
                            if (savedPaymentMethod.id) {
                                prisma.savedPaymentMethod.update({
                                    where: { id: savedPaymentMethod.id },
                                    data: { gatewayTokenId: token }
                                }).catch(() => null);
                            }
                        }
                    } catch (_) {}
                }
            }

            if (!token || token.startsWith('pay_')) {
                return {
                    success: false,
                    isS2S: false,
                    message: 'Payment method is not registered as a tokenized instrument in Razorpay. Falling back to SDK.',
                };
            }

            const amountInPaise = Math.round(Number(amount || 0) * 100);
            let s2sData = null;
            let lastError = null;

            // Strategy A: Try Razorpay Recurring Payment API (standard server-side charge for saved token)
            try {
                const recurringPayload = {
                    email: customerInfo?.email || 'passenger@rideswift.com',
                    contact: customerInfo?.phoneNo ? customerInfo.phoneNo.replace(/\D/g, '').slice(-10) : '9999999999',
                    amount: amountInPaise,
                    currency: 'INR',
                    order_id: orderId,
                    customer_id: customerId,
                    token: token,
                    recurring: true,
                    description: 'Direct S2S Payment',
                };
                const recRes = await this.client.post('/payments/create/recurring', recurringPayload);
                if (recRes?.data) {
                    s2sData = recRes.data;
                }
            } catch (err) {
                lastError = err;
            }

            // Strategy B: If recurring API rejected or not supported, try Custom Checkout S2S JSON API
            if (!s2sData) {
                try {
                    const jsonPayload = {
                        amount: amountInPaise,
                        currency: 'INR',
                        order_id: orderId,
                        email: customerInfo?.email || 'passenger@rideswift.com',
                        contact: customerInfo?.phoneNo ? customerInfo.phoneNo.replace(/\D/g, '').slice(-10) : '9999999999',
                        method: 'card',
                        customer_id: customerId,
                        token: token,
                        ...(cvv ? { card: { cvv: String(cvv) } } : {})
                    };
                    const jsonRes = await this.client.post('/payments/create/json', jsonPayload);
                    if (jsonRes?.data) {
                        s2sData = jsonRes.data;
                    }
                } catch (err) {
                    lastError = err;
                }
            }

            if (!s2sData) {
                const detail = lastError?.response?.data?.error?.description || lastError?.message || 'Gateway S2S endpoint rejected the request';
                console.warn(`[Razorpay payOrderSession] S2S Direct payment failed (${detail}). Falling back to SDK drop-in.`);
                return {
                    success: false,
                    isS2S: false,
                    message: `Razorpay S2S payment failed: ${detail}`,
                    error: lastError?.response?.data || lastError?.message
                };
            }

            // Extract 3DS OTP Authentication URL
            const redirectObj = s2sData.next?.find(n => n.action === 'redirect');
            const redirectUrl = redirectObj?.url || s2sData.url || s2sData.payment_url || null;

            return {
                success: true,
                isS2S: true,
                cfPaymentId: s2sData.razorpay_payment_id || s2sData.id || null,
                paymentMethod: 'CARD',
                channel: 'link',
                action: 'custom_redirect',
                paymentUrl: redirectUrl,
                paymentStatus: s2sData.status || 'PENDING',
                gatewayResponse: s2sData
            };
        } catch (error) {
            console.warn('Razorpay payOrderSession notice:', error.response?.data || error.message);
            const detail = error.response?.data?.error?.description || error.message;
            return {
                success: false,
                isS2S: false,
                message: `Razorpay S2S payment failed: ${detail}`,
                error: error.response?.data || error.message
            };
        }
    }
}
