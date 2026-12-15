import { badRequest, created, success, unknownError } from "../../../helper/response.helper.js";
import {
    addInfoPage,
    updateInfoPage,
    getInfoPageInfo,
    getAllInfoPageInfo,
    deleteInfoPageInfo,
} from "../../../helper/merchant/infoPages/infoPage.helper.js";

export async function saveInfoPage(req, res) {
    try {
        const { status, message, data } = await addInfoPage(req, req.merchantId || null, req.user?.uid || req.userId || null);
        return status ? created(res, message, data) : badRequest(res, message);
    } catch (error) {
        return unknownError(res, error);
    }
}

export async function updateInfoPageData(req, res) {
    try {
        const { status, message, data } = await updateInfoPage(req, req.merchantId || null, req.user?.uid || req.userId || null);
        return status ? success(res, message, data) : badRequest(res, message);
    } catch (error) {
        return unknownError(res, error);
    }
}

export async function getInfoPage(req, res) {
    try {
        const { status, message, data } = await getInfoPageInfo(req.params.id, req.merchantId || null);
        return status ? success(res, message, data) : badRequest(res, message);
    } catch (error) {
        return unknownError(res, error);
    }
}

export async function getAllInfoPages(req, res) {
    try {
        const { status, message, data } = await getAllInfoPageInfo(req.query, req.merchantId || null);
        return status ? success(res, message, data) : badRequest(res, message);
    } catch (error) {
        return unknownError(res, error);
    }
}

export async function deleteInfoPage(req, res) {
    try {
        const { status, message, data } = await deleteInfoPageInfo(req.params.id, req.merchantId || null, req.user?.uid || req.userId || null);
        return status ? success(res, message, data) : badRequest(res, message);
    } catch (error) {
        return unknownError(res, error);
    }
}
