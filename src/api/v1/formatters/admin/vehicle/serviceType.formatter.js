

const serviceTypeCodes = ["LOCAL", "AIRPORT", "RENTAL", "OUTSTATION", "PARCEL"];


export const serviceTypeCreateFormatter = (body) => ({
    name: body?.name?.trim(),
    code: body?.code,
    description: body?.description?.trim() || null,
    sortOrder: body?.sortOrder ?? 0,
    isActive: body?.isActive ?? true
});

export const serviceTypeUpdateFormatter = (body) => {
    const data = {};

    if (body?.name !== undefined) data.name = body.name?.trim();
    if (body?.code !== undefined) data.code = body.code;
    if (body?.description !== undefined) data.description = body.description?.trim() || null;
    if (body?.sortOrder !== undefined) data.sortOrder = body.sortOrder;
    if (body?.isActive !== undefined) data.isActive = body.isActive;

    return data;
};

export const serviceTypeStatusFormatter = (body) => ({
    isActive: body?.isActive
});

export const serviceTypeListFormatter = (query) => ({
    page: Number(query?.page) > 0 ? Number(query.page) : 1,
    limit: Number(query?.limit) > 0 ? Number(query.limit) : 10,
    search: query?.search?.trim() || "",
    code: query?.code || "",
    isActive: query?.isActive
});

export const isValidServiceTypeCode = (value) => serviceTypeCodes.includes(value);
