const bannerAppTargets = ["USER", "DRIVER"];

const normalizeNullableString = (value) => {
    if (value === undefined) return undefined;
    if (value === null) return null;

    const trimmed = String(value).trim();
    return trimmed || null;
};

export const bannerCreateFormatter = (body) => {
    const now = new Date();
    const startsAt = body?.startsAt ? new Date(body.startsAt) : null;
    const endsAt = body?.endsAt ? new Date(body.endsAt) : null;

    let defaultIsActive = true;
    if (startsAt && startsAt > now) {
        defaultIsActive = false; // defaults to false for future-scheduled banners
    }

    return {
        title: body?.title?.trim(),
        imageUrl: body?.imageUrl?.trim(),
        appTarget: body?.appTarget?.trim()?.toUpperCase(),
        position: body?.position?.trim(),
        redirectUrl: normalizeNullableString(body?.redirectUrl),
        isActive: body?.isActive ?? defaultIsActive,
        sortOrder: body?.sortOrder ?? 0,
        startsAt,
        endsAt
    };
};

export const bannerUpdateFormatter = (body) => {
    const data = {};

    if (body?.title !== undefined) data.title = body.title?.trim();
    if (body?.imageUrl !== undefined) data.imageUrl = body.imageUrl?.trim();
    if (body?.appTarget !== undefined) data.appTarget = body.appTarget?.trim()?.toUpperCase();
    if (body?.position !== undefined) data.position = body.position?.trim();
    if (body?.redirectUrl !== undefined) data.redirectUrl = normalizeNullableString(body.redirectUrl);
    if (body?.isActive !== undefined) data.isActive = body.isActive;
    if (body?.sortOrder !== undefined) data.sortOrder = body.sortOrder;
    if (body?.startsAt !== undefined) data.startsAt = body.startsAt ? new Date(body.startsAt) : null;
    if (body?.endsAt !== undefined) data.endsAt = body.endsAt ? new Date(body.endsAt) : null;

    return data;
};

export const bannerStatusFormatter = (body) => ({
    isActive: body?.isActive
});

export const bannerListFormatter = (query) => {
    let fromDate = undefined;
    let toDate = undefined;
    if (query?.fromDate) {
        const parsed = new Date(query.fromDate);
        if (!Number.isNaN(parsed.getTime())) {
            fromDate = parsed;
        }
    }
    if (query?.toDate) {
        const parsed = new Date(query.toDate);
        if (!Number.isNaN(parsed.getTime())) {
            const toDateEnd = new Date(parsed);
            toDateEnd.setHours(23, 59, 59, 999);
            toDate = toDateEnd;
        }
    }

    return {
        page: Number(query?.page) > 0 ? Number(query.page) : 1,
        limit: Number(query?.limit) > 0 ? Number(query.limit) : 10,
        search: query?.search?.trim() || "",
        appTarget: query?.appTarget?.trim()?.toUpperCase() || "",
        position: query?.position?.trim() || "",
        isActive: query?.isActive,
        fromDate,
        toDate,
        displayStatus: query?.displayStatus?.trim()?.toUpperCase() || "",
        hasRedirect: query?.hasRedirect
    };
};

export const isValidBannerAppTarget = (value) => bannerAppTargets.includes(value);
