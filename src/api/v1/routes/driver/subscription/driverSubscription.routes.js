import express from 'express';
import {
    getAvailable,
    purchase,
    getActive
} from '../../../controller/driver/subscription/driverSubscription.controller.js';

const router = express.Router();

router.get('/available', getAvailable);
router.post('/purchase', purchase);
router.get('/active', getActive);

export default router;
