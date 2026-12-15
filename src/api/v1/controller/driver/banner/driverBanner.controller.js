import {
    getDriverBannersHelper,
    getDriverBannerDetailsHelper,
} from "../../../helper/driver/banner/driverBanner.helper.js";
import {
    success,
    badRequest,
    notFound,
    unknownError,
} from "../../../helper/response.helper.js";
import {
    driverBannerIdRequiredMessage,
    driverBannerNotFoundMessage,
} from "../../../constants/driverMessage.constant.js";

/**
 * GET /v1/driverBanner (or /list, /overview)
 * Fetch active promotional banners targeted for drivers
 */
export const getDriverBanners = async (req, res) => {
    try {
        const result = await getDriverBannersHelper(req.query, req.user, req.merchantId || null);

        if (!result.status) {
            if (result.message === "Merchant ID is required") {
                return badRequest(res, result.message, result.data);
            }
            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error("getDriverBanners controller error:", error);
        return unknownError(res, error.message);
    }
};

/**
 * GET /v1/driverBanner/details (or /details/:id, /:id)
 * Fetch driver banner details by ID
 */
export const getDriverBannerDetails = async (req, res) => {
    try {
        const bannerId = req.params?.id || req.query?.id;
        if (!bannerId) {
            return badRequest(res, driverBannerIdRequiredMessage);
        }

        const result = await getDriverBannerDetailsHelper(bannerId, req.user, req.merchantId || null);

        if (!result.status) {
            if (result.message === driverBannerNotFoundMessage) {
                return notFound(res, result.message);
            }
            if (result.message === driverBannerIdRequiredMessage || result.message === "Merchant ID is required") {
                return badRequest(res, result.message);
            }
            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error("getDriverBannerDetails controller error:", error);
        return unknownError(res, error.message);
    }
};
