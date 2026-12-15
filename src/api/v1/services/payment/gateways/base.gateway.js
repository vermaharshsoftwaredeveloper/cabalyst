/**
 * Base payment gateway class defining the contract for all payment providers.
 * All concrete gateways (Razorpay, PhonePe, etc.) must extend this class and override its methods.
 */
export default class BaseGateway {
    /**
     * @param {Object} credentials - Decrypted gateway-specific credentials
     */
    constructor(credentials = {}) {
        this.credentials = credentials;
    }

    /**
     * Test connection to the payment gateway to verify credentials.
     * @returns {Promise<{success: boolean, message: string}>}
     */
    async testConnection() {
        throw new Error('testConnection() not implemented');
    }

    /**
     * Create an order/payment session in the payment gateway.
     * @param {number} amount - Amount in standard currency units (e.g., INR)
     * @param {string} currency - Currency code (e.g., 'INR')
     * @param {string} bookingId - Local booking or order ID
     * @param {Object} metadata - Optional additional information
     * @returns {Promise<Object>} Created order details
     */
    async createOrder(amount, currency, bookingId, metadata = {}) {
        throw new Error('createOrder() not implemented');
    }

    /**
     * Verify payment status using the gateway payload/signature.
     * @param {Object} payload - Signature and details sent by frontend
     * @returns {Promise<{success: boolean, transactionId: string, gatewayResponse: Object}>}
     */
    async verifyPayment(payload) {
        throw new Error('verifyPayment() not implemented');
    }

    /**
     * Process a refund for a transaction.
     * @param {string} transactionId - Gateway transaction ID
     * @param {number} amount - Refund amount
     * @param {string} reason - Reason for refund
     * @returns {Promise<{success: boolean, refundId: string, gatewayResponse: Object}>}
     */
    async refund(transactionId, amount, reason = '') {
        throw new Error('refund() not implemented');
    }

    /**
     * Verify and parse webhook events.
     * @param {Object} payload - Webhook request body
     * @param {string} signature - Webhook signature header
     * @param {Object} headers - All request headers
     * @returns {Promise<{verified: boolean, event: string, transactionId: string, status: string, amount: number, rawPayload: Object}>}
     */
    async verifyWebhook(payload, signature, headers = {}) {
        throw new Error('verifyWebhook() not implemented');
    }
}
