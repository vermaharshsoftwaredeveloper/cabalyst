export const languageDirectoryCreateFormatter = (body) => ({
    name: body?.name?.trim(),
    key: body?.key?.trim()?.toUpperCase(),
    code: body?.code?.trim()?.toLowerCase(),
    nativeName: body?.nativeName?.trim() || null,
    isDefault: body?.isDefault ?? false,
    isActive: body?.isActive ?? true
});

export const languageDirectoryUpdateFormatter = (body) => {
    const data = {};

    if (body?.name !== undefined) data.name = body.name?.trim();
    if (body?.key !== undefined) data.key = body.key?.trim()?.toUpperCase();
    if (body?.code !== undefined) data.code = body.code?.trim()?.toLowerCase();
    if (body?.nativeName !== undefined) data.nativeName = body.nativeName?.trim() || null;
    if (body?.isDefault !== undefined) data.isDefault = body.isDefault;
    if (body?.isActive !== undefined) data.isActive = body.isActive;

    return data;
};

export const languageDirectoryStatusFormatter = (body) => ({
    isActive: body?.isActive
});

export const languageDirectoryListFormatter = (query) => ({
    page: Number(query?.page) > 0 ? Number(query.page) : 1,
    limit: Number(query?.limit) > 0 ? Number(query.limit) : 10,
    search: query?.search?.trim() || "",
    isActive: query?.isActive,
    isDefault: query?.isDefault
});
