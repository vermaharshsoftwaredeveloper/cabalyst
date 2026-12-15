import responseHelper from '../../../helper/response.helper.js';
import {
    getAdminSettingsHelper,
    updateAdminSettingsHelper,
} from '../../../helper/admin/setting/adminSetting.helper.js';

const { success, badRequest, unknownError } = responseHelper;

export const getAdminSettings = async (req, res) => {
    try {
        const result = await getAdminSettingsHelper();

        if (!result.status) {
            return badRequest(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error('getAdminSettings controller error:', error);
        return unknownError(res, error.message);
    }
};

export const updateAdminSettings = async (req, res) => {
    try {
        const result = await updateAdminSettingsHelper(
            req.body,
            req.user || req.userId || null
        );

        if (!result.status) {
            return badRequest(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error('updateAdminSettings controller error:', error);
        return unknownError(res, error.message);
    }
};
