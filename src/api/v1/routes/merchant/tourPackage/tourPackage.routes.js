import express from 'express';
import authMiddleware from '../../../middlewares/auth.middleware.js';
import { requireActiveAccount } from '../../../middlewares/permission.middleware.js';
import {
  resolveMerchantContext,
  requireMerchantAdmin,
  requireMerchantWebAccess,
} from '../../../middlewares/merchant.middleware.js';
import {
  getTourPackages,
  createTourPackage,
  getTourPackageStates,
  getTourPackageDetail,
  updateTourPackage,
  updateTourPackageStatus,
  deleteTourPackage,
  getPackageEnquiries,
  getPackageEnquiryDetail,
  updatePackageEnquiryStatus,
} from '../../../controller/merchant/tourPackage/tourPackage.controller.js';

const router = express.Router();

router.use(
  authMiddleware,
  requireActiveAccount(),
  requireMerchantAdmin(['MERCHANT_OWNER', 'MERCHANT_ADMIN', 'MERCHANT_STAFF']),
  resolveMerchantContext({ requireContext: true }),
  requireMerchantWebAccess(),
);

router.get('/states', getTourPackageStates);

// Package enquiries (placed before /:id)
router.get('/enquiries/all', getPackageEnquiries);
router.get('/enquiries', getPackageEnquiries);
router.get('/enquiries/:id', getPackageEnquiryDetail);
router.patch('/enquiries/:id/status', updatePackageEnquiryStatus);

router.get('/all', getTourPackages);
router.get('/', getTourPackages);
router.post('/', createTourPackage);
router.get('/:id', getTourPackageDetail);
router.put('/:id', updateTourPackage);
router.patch('/:id', updateTourPackage);
router.patch('/:id/status', updateTourPackageStatus);
router.delete('/:id', deleteTourPackage);

export default router;

