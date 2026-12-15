import express from 'express';
import * as ZoneController from './zone.controller.js';
import { createZoneRules, getZonesRules, deleteZoneRules } from './zone.validator.js';
import { validateRequest } from './validate.middleware.js';

const router = express.Router();

router.get('/', getZonesRules, validateRequest, ZoneController.getMyZones);
router.delete('/:zoneId', deleteZoneRules, validateRequest, ZoneController.deleteZone);
router.post('/', createZoneRules, validateRequest, ZoneController.createZone);

export default router;
