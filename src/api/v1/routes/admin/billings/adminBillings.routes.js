import express from 'express';
import {
    getBillingsOverview,
    getInvoicesList,
    exportInvoices,
    downloadInvoice
} from '../../../controller/admin/billings/adminBillings.controller.js';
import { requireModulePermission } from '../../../middlewares/routePermission.middleware.js';
import { rbacModules } from '../../../constants/rbac.constant.js';

const router = express.Router();

// Get Billings Overview Data
router.get('/overview', requireModulePermission(rbacModules.BILLINGS), getBillingsOverview);

// Get paginated list of invoices with filters
router.get('/invoices', requireModulePermission(rbacModules.BILLINGS), getInvoicesList);

// Export invoices report
router.get('/export', requireModulePermission(rbacModules.BILLINGS), exportInvoices);

// Download specific invoice
router.get('/invoices/:id/download', requireModulePermission(rbacModules.BILLINGS), downloadInvoice);

export default router;
