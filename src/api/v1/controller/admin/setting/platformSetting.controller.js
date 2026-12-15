import {
    badRequest,
    created,
    forbidden,
    success,
    unknownError,
} from '../../../helper/response.helper.js';
import { platformSettingAccessDeniedMessage } from '../../../constants/adminMessage.constant.js';
import {
    addPlatformSetting as addPlatformSettingHelper,
    bulkUpdatePlatformSettings as bulkUpdatePlatformSettingsHelper,
    deletePlatformSetting as deletePlatformSettingHelper,
    getAllPlatformSettings as getAllPlatformSettingsHelper,
    getPlatformSetting as getPlatformSettingHelper,
    listPlatformSettingHistory as listPlatformSettingHistoryHelper,
    seedPlatformSettings as seedPlatformSettingsHelper,
    togglePlatformSetting as togglePlatformSettingHelper,
    updatePlatformSetting as updatePlatformSettingHelper,
} from '../../../helper/admin/setting/platformSetting.helper.js';

const sendResult = (res, result, successStatus = success) =>
    result.status ? successStatus(res, result.message, result.data) : badRequest(res, result.message, result.data);

export async function createPlatformSetting(req, res) {
    try {
        const result = await addPlatformSettingHelper(req);
        if (!result.status && result.message === platformSettingAccessDeniedMessage) {
            return forbidden(res, result.message);
        }
        return sendResult(res, result, created);
    } catch (error) {
        return unknownError(res, error);
    }
}

export async function updatePlatformSetting(req, res) {
    try {
        const result = await updatePlatformSettingHelper(req);
        if (!result.status && result.message === platformSettingAccessDeniedMessage) {
            return forbidden(res, result.message);
        }
        return sendResult(res, result);
    } catch (error) {
        return unknownError(res, error);
    }
}

export async function getPlatformSetting(req, res) {
    try {
        const result = await getPlatformSettingHelper(req);
        if (!result.status && result.message === platformSettingAccessDeniedMessage) {
            return forbidden(res, result.message);
        }
        return sendResult(res, result);
    } catch (error) {
        return unknownError(res, error);
    }
}

export async function listPlatformSettings(req, res) {
    try {
        const result = await getAllPlatformSettingsHelper(req);
        if (!result.status && result.message === platformSettingAccessDeniedMessage) {
            return forbidden(res, result.message);
        }
        return sendResult(res, result);
    } catch (error) {
        return unknownError(res, error);
    }
}

export async function deletePlatformSetting(req, res) {
    try {
        const result = await deletePlatformSettingHelper(req);
        if (!result.status && result.message === platformSettingAccessDeniedMessage) {
            return forbidden(res, result.message);
        }
        return sendResult(res, result);
    } catch (error) {
        return unknownError(res, error);
    }
}

export async function togglePlatformSetting(req, res) {
    try {
        const result = await togglePlatformSettingHelper(req);
        if (!result.status && result.message === platformSettingAccessDeniedMessage) {
            return forbidden(res, result.message);
        }
        return sendResult(res, result);
    } catch (error) {
        return unknownError(res, error);
    }
}

export async function bulkUpdatePlatformSettings(req, res) {
    try {
        const result = await bulkUpdatePlatformSettingsHelper(req);
        if (!result.status && result.message === platformSettingAccessDeniedMessage) {
            return forbidden(res, result.message);
        }
        return sendResult(res, result);
    } catch (error) {
        return unknownError(res, error);
    }
}

export async function getPlatformSettingHistory(req, res) {
    try {
        const result = await listPlatformSettingHistoryHelper(req);
        if (!result.status && result.message === platformSettingAccessDeniedMessage) {
            return forbidden(res, result.message);
        }
        return sendResult(res, result);
    } catch (error) {
        return unknownError(res, error);
    }
}

export async function seedPlatformSettings(req, res) {
    try {
        const result = await seedPlatformSettingsHelper(req);
        if (!result.status && result.message === platformSettingAccessDeniedMessage) {
            return forbidden(res, result.message);
        }
        return sendResult(res, result, created);
    } catch (error) {
        return unknownError(res, error);
    }
}
