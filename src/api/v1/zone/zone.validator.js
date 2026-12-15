import { body, query, param } from 'express-validator';

export const createZoneRules = [
    body('cityId').notEmpty().withMessage('cityId is required'),
    body('name').notEmpty().withMessage('Zone name is required'),
    body('basePrice').optional().isNumeric().withMessage('basePrice must be a number'),
    body('surgeMultiplier').optional().isNumeric().withMessage('surgeMultiplier must be a number'),
    body('coordinates')
        .isArray({ min: 3 })
        .withMessage('Coordinates must be an array of at least 3 points (lat, lng)')
        .custom((coords) => {
            for (let pt of coords) {
                if (typeof pt.lat !== 'number' || typeof pt.lng !== 'number') {
                    throw new Error(
                        'Each coordinate point must have numeric lat and lng properties',
                    );
                }
            }
            return true;
        }),
];

export const getZonesRules = [
    query('cityId').notEmpty().withMessage('cityId is required in query'),
    query('page').optional().isInt({ min: 1 }).withMessage('page must be a positive integer'),
    query('limit').optional().isInt({ min: 1 }).withMessage('limit must be a positive integer'),
    query('search').optional().isString().withMessage('search must be a string'),
];

export const deleteZoneRules = [
    param('zoneId').notEmpty().withMessage('zoneId param is required'),
    query('cityId').notEmpty().withMessage('cityId is required in query'),
];
