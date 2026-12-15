import express from 'express';
import authMiddleware from '../../../middlewares/auth.middleware.js';
import { requireActiveAccount } from '../../../middlewares/permission.middleware.js';
import {
    resolveMerchantContext,
    requireMerchantAdmin,
    requireMerchantOperation,
    requireMerchantWebAccess,
} from '../../../middlewares/merchant.middleware.js';
import {
    createMerchantDocumentRule,
    deleteMerchantDocumentRule,
    getAllMerchantDocumentRules,
    getMerchantDocumentRuleDetails,
    updateMerchantDocumentRule,
    updateMerchantDocumentRuleStatus,
} from '../../../controller/merchant/documentRules/merchantDocumentRules.controller.js';

const router = express.Router();

const merchantAccess = [
    authMiddleware,
    requireActiveAccount(),
    requireMerchantAdmin(['MERCHANT_OWNER', 'MERCHANT_ADMIN', 'MERCHANT_STAFF']),
    resolveMerchantContext({ requireContext: true }),
    requireMerchantWebAccess(),
];

router.use(...merchantAccess);

router.get('/get-all', requireMerchantOperation('DOCUMENT_MANAGEMENT', 'read'), getAllMerchantDocumentRules);
router.post('/create', requireMerchantOperation('DOCUMENT_MANAGEMENT', 'create'), createMerchantDocumentRule);
router.get('/details', requireMerchantOperation('DOCUMENT_MANAGEMENT', 'read'), getMerchantDocumentRuleDetails);
router.put('/update', requireMerchantOperation('DOCUMENT_MANAGEMENT', 'update'), updateMerchantDocumentRule);
router.patch('/status', requireMerchantOperation('DOCUMENT_MANAGEMENT', 'update'), updateMerchantDocumentRuleStatus);
router.delete('/delete', requireMerchantOperation('DOCUMENT_MANAGEMENT', 'delete'), deleteMerchantDocumentRule);

export default router;
