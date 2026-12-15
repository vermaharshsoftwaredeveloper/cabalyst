import express from 'express';
import {
  getLeadConfig,
  getPublicCities,
  sendLeadOtp,
  submitLead,
} from '../../../controller/public/lead/publicLead.controller.js';

const router = express.Router();

// Public website enquiry endpoints (no auth required)
router.get('/config', getLeadConfig);
router.get('/config/:merchantId', getLeadConfig);
router.get('/cities', getPublicCities);
router.post('/send-otp', sendLeadOtp);
router.post('/submit', submitLead);

export default router;

