import responseHelper from '../../../helper/response.helper.js';
import {
    getCashCollectionOverviewHelper,
    getDriverStatusListHelper,
    getEligibleDriversDropdownHelper,
    recordCashCollectionHelper,
    sendReminderHelper,
    findAllCollectionsHelper
} from '../../../helper/merchant/cashCollection/merchantCashCollection.helper.js';

/**
 * Get Dashboard Overview KPIs
 */
export const getOverviewKPIs = async (req, res) => {
    try {
        const result = await getCashCollectionOverviewHelper(req.merchantId);

        if (!result.status) {
            return responseHelper.badRequest(res, result.message);
        }

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        console.error('getOverviewKPIs controller error:', error);
        return responseHelper.unknownError(res, error);
    }
};

/**
 * Get Paginated Drivers Status List
 */
export const getDriversStatusList = async (req, res) => {
    try {
        const result = await getDriverStatusListHelper(req.merchantId, req.query);

        if (!result.status) {
            return responseHelper.badRequest(res, result.message);
        }

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        console.error('getDriversStatusList controller error:', error);
        return responseHelper.unknownError(res, error);
    }
};

/**
 * Get Dropdown for Eligible Drivers
 */
export const getEligibleDriversDropdown = async (req, res) => {
    try {
        const result = await getEligibleDriversDropdownHelper(req.merchantId, req.query);

        if (!result.status) {
            return responseHelper.badRequest(res, result.message);
        }

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        console.error('getEligibleDriversDropdown controller error:', error);
        return responseHelper.unknownError(res, error);
    }
};

/**
 * Record a Manual Cash Collection
 */
export const recordCashCollection = async (req, res) => {
    try {
        const adminUserId = req.user?.uid || null;
        const result = await recordCashCollectionHelper(req.merchantId, req.body, adminUserId);

        if (!result.status) {
            return responseHelper.badRequest(res, result.message);
        }

        return responseHelper.created(res, result.message, result.data);
    } catch (error) {
        console.error('recordCashCollection controller error:', error);
        return responseHelper.unknownError(res, error);
    }
};

/**
 * Send Cash Collection Reminder to Driver
 */
export const sendReminder = async (req, res) => {
    try {
        const { driverId } = req.params;
        const result = await sendReminderHelper(req.merchantId, driverId);

        if (!result.status) {
            return responseHelper.badRequest(res, result.message);
        }

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        console.error('sendReminder controller error:', error);
        return responseHelper.unknownError(res, error);
    }
};

/**
 * Get Paginated List of Collections
 */
export const getCollectionsList = async (req, res) => {
    try {
        const result = await findAllCollectionsHelper(req.merchantId, req.query);

        if (!result.status) {
            return responseHelper.badRequest(res, result.message);
        }

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        console.error('getCollectionsList controller error:', error);
        return responseHelper.unknownError(res, error);
    }
};
