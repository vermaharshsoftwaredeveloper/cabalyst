const referralTypes = ["RIDER", "DRIVER"];

const normalizeInteger = (value) => {
    if (value === undefined || value === null || value === "") return undefined;
    const parsed = Number(value);
    return Number.isInteger(parsed) ? parsed : Number.NaN;
};

const normalizeSection = (value) => ({
    referrerBonusCoins: normalizeInteger(value?.referrerBonusCoins ?? value?.referrerBonusAmount),
    refereeBonusCoins: normalizeInteger(value?.refereeBonusCoins ?? value?.refereeBonusAmount),
    minRidesForActivation: normalizeInteger(value?.minRidesForActivation),
    maxReferralsPerUser: normalizeInteger(value?.maxReferralsPerUser),
    isEnabled: value?.isEnabled
});

export const referralSettingsUpdateFormatter = (body) => ({
    rider: body?.rider ? normalizeSection(body.rider) : undefined,
    driver: body?.driver ? normalizeSection(body.driver) : undefined
});

const normalizeDate = (value) => {
    if (value === undefined || value === null || value === "") return undefined;
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? undefined : parsed;
};

export const referralUsageListFormatter = (query) => ({
    page: Number(query?.page) > 0 ? Number(query.page) : 1,
    limit: Number(query?.limit) > 0 ? Number(query.limit) : 10,
    search: query?.search?.trim() || "",
    type: query?.type?.trim()?.toUpperCase() || "",
    status: query?.status?.trim()?.toUpperCase() || "",
    fromDate: normalizeDate(query?.fromDate),
    toDate: normalizeDate(query?.toDate),
});

export const isValidReferralType = (value) => referralTypes.includes(value);
