import responseHelper from '../../../helper/response.helper.js';
import {
    getBillingsOverviewHelper,
    getInvoicesListHelper,
    exportInvoicesHelper,
} from '../../../helper/admin/billings/adminBillings.helper.js';
import { writeAdminAuditLog } from '../../../helper/admin/audit/adminAudit.helper.js';
import { generateSaaSInvoicePdf } from '../../../helper/common/pdf/saasInvoicePdf.helper.js';
import prisma from '../../../config/db.js';

export const getBillingsOverview = async (req, res) => {
    try {
        const result = await getBillingsOverviewHelper(req.query, req.userId || req.user || null);

        if (!result.status) {
            return responseHelper.badRequest(res, result.message, result.error?.message || result.error);
        }

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};

export const getInvoicesList = async (req, res) => {
    try {
        const result = await getInvoicesListHelper(req.query, req.userId || req.user || null);

        if (!result.status) {
            return responseHelper.badRequest(res, result.message, result.error?.message || result.error);
        }

        return responseHelper.sendResponse(res, 200, true, result.message, '', result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};

export const exportInvoices = async (req, res) => {
    try {
        const result = await exportInvoicesHelper(req.query, req.userId || req.user || null);

        if (!result.status) {
            return responseHelper.badRequest(res, result.message, result.error?.message || result.error);
        }

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};

export const downloadInvoice = async (req, res) => {
    try {
        const { id } = req.params;

        const invoice = await prisma.saaSInvoice.findUnique({
            where: { id },
            include: {
                merchant: true,
                plan: true
            }
        });

        if (!invoice) {
            return responseHelper.badRequest(res, 'Invoice not found');
        }

        await writeAdminAuditLog(prisma, {
            adminUser: req.userId || req.user,
            module: "BILLINGS",
            action: "DOWNLOAD_INVOICE",
            entityId: id,
            description: `Downloaded SaaS Invoice PDF: ${invoice.invoiceNumber}`
        });

        const pdfBuffer = await generateSaaSInvoicePdf(invoice);

        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `attachment; filename=Invoice-${invoice.invoiceNumber}.pdf`);
        return res.send(pdfBuffer);
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};
