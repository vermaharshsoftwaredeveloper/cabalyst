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
  changePricingStatus,
  createPricing,
  deletePricing,
  getAllPricing,
  getPricingCatalog,
  getPricingDetails,
  getPricingHistory,
  getPricingHistoryDetails,
  getPricingTemplate,
  restorePricing,
  updatePricing,
  getRentalPackages,
} from '../../../controller/merchant/pricing/pricing.controller.js';

const router = express.Router();
const merchantPricingGate = [
  authMiddleware,
  requireActiveAccount(),
  resolveMerchantContext({ requireContext: true }),
  requireMerchantWebAccess(),
  requireMerchantAdmin(['MERCHANT_OWNER', 'MERCHANT_ADMIN']),
];

router.get('/rental-packages', ...merchantPricingGate, requireMerchantOperation('PRICING_RULES', 'read'), getRentalPackages);
router.get('/catalog', ...merchantPricingGate, requireMerchantOperation('PRICING_RULES', 'read'), getPricingCatalog);
router.get('/template', ...merchantPricingGate, requireMerchantOperation('PRICING_RULES', 'read'), getPricingTemplate);
router.get('/list', ...merchantPricingGate, requireMerchantOperation('PRICING_RULES', 'read'), getAllPricing);
router.get('/details/:id', ...merchantPricingGate, requireMerchantOperation('PRICING_RULES', 'read'), getPricingDetails);
router.post('/create', ...merchantPricingGate, requireMerchantOperation('PRICING_RULES', 'create'), createPricing);
router.put('/update/:id', ...merchantPricingGate, requireMerchantOperation('PRICING_RULES', 'update'), updatePricing);
router.patch('/status/:id', ...merchantPricingGate, requireMerchantOperation('PRICING_RULES', 'update'), changePricingStatus);
router.delete('/delete/:id', ...merchantPricingGate, requireMerchantOperation('PRICING_RULES', 'delete'), deletePricing);
router.get('/history/:pricingRuleId', ...merchantPricingGate, requireMerchantOperation('PRICING_RULES', 'read'), getPricingHistory);
router.get('/history/details/:historyId', ...merchantPricingGate, requireMerchantOperation('PRICING_RULES', 'read'), getPricingHistoryDetails);
router.post('/restore/:historyId', ...merchantPricingGate, requireMerchantOperation('PRICING_RULES', 'update'), restorePricing);

export default router;
