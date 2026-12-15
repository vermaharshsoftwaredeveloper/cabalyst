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

const normalizeDate = (value) => {
    if (value === undefined || value === null || value === "") return undefined;
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? new Date("invalid") : parsed;
};

const normalizeInteger = (value, fallback) => {
    const parsed = Number(value);
    return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
};

export const manageUsersListFormatter = (query) => ({
    page: normalizeInteger(query?.page, 1),
    limit: normalizeInteger(query?.limit, 10),
    search: query?.search?.trim() || "",
    status: query?.status?.trim()?.toUpperCase() || "ALL",
    cityId: query?.cityId?.trim() || "",
    fromDate: normalizeDate(query?.fromDate),
    toDate: normalizeDate(query?.toDate),
    minRating: query?.minRating !== undefined && query?.minRating !== "" ? Number(query.minRating) : undefined,
    maxRating: query?.maxRating !== undefined && query?.maxRating !== "" ? Number(query.maxRating) : undefined,
    sortBy: query?.sortBy?.trim() || "createdAt",
    sortOrder: query?.sortOrder?.trim()?.toLowerCase() === "asc" ? "asc" : "desc"
});

export const manageUserCreateFormatter = (body) => ({
    fullName: normalizeRequiredString(body?.fullName),
    email: normalizeNullableString(body?.email),
    phoneNo: normalizeRequiredString(body?.phoneNo),
    countryCode: normalizeNullableString(body?.countryCode),
    gender: normalizeRequiredString(body?.gender)?.toUpperCase(),
    cityId: normalizeNullableString(body?.cityId),
    dateOfBirth: normalizeDate(body?.dateOfBirth),
    password: normalizeRequiredString(body?.password)
});

export const manageUserUpdateFormatter = (body) => {
    const data = {};

    if (body?.fullName !== undefined) data.fullName = normalizeRequiredString(body.fullName);
    if (body?.email !== undefined) data.email = normalizeNullableString(body.email);
    if (body?.phoneNo !== undefined) data.phoneNo = normalizeRequiredString(body.phoneNo);
    if (body?.countryCode !== undefined) data.countryCode = normalizeNullableString(body.countryCode);
    if (body?.gender !== undefined) data.gender = normalizeRequiredString(body.gender)?.toUpperCase() || null;
    if (body?.cityId !== undefined) data.cityId = normalizeNullableString(body.cityId);
    if (body?.dateOfBirth !== undefined) data.dateOfBirth = normalizeDate(body.dateOfBirth);
    if (body?.status !== undefined) data.status = normalizeRequiredString(body.status)?.toUpperCase() || null;

    return data;
};

export const manageUserBlockFormatter = (body) => ({
    reason: normalizeRequiredString(body?.reason)
});

export const splitFullNameFormatter = (fullName) => {
    const normalized = String(fullName || "").trim().replace(/\s+/g, " ");
    const [firstName, ...rest] = normalized.split(" ");

    return {
        firstName: firstName || "",
        lastName: rest.length ? rest.join(" ") : null
    };
};

export const manageUserListItemFormatter = (user) => ({
    userId: user.userId,
    displayId: user.displayId,
    name: user.name,
    email: user.email,
    phone: user.phone,
    city: user.city,
    tripCount: user.tripCount,
    rating: user.rating,
    spentAmount: user.spentAmount,
    walletBalance: user.walletBalance,
    status: user.status,
    joinedAt: user.joinedAt,
    isBlocked: user.isBlocked
});

export const manageUserDetailFormatter = (user) => ({
    userId: user.userId,
    displayId: user.displayId,
    fullName: user.fullName,
    email: user.email,
    phoneNo: user.phoneNo,
    countryCode: user.countryCode,
    phone: user.phone,
    gender: user.gender,
    dob: user.dob || null,
    dateOfBirth: user.dateOfBirth || null,
    city: user.city,
    status: user.status,
    isBlocked: user.isBlocked,
    blockReason: user.blockReason,
    joinedAt: user.joinedAt,
    stats: user.stats,
    recentTrips: user.recentTrips
});

const VALID_BOOKING_TYPES = ['NORMAL', 'OUTSTATION', 'AIRPORT', 'PARCEL', 'RENTAL'];

export const manageUserActivityQueryFormatter = (query) => {
    const typeUpper = query?.type ? String(query.type).toUpperCase() : null;
    let bookingType = null;
    if (['LOCAL', 'NORMAL', 'REGULAR'].includes(typeUpper)) {
        bookingType = 'NORMAL';
    } else if (['RENTAL', 'OUTSTATION', 'PARCEL', 'AIRPORT'].includes(typeUpper)) {
        bookingType = typeUpper;
    }

    return {
        userId: normalizeRequiredString(query?.userId || query?.id),
        page: normalizeInteger(query?.page, 1),
        limit: normalizeInteger(query?.limit, 10),
        fromDate: normalizeDate(query?.fromDate),
        toDate: normalizeDate(query?.toDate),
        bookingType,
    };
};

export const manageUserRideHistoryItemFormatter = (ride) => ({
    bookingId: ride.bookingId,
    displayId: ride.displayId,
    route: ride.route,
    type: ride.type,
    fare: ride.fare,
    status: ride.status,
    date: ride.date
});

export const manageUserWalletTransactionItemFormatter = (item) => ({
    transactionId: item.transactionId,
    type: item.type,
    amount: item.amount,
    amountDirection: item.amountDirection,
    method: item.method,
    date: item.date,
    description: item.description
});
