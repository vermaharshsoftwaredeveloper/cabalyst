import crypto from "crypto";

const normalizeOptionalNumber = (value) => {
    if (value === undefined) {
        return undefined;
    }

    if (value === null || value === "") {
        return null;
    }

    return Number(value);
};

export const cityDirectoryCreateFormatter = (body) => ({
    id: crypto.randomUUID(),
    name: body?.name?.trim(),
    stateId: body?.stateId?.trim(),
    latitude: normalizeOptionalNumber(body?.latitude),
    longitude: normalizeOptionalNumber(body?.longitude),
    isActive: body?.isActive ?? true
});

export const cityDirectoryUpdateFormatter = (body) => {
    const data = {};

    if (body?.name !== undefined) data.name = body.name?.trim();
    if (body?.stateId !== undefined) data.stateId = body.stateId?.trim();
    if (body?.latitude !== undefined) data.latitude = normalizeOptionalNumber(body.latitude);
    if (body?.longitude !== undefined) data.longitude = normalizeOptionalNumber(body.longitude);
    if (body?.isActive !== undefined) data.isActive = body.isActive;

    return data;
};

export const cityDirectoryStatusFormatter = (body) => ({
    isActive: body?.isActive
});

export const cityDirectoryListFormatter = (query) => ({
    page: query?.page ? (Number(query.page) > 0 ? Number(query.page) : 1) : null,
    limit: query?.limit ? (Number(query.limit) > 0 ? Number(query.limit) : 10) : null,
    search: query?.search?.trim() || "",
    stateId: query?.stateId?.trim() || "",
    countryId: query?.countryId?.trim() || "",
    isActive: query?.isActive
});

export const cityDirectoryBulkUploadFormatter = (body) => {
    const items = Array.isArray(body)
        ? body
        : Array.isArray(body?.items)
        ? body.items
        : Array.isArray(body?.data)
        ? body.data
        : [];

    return items.map((item) => cityDirectoryCreateFormatter(item));
};
