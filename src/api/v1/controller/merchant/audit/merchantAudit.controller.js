import responseHelper from '../../../helper/response.helper.js';
import {
    getMerchantAuditLogByIdHelper,
    listMerchantAuditLogsHelper,
} from '../../../helper/merchant/audit/merchantAudit.helper.js';
import { merchantAuditLogNotFoundMessage } from '../../../constants/merchantPortalMessage.constant.js';

export const listMerchantAuditLogs = async (req, res) => {
    try {
        const result = await listMerchantAuditLogsHelper(req.query, req.merchantId || null);

        if (!result.status) {
            return responseHelper.badRequest(res, result.message);
        }

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        console.error('merchant audit list controller error:', error);
        return responseHelper.unknownError(res, error.message);
    }
};

export const getMerchantAuditLogById = async (req, res) => {
    try {
        const { id } = req.params;
        if (!id) {
            return responseHelper.badRequest(res, merchantAuditLogNotFoundMessage);
        }

        const result = await getMerchantAuditLogByIdHelper(id, req.merchantId || null);

        if (!result.status) {
            if (result.message === merchantAuditLogNotFoundMessage) {
                return responseHelper.notFound(res, result.message);
            }

            return responseHelper.badRequest(res, result.message);
        }

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        console.error('merchant audit detail controller error:', error);
        return responseHelper.unknownError(res, error.message);
    }
};
