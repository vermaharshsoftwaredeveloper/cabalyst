import RazorpayGateway from './gateways/razorpay.gateway.js';
import PayUMoneyGateway from './gateways/payumoney.gateway.js';
import PhonePeGateway from './gateways/phonepe.gateway.js';
import CashfreeGateway from './gateways/cashfree.gateway.js';
import EasebuzzGateway from './gateways/easebuzz.gateway.js';

const GATEWAY_REGISTRY = {
    razorpay: RazorpayGateway,
    payumoney: PayUMoneyGateway,
    phonepe: PhonePeGateway,
    cashfree: CashfreeGateway,
    easebuzz: EasebuzzGateway,
};

export default class PaymentFactory {
    /**
     * Resolves the gateway class for the given code and instantiates it with credentials.
     * @param {string} code - The code of the gateway (e.g. 'razorpay')
     * @param {Object} credentials - The decrypted credentials of the gateway
     * @returns {BaseGateway} An instance of a concrete gateway adapter
     */
    static getGateway(code, credentials = {}) {
        if (!code) {
            throw new Error('Payment gateway code is required.');
        }

        const normalizedCode = code.toLowerCase().trim();
        const GatewayClass = GATEWAY_REGISTRY[normalizedCode];

        if (!GatewayClass) {
            throw new Error(`Payment gateway '${code}' is not supported by the platform.`);
        }

        return new GatewayClass(credentials);
    }
}
export { GATEWAY_REGISTRY };
