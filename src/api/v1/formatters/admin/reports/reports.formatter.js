const normalizePositiveInt = (value, fallback) => {
    const parsed = Number.parseInt(value, 10);
    return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
};

const normalizeNullableString = (value) => {
    if (value === undefined || value === null) return "";
    return String(value).trim();
};

const normalizeDate = (value) => {
    if (!value) return null;

    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
};

export const reportsDateRangeFormatter = (query = {}) => ({
    startDate: normalizeDate(query?.startDate),
    endDate: normalizeDate(query?.endDate),
});

export const promocodeReportQueryFormatter = (query = {}) => ({
    ...reportsDateRangeFormatter(query),
    page: normalizePositiveInt(query?.page, 1),
    limit: normalizePositiveInt(query?.limit, 10),
    search: normalizeNullableString(query?.search),
    serviceTypeId: normalizeNullableString(query?.serviceTypeId),
    status: normalizeNullableString(query?.status).toUpperCase(),
});
