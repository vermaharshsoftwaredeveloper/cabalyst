import {
    badRequest,
    created,
    forbidden,
    notFound,
    success,
    unknownError,
} from '../../../helper/response.helper.js';
import {
    getAdminPlatformSettingAccessDetail,
    getAdminPlatformSettingAccessList,
    revokeAdminPlatformSettingAccess,
    upsertAdminPlatformSettingAccess,
} from '../../../helper/admin/setting/platformSettingAccess.helper.js';
import {
    platformSettingAccessDeniedMessage,
    platformSettingAccessNotFoundMessage,
} from '../../../constants/adminMessage.constant.js';

const sendResult = (res, result, successStatus = success) =>
    result.status ? successStatus(res, result.message, result.data) : badRequest(res, result.message, result.data);

export async function listPlatformSettingAccess(req, res) {
    try {
        const result = await getAdminPlatformSettingAccessList(req.user);

        if (!result.status) {
            if (result.message === platformSettingAccessDeniedMessage) {
                return forbidden(res, result.message);
            }

            return badRequest(res, result.message, result.data);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        return unknownError(res, error);
    }
}

export async function getPlatformSettingAccess(req, res) {
    try {
        const result = await getAdminPlatformSettingAccessDetail(req.params.adminId, req.user);

        if (!result.status) {
            if (result.message === platformSettingAccessDeniedMessage) {
                return forbidden(res, result.message);
            }

            if (result.message === platformSettingAccessNotFoundMessage) {
                return notFound(res, result.message);
            }

            return badRequest(res, result.message, result.data);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        return unknownError(res, error);
    }
}

export async function assignPlatformSettingAccess(req, res) {
    try {
        const result = await upsertAdminPlatformSettingAccess(req.user, req.body);

        if (!result.status) {
            if (result.message === platformSettingAccessDeniedMessage) {
                return forbidden(res, result.message);
            }

            return badRequest(res, result.message, result.data);
        }

        return created(res, result.message, result.data);
    } catch (error) {
        return unknownError(res, error);
    }
}

export async function revokePlatformSettingAccess(req, res) {
    try {
        const result = await revokeAdminPlatformSettingAccess(req.user, {
            adminId: req.params.adminId,
        });

        if (!result.status) {
            if (result.message === platformSettingAccessDeniedMessage) {
                return forbidden(res, result.message);
            }

            if (result.message === platformSettingAccessNotFoundMessage) {
                return notFound(res, result.message);
            }

            return badRequest(res, result.message, result.data);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        return unknownError(res, error);
    }
}
