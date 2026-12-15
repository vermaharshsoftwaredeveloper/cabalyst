import express from 'express';
import {
  getPublicTourPackages,
  getPublicTourPackageStates,
  getPublicTourPackageDetail,
  submitPackageEnquiry,
} from '../../../controller/public/tourPackage/publicTourPackage.controller.js';

const router = express.Router({ mergeParams: true });

router.get('/states', getPublicTourPackageStates);
router.post('/enquiry', submitPackageEnquiry);
router.post('/:packageId/enquiry', submitPackageEnquiry);
router.get('/all', getPublicTourPackages);
router.get('/', getPublicTourPackages);
router.get('/:id', getPublicTourPackageDetail);

export default router;

