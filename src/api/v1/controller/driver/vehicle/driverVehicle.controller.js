

import {
    createDriverVehicleHelper,
    getDriverVehicleByIdHelper,
    getAllDriverVehiclesHelper,
    updateDriverVehicleHelper,
    deleteDriverVehicleHelper,
    setDefaultDriverVehicleHelper,
    setActiveDriverVehicleHelper,
    getMyApprovedDriverVehiclesHelper,
    getMyPendingDriverVehiclesHelper,
    getMyActiveDriverVehicleHelper,
} from "../../../helper/driver/vehicle/driverVehicle.helper.js";

import {
    success,
    created,
    badRequest,
    notFound,
    unknownError,
} from "../../../helper/response.helper.js";

const getDriverId = (req) => req.userId || req.body?.driverId || req.query?.driverId;

export const createDriverVehicle = async (req, res) => {
    try {
        const result = await createDriverVehicleHelper({
            ...req.body,
            driverId: getDriverId(req),
            merchantId: req.merchantId || req.user?.merchantId || req.body?.merchantId || null,
        });

        if (!result.status) {
            if (
                result.message === "Driver id is required." ||
                result.message === "Vehicle category id is required." ||
                result.message === "Vehicle number is required." ||
                result.message === "Manufacturing year is required." ||
                result.message === "Invalid manufacturing year." ||
                result.message === "Ads are not allowed for this vehicle category." ||
                result.message === "Vehicle manufacturing year is below minimum allowed year." ||
                result.message === "Vehicle number already exists." ||
                result.message === "Validation failed."
            ) {
                return badRequest(res, result.message, result.data);
            }

            if (
                result.message === "Vehicle category not found." ||
                result.message === "Selected vehicle category is inactive."
            ) {
                return notFound(res, result.message);
            }

            return unknownError(res, result.message);
        }

        return created(res, result.message, result.data);
    } catch (error) {
        console.error("createDriverVehicle controller error :", error);
        return unknownError(res, error.message);
    }
};

export const getDriverVehicleById = async (req, res) => {
    try {
        const result = await getDriverVehicleByIdHelper(req.params.id, getDriverId(req));

        if (!result.status) {
            if (
                result.message === "Driver id is required." ||
                result.message === "Driver vehicle id is required."
            ) {
                return badRequest(res, result.message, result.data);
            }

            if (result.message === "Driver vehicle not found.") {
                return notFound(res, result.message);
            }

            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error("getDriverVehicleById controller error :", error);
        return unknownError(res, error.message);
    }
};

export const getAllDriverVehicles = async (req, res) => {
    try {
        const result = await getAllDriverVehiclesHelper(getDriverId(req));

        if (!result.status) {
            if (result.message === "Driver id is required.") {
                return badRequest(res, result.message, result.data);
            }

            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error("getAllDriverVehicles controller error :", error);
        return unknownError(res, error.message);
    }
};

export const updateDriverVehicle = async (req, res) => {
    try {
        const result = await updateDriverVehicleHelper(req.params.id, getDriverId(req), {
            ...req.body,
            merchantId: req.merchantId || req.user?.merchantId || req.body?.merchantId || null,
        });

        if (!result.status) {
            if (
                result.message === "Driver id is required." ||
                result.message === "Driver vehicle id is required." ||
                result.message === "Validation failed." ||
                result.message === "No driver vehicle update data was provided." ||
                result.message === "Vehicle number already exists." ||
                result.message === "Ads are not allowed for this vehicle category." ||
                result.message === "Vehicle manufacturing year is below minimum allowed year."
            ) {
                return badRequest(res, result.message, result.data);
            }

            if (
                result.message === "Driver vehicle not found." ||
                result.message === "Vehicle category not found." ||
                result.message === "Selected vehicle category is inactive."
            ) {
                return notFound(res, result.message);
            }

            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error("updateDriverVehicle controller error :", error);
        return unknownError(res, error.message);
    }
};

export const deleteDriverVehicle = async (req, res) => {
    try {
        const result = await deleteDriverVehicleHelper(req.params.id, getDriverId(req));

        if (!result.status) {
            if (
                result.message === "Driver id is required." ||
                result.message === "Driver vehicle id is required."
            ) {
                return badRequest(res, result.message, result.data);
            }

            if (result.message === "Driver vehicle not found.") {
                return notFound(res, result.message);
            }

            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error("deleteDriverVehicle controller error :", error);
        return unknownError(res, error.message);
    }
};

export const setDefaultDriverVehicle = async (req, res) => {
    try {
        const result = await setDefaultDriverVehicleHelper(req.params.id, getDriverId(req));

        if (!result.status) {
            if (
                result.message === "Driver id is required." ||
                result.message === "Driver vehicle id is required."
            ) {
                return badRequest(res, result.message, result.data);
            }

            if (result.message === "Driver vehicle not found.") {
                return notFound(res, result.message);
            }

            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error("setDefaultDriverVehicle controller error :", error);
        return unknownError(res, error.message);
    }
};

export const setActiveDriverVehicle = async (req, res) => {
    try {
        const result = await setActiveDriverVehicleHelper(req.params.id, getDriverId(req));

        if (!result.status) {
            if (
                result.message === "Driver id is required." ||
                result.message === "Driver vehicle id is required." ||
                result.message === "Only approved vehicle can be set active." ||
                result.message === "Vehicle is not eligible to go online." ||
                result.message === "Vehicle documents are not fully approved."
            ) {
                return badRequest(res, result.message, result.data);
            }

            if (result.message === "Driver vehicle not found.") {
                return notFound(res, result.message);
            }

            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error("setActiveDriverVehicle controller error :", error);
        return unknownError(res, error.message);
    }
};

export const getMyApprovedDriverVehicles = async (req, res) => {
    try {
        const result = await getMyApprovedDriverVehiclesHelper(getDriverId(req));

        if (!result.status) {
            if (result.message === "Driver id is required.") {
                return badRequest(res, result.message, result.data);
            }

            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error("getMyApprovedDriverVehicles controller error :", error);
        return unknownError(res, error.message);
    }
};

export const getMyPendingDriverVehicles = async (req, res) => {
    try {
        const result = await getMyPendingDriverVehiclesHelper(getDriverId(req));

        if (!result.status) {
            if (result.message === "Driver id is required.") {
                return badRequest(res, result.message, result.data);
            }

            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error("getMyPendingDriverVehicles controller error :", error);
        return unknownError(res, error.message);
    }
};

export const getMyActiveDriverVehicle = async (req, res) => {
    try {
        const result = await getMyActiveDriverVehicleHelper(getDriverId(req));

        if (!result.status) {
            if (result.message === "Driver id is required.") {
                return badRequest(res, result.message, result.data);
            }

            if (result.message === "No active vehicle found.") {
                return notFound(res, result.message);
            }

            return unknownError(res, result.message);
        }

        return success(res, result.message, result.data);
    } catch (error) {
        console.error("getMyActiveDriverVehicle controller error :", error);
        return unknownError(res, error.message);
    }
};
