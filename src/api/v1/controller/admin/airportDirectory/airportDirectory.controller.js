import responseHelper from "../../../helper/response.helper.js";
import { getAllAirportDirectoriesHelper } from "../../../helper/admin/airportDirectory/airportDirectory.helper.js";

export const getAllAirportDirectories = async (req, res) => {
    try {
        const result = await getAllAirportDirectoriesHelper(req.query);

        if (!result.status) {
            return responseHelper.badRequest(res, result.message, result.data);
        }

        return responseHelper.success(res, result.message, result.data);
    } catch (error) {
        return responseHelper.unknownError(res, error.message);
    }
};
