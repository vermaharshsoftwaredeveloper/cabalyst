import responseHelper from '../../helper/response.helper.js';
import { handleWebhook } from '../../services/payment/payment.service.js';

/**
 * Handle incoming webhook notifications from payment gateways.
 */
export const processWebhook = async (req, res) => {
    try {
        const { gatewayCode } = req.params;
        
        // Extract gateway-specific signature header
        let signature = '';
        if (gatewayCode === 'razorpay') {
            signature = req.headers['x-razorpay-signature'];
        } else if (gatewayCode === 'cashfree') {
            signature = req.headers['x-webhook-signature'];
        } else if (gatewayCode === 'payumoney' || gatewayCode === 'easebuzz') {
            signature = req.body?.hash || req.query?.hash || '';
        } else if (gatewayCode === 'phonepe') {
            signature = req.headers['x-verify'] || req.headers['X-VERIFY'] || '';
        } else {
            signature = req.headers['x-payment-signature'] || req.headers['signature'] || '';
        }

        // Pass rawBody if available, otherwise fallback to req.body
        const payload = req.rawBody ? req.rawBody.toString('utf8') : req.body;

        const result = await handleWebhook(gatewayCode, payload, signature, req.headers);
        
        // Gateways expect a 200 OK status code response
        if (!result.status) {
            console.warn(`Webhook processed with warning/ignored [Gateway: ${gatewayCode}]: ${result.message}`);
            return responseHelper.success(res, result.message, { processed: false });
        }
        
        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        console.error('processWebhook controller error:', error);
        return responseHelper.unknownError(res, error.message);
    }
};
