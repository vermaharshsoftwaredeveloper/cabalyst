import { validationResult } from 'express-validator';
import responseHelper from '../helper/response.helper.js';

export const validateRequest = (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
        const errorMessages = errors.array().map((err) => `${err.path}: ${err.msg}`);
        return responseHelper.badRequest(res, 'Validation Error', { errors: errorMessages });
    }
    next();
};
