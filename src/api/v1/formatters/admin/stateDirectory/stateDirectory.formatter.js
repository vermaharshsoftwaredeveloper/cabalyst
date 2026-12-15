import crypto from "crypto";

export const stateDirectoryCreateFormatter = (body) => ({
    id: body?.id?.trim() || crypto.randomUUID(),
    name: body?.name?.trim(),
    code: body?.code?.trim()?.toUpperCase(),
    countryId: body?.countryId?.trim(),
});

export const stateDirectoryUpdateFormatter = (body) => {
    const data = {};

    if (body?.name !== undefined) data.name = body.name?.trim();
    if (body?.code !== undefined) data.code = body.code?.trim()?.toUpperCase();
    if (body?.countryId !== undefined) data.countryId = body.countryId?.trim();

    return data;
};

export const stateDirectoryListFormatter = (query) => ({
    page: query?.page ? (Number(query.page) > 0 ? Number(query.page) : 1) : null,
    limit: query?.limit ? (Number(query.limit) > 0 ? Number(query.limit) : 10) : null,
    search: query?.search?.trim() || "",
    countryId: query?.countryId?.trim() || "",
});

export const stateDirectoryBulkUploadFormatter = (body) => {
    const items = Array.isArray(body)
        ? body
        : Array.isArray(body?.items)
        ? body.items
        : Array.isArray(body?.data)
        ? body.data
        : [];

    return items.map((item) => stateDirectoryCreateFormatter(item));
};
