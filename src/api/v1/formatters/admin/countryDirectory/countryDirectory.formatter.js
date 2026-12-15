export const countryDirectoryCreateFormatter = (body) => ({
    name: body?.name?.trim(),
    code: body?.code?.trim()?.toUpperCase(),
    language: body?.language?.trim(),
    currencyCode: body?.currencyCode?.trim()?.toUpperCase(),
    currencySymbol: body?.currencySymbol?.trim(),
    countryCodeNumber: body?.countryCodeNumber?.trim() || null,
    isActive: body?.isActive ?? true
});

export const countryDirectoryUpdateFormatter = (body) => {
    const data = {};

    if (body?.name !== undefined) data.name = body.name?.trim();
    if (body?.code !== undefined) data.code = body.code?.trim()?.toUpperCase();
    if (body?.language !== undefined) data.language = body.language?.trim();
    if (body?.currencyCode !== undefined) data.currencyCode = body.currencyCode?.trim()?.toUpperCase();
    if (body?.currencySymbol !== undefined) data.currencySymbol = body.currencySymbol?.trim();
    if (body?.countryCodeNumber !== undefined) {
        data.countryCodeNumber = body.countryCodeNumber?.trim() || null;
    }
    if (body?.isActive !== undefined) data.isActive = body.isActive;

    return data;
};

export const countryDirectoryStatusFormatter = (body) => ({
    isActive: body?.isActive
});

export const countryDirectoryListFormatter = (query) => ({
    page: query?.page ? (Number(query.page) > 0 ? Number(query.page) : 1) : null,
    limit: query?.limit ? (Number(query.limit) > 0 ? Number(query.limit) : 10) : null,
    search: query?.search?.trim() || "",
    isActive: query?.isActive
});

export const countryDirectoryBulkUploadFormatter = (body) => {
    const items = Array.isArray(body)
        ? body
        : Array.isArray(body?.items)
        ? body.items
        : Array.isArray(body?.data)
        ? body.data
        : [];

    return items.map((item) => countryDirectoryCreateFormatter(item));
};
