import responseHelper from '../../../helper/response.helper.js';
import {
    getPaymentsOverviewHelper,
    getPaymentsTransactionsHelper,
} from '../../../helper/merchant/payments/merchantPayments.helper.js';
import * as merchantPaymentService from '../../../services/payment/merchantPayment.service.js';
import * as paymentService from '../../../services/payment/payment.service.js';

export const getPaymentsOverview = async (req, res) => {
    try {
        const result = await getPaymentsOverviewHelper(req.merchantId, req.query);
        if (!result.status) return responseHelper.badRequest(res, result.message);
        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        console.error('getPaymentsOverview error:', error);
        return responseHelper.unknownError(res, error.message);
    }
};

export const getPaymentsTransactions = async (req, res) => {
    try {
        const result = await getPaymentsTransactionsHelper(req.merchantId, req.query);
        if (!result.status) return responseHelper.badRequest(res, result.message);
        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        console.error('getPaymentsTransactions error:', error);
        return responseHelper.unknownError(res, error.message);
    }
};

export const exportPayments = async (req, res) => {
    try {
        // Fetch all transactions without limit constraints for CSV generation
        const result = await getPaymentsTransactionsHelper(req.merchantId, { ...req.query, limit: 100000 });
        if (!result.status) return responseHelper.badRequest(res, result.message);
        return responseHelper.success(res, 'Export data fetched successfully', result.data.transactions);
    } catch (error) {
        console.error('exportPayments error:', error);
        return responseHelper.unknownError(res, error.message);
    }
};

export const getActiveGateways = async (req, res) => {
    try {
        const result = await merchantPaymentService.getActivePaymentGateways();
        if (!result.status) return responseHelper.badRequest(res, result.message);
        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        console.error('getActiveGateways controller error:', error);
        return responseHelper.unknownError(res, error.message);
    }
};

export const getGatewaySchema = async (req, res) => {
    try {
        const { id } = req.params;
        const result = await merchantPaymentService.getGatewaySchema(id);
        if (!result.status) return responseHelper.badRequest(res, result.message);
        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        console.error('getGatewaySchema controller error:', error);
        return responseHelper.unknownError(res, error.message);
    }
};

export const testGatewayConnection = async (req, res) => {
    try {
        const { gatewayCode, credentials } = req.body;
        if (!gatewayCode || !credentials) {
            return responseHelper.badRequest(res, 'Gateway code and credentials are required.');
        }
        const result = await merchantPaymentService.testConnection(gatewayCode, credentials);
        if (!result.status) return responseHelper.badRequest(res, result.message);
        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        console.error('testGatewayConnection controller error:', error);
        return responseHelper.unknownError(res, error.message);
    }
};

export const saveGatewayConfig = async (req, res) => {
    try {
        const { gatewayId, credentials } = req.body;
        if (!gatewayId || !credentials) {
            return responseHelper.badRequest(res, 'Gateway ID and credentials are required.');
        }
        const result = await merchantPaymentService.saveMerchantPaymentConfig(req.merchantId, gatewayId, credentials);
        if (!result.status) return responseHelper.badRequest(res, result.message);
        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        console.error('saveGatewayConfig controller error:', error);
        return responseHelper.unknownError(res, error.message);
    }
};

export const getGatewayConfig = async (req, res) => {
    try {
        const result = await merchantPaymentService.getMerchantPaymentConfig(req.merchantId);
        if (!result.status) return responseHelper.badRequest(res, result.message);
        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        console.error('getGatewayConfig controller error:', error);
        return responseHelper.unknownError(res, error.message);
    }
};

export const refundTransaction = async (req, res) => {
    try {
        const { id } = req.params; // Transaction ID
        const { amount, reason } = req.body;
        if (!amount) {
            return responseHelper.badRequest(res, 'Refund amount is required.');
        }
        const result = await paymentService.refundPayment(req.merchantId, id, amount, reason);
        if (!result.status) return responseHelper.badRequest(res, result.message);
        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        console.error('refundTransaction controller error:', error);
        return responseHelper.unknownError(res, error.message);
    }
};

