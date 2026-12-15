import express from 'express';
import { processWebhook } from '../../controller/common/paymentWebhook.controller.js';

const router = express.Router();

// POST /v1/payment/webhook/:gatewayCode
router.post('/:gatewayCode', processWebhook);

export default router;
