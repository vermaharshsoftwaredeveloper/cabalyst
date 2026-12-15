import express from 'express';
import { resolveMerchantContext } from '../../../middlewares/merchant.middleware.js';
import {
    createEnquiry,
    getEnquiries,
} from '../../../controller/user/enquiry/enquiry.controller.js';

const router = express.Router();

const merchantContextGate = [
    resolveMerchantContext({ requireContext: true }),
];

router.post('/', ...merchantContextGate, createEnquiry);
router.get('/', ...merchantContextGate, getEnquiries);

export default router;
