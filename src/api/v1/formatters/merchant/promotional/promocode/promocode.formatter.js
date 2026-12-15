import { normalizeEndOfDay } from "../../../../utils/dateRange.util.js";

const normalizeExpiryDateInput = (value) => {
    if (!value) return null;
    return normalizeEndOfDay(value) || new Date("invalid");
};

const normalizeNullableString = (value) => {
    if (value === undefined) return undefined;
    if (value === null) return null;

    const trimmed = String(value).trim();
    return trimmed || null;
};

const normalizeRequiredString = (value) => {
    if (value === undefined || value === null) return undefined;
    return String(value).trim();
};

const normalizeDecimal = (value) => {
    if (value === undefined || value === null || value === "") return undefined;
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : Number.NaN;
};

const normalizeInteger = (value) => {
    if (value === undefined || value === null || value === "") return undefined;
    const parsed = Number(value);
    return Number.isInteger(parsed) ? parsed : Number.NaN;
};

const normalizeBoolean = (value, fallback) => {
    if (value === undefined) return fallback;
    return value;
};

export const promoCodeCreateFormatter = (body) => ({
    code: normalizeRequiredString(body?.code)?.toUpperCase(),
    title: normalizeRequiredString(body?.title),
    serviceType: normalizeRequiredString(body?.serviceType)?.toUpperCase(),
    applicableTo: (normalizeNullableString(body?.applicableTo) || "ALL_USERS").toUpperCase(),
    discountType: normalizeRequiredString(body?.discountType)?.toUpperCase(),
    discountValue: normalizeDecimal(body?.discountValue),
    maxDiscountAmount: body?.maxDiscountAmount === undefined ? null : normalizeDecimal(body?.maxDiscountAmount),
    minOrderValue: body?.minOrderValue === undefined ? null : normalizeDecimal(body?.minOrderValue),
    usageLimit: body?.usageLimit === undefined ? null : normalizeInteger(body?.usageLimit),
    maxUsagePerUser: body?.maxUsagePerUser === undefined ? null : normalizeInteger(body?.maxUsagePerUser),
    expiryDate: normalizeExpiryDateInput(body?.expiryDate),
    locationScope: (normalizeNullableString(body?.locationScope) || "GLOBAL").toUpperCase(),
    stateId: normalizeNullableString(body?.stateId),
    cityId: normalizeNullableString(body?.cityId),
    isEnabled: normalizeBoolean(body?.isEnabled, true)
});

export const promoCodeUpdateFormatter = (body) => {
    const data = {};

    if (body?.code !== undefined) data.code = normalizeRequiredString(body.code)?.toUpperCase();
    if (body?.title !== undefined) data.title = normalizeRequiredString(body.title);
    if (body?.serviceType !== undefined) data.serviceType = normalizeRequiredString(body.serviceType)?.toUpperCase();
    if (body?.applicableTo !== undefined) {
        data.applicableTo = (normalizeNullableString(body.applicableTo) || "ALL_USERS").toUpperCase();
    }
    if (body?.discountType !== undefined) data.discountType = normalizeRequiredString(body.discountType)?.toUpperCase();
    if (body?.discountValue !== undefined) data.discountValue = normalizeDecimal(body.discountValue);
    if (body?.maxDiscountAmount !== undefined) {
        data.maxDiscountAmount = body.maxDiscountAmount === null || body.maxDiscountAmount === ""
            ? null
            : normalizeDecimal(body.maxDiscountAmount);
    }
    if (body?.minOrderValue !== undefined) {
        data.minOrderValue = body.minOrderValue === null || body.minOrderValue === ""
            ? null
            : normalizeDecimal(body.minOrderValue);
    }
    if (body?.usageLimit !== undefined) {
        data.usageLimit = body.usageLimit === null || body.usageLimit === ""
            ? null
            : normalizeInteger(body.usageLimit);
    }
    if (body?.maxUsagePerUser !== undefined) {
        data.maxUsagePerUser = body.maxUsagePerUser === null || body.maxUsagePerUser === ""
            ? null
            : normalizeInteger(body.maxUsagePerUser);
    }
    if (body?.expiryDate !== undefined) data.expiryDate = normalizeExpiryDateInput(body.expiryDate);
    if (body?.locationScope !== undefined) {
        data.locationScope = (normalizeNullableString(body.locationScope) || "GLOBAL").toUpperCase();
    }
    if (body?.stateId !== undefined) data.stateId = normalizeNullableString(body.stateId);
    if (body?.cityId !== undefined) data.cityId = normalizeNullableString(body.cityId);
    if (body?.isEnabled !== undefined) data.isEnabled = body.isEnabled;

    return data;
};

export const promoCodeStatusFormatter = (body) => ({
    isEnabled: body?.isEnabled
});

export const promoCodeListFormatter = (query) => ({
    page: Number(query?.page) > 0 ? Number(query.page) : 1,
    limit: Number(query?.limit) > 0 ? Number(query.limit) : 10,
    search: query?.search?.trim() || "",
    status: query?.status?.trim()?.toUpperCase() || "",
    locationScope: query?.locationScope?.trim()?.toUpperCase() || "",
    serviceType: query?.serviceType?.trim()?.toUpperCase() || "",
    stateId: query?.stateId?.trim() || "",
    cityId: query?.cityId?.trim() || "",
    fromDate: query?.fromDate ? new Date(query.fromDate) : undefined,
    toDate: query?.toDate ? new Date(query.toDate) : undefined
});
