import express from 'express';
import authMiddleware from '../../../middlewares/auth.middleware.js';
import { requireActiveAccount } from '../../../middlewares/permission.middleware.js';
import {
  resolveMerchantContext,
  requireMerchantAdmin,
  requireMerchantWebAccess,
} from '../../../middlewares/merchant.middleware.js';
import {
  getLeadFields,
  updateLeadFields,
  resetLeadFields,
  enableAllLeadFields,
  getAllLeads,
  getLeadDetail,
  updateLeadStatus,
  exportLeads,
} from '../../../controller/merchant/lead/merchantLead.controller.js';

const router = express.Router();

router.use(
  authMiddleware,
  requireActiveAccount(),
  requireMerchantAdmin(['MERCHANT_OWNER', 'MERCHANT_ADMIN', 'MERCHANT_STAFF']),
  resolveMerchantContext({ requireContext: true }),
  requireMerchantWebAccess(),
);

// Lead fields management
router.get('/fields', getLeadFields);
router.patch('/fields', updateLeadFields);
router.post('/fields/reset', resetLeadFields);
router.post('/fields/enable-all', enableAllLeadFields);

// Leads listing and management
router.get('/all', getAllLeads);
router.get('/', getAllLeads);
router.get('/export', exportLeads);
router.get('/:id', getLeadDetail);
router.patch('/:id/status', updateLeadStatus);

export default router;

