import responseHelper from '../../../helper/response.helper.js';
import {
    getBillingOverviewHelper,
    getBillingInvoicesHelper,
    getBillingSettlementsHelper,
    getBillingInvoiceDetailsHelper,
    generateBillingInvoicePdfHelper
} from '../../../helper/merchant/billing/merchantBilling.helper.js';

export const getBillingOverview = async (req, res) => {
    try {
        const result = await getBillingOverviewHelper(req.merchantId, req.query);

        if (!result.status) {
            return responseHelper.badRequest(res, result.message);
        }

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        console.error('getBillingOverview controller error:', error);
        return responseHelper.unknownError(res, error.message);
    }
};

export const getBillingInvoices = async (req, res) => {
    try {
        const result = await getBillingInvoicesHelper(req.merchantId, req.query);

        if (!result.status) {
            return responseHelper.badRequest(res, result.message);
        }

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        console.error('getBillingInvoices controller error:', error);
        return responseHelper.unknownError(res, error.message);
    }
};

export const getBillingInvoiceDetails = async (req, res) => {
    try {
        const { invoiceId } = req.params;
        const result = await getBillingInvoiceDetailsHelper(req.merchantId, invoiceId);

        if (!result.status) {
            return responseHelper.badRequest(res, result.message);
        }

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        console.error('getBillingInvoiceDetails controller error:', error);
        return responseHelper.unknownError(res, error.message);
    }
};

export const downloadBillingInvoicePdf = async (req, res) => {
    try {
        const { invoiceId } = req.params;
        const result = await generateBillingInvoicePdfHelper(req.merchantId, invoiceId);

        if (!result.status) {
            return responseHelper.badRequest(res, result.message);
        }

        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `attachment; filename="Invoice-${invoiceId}.pdf"`);
        return res.send(result.data);
    } catch (error) {
        console.error('downloadBillingInvoicePdf controller error:', error);
        return responseHelper.unknownError(res, error.message);
    }
};

export const exportBillingInvoices = async (req, res) => {
    try {
        // Reuse list helper with a large limit
        const result = await getBillingInvoicesHelper(req.merchantId, { ...req.query, limit: 10000 });

        if (!result.status) {
            return responseHelper.badRequest(res, result.message);
        }

        // Return raw data items suitable for CSV conversion in frontend
        return responseHelper.success(res, "Invoices data for export fetched successfully", result.data.invoices);
    } catch (error) {
        console.error('exportBillingInvoices controller error:', error);
        return responseHelper.unknownError(res, error.message);
    }
};

export const getBillingSettlements = async (req, res) => {
    try {
        const result = await getBillingSettlementsHelper(req.merchantId, req.query);

        if (!result.status) {
            return responseHelper.badRequest(res, result.message);
        }

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        console.error('getBillingSettlements controller error:', error);
        return responseHelper.unknownError(res, error.message);
    }
};
