const normalizeLanguageKeys = (value) => {
    const rawValues = Array.isArray(value)
        ? value
        : value !== undefined && value !== null
        ? [value]
        : [];

    const cleaned = rawValues
        .map((item) => (typeof item === "string" ? item.trim() : ""))
        .filter(Boolean);

    return [...new Set(cleaned)];
};

export const marketCountryCreateFormatter = (body) => ({
    countryDirectoryId: body?.countryDirectoryId?.trim(),
    languageKey: normalizeLanguageKeys(body?.languageKey),
    isActive: body?.isActive ?? true
});

export const marketCountryUpdateFormatter = (body) => {
    const data = {};

    if (body?.countryDirectoryId !== undefined) data.countryDirectoryId = body.countryDirectoryId?.trim();
    if (body?.languageKey !== undefined) data.languageKey = normalizeLanguageKeys(body.languageKey);
    if (body?.isActive !== undefined) data.isActive = body.isActive;

    return data;
};

export const marketCountryStatusFormatter = (body) => ({
    isActive: body?.isActive
});

export const marketCountryListFormatter = (query) => ({
    page: Number(query?.page) > 0 ? Number(query.page) : 1,
    limit: Number(query?.limit) > 0 ? Number(query.limit) : 10,
    search: query?.search?.trim() || "",
    isActive: query?.isActive
});
