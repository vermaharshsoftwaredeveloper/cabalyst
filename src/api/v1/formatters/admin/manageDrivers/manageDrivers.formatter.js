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

export const manageDriversListFormatter = (query) => ({
    page: normalizeInteger(query?.page, 1),
    limit: normalizeInteger(query?.limit, 10),
    search: query?.search?.trim() || "",
    status: query?.status?.trim()?.toUpperCase() || "ALL",
    fromDate: normalizeDate(query?.fromDate),
    toDate: normalizeDate(query?.toDate),
    minRating: query?.minRating !== undefined && query?.minRating !== "" ? Number(query.minRating) : undefined,
    maxRating: query?.maxRating !== undefined && query?.maxRating !== "" ? Number(query.maxRating) : undefined,
    sortBy: query?.sortBy?.trim() || "createdAt",
    sortOrder: query?.sortOrder?.trim()?.toLowerCase() === "asc" ? "asc" : "desc",
    phoneNo: query?.phoneNo?.trim() || undefined,
    email: query?.email?.trim() || undefined,
    vehicleNo: query?.vehicleNo?.trim() || undefined,
});

const normalizeRejectedDocuments = (body) => {
    const rawItems = Array.isArray(body?.documentIds)
        ? body.documentIds
        : (Array.isArray(body?.rejectedDocuments)
            ? body.rejectedDocuments
            : (body?.documentId ? [body.documentId] : []));

    return rawItems
        .map((item) => {
            if (typeof item === "string" && item.trim()) {
                return {
                    documentId: item.trim(),
                    reason: null,
                };
            }
            if (item && typeof item === "object") {
                const docId = String(item.documentId || item.id || "").trim();
                if (docId) {
                    return {
                        documentId: docId,
                        reason: item.reason ? String(item.reason).trim() : null,
                    };
                }
            }
            return null;
        })
        .filter(Boolean);
};

export const manageDriverActionFormatter = (body) => ({
    driverId: normalizeRequiredString(body?.driverId || body?.id),
    reason: normalizeNullableString(body?.reason),
    documentIds: normalizeRejectedDocuments(body),
});

export const manageDriverCreateFormatter = (body) => ({
    firstName: normalizeRequiredString(body?.firstName),
    lastName: normalizeRequiredString(body?.lastName),
    profilePic: body?.profilePic ? String(body.profilePic).trim() : "",
    dateOfBirth: normalizeDate(body?.dateOfBirth),
    gender: normalizeRequiredString(body?.gender)?.toUpperCase(),
    phoneNo: normalizeRequiredString(body?.phoneNo),
    countryCode: normalizeRequiredString(body?.countryCode),
    email: normalizeNullableString(body?.email),
    cityId: normalizeNullableString(body?.cityId),
    password: normalizeNullableString(body?.password),
});

export const manageDriverUpdateFormatter = (body) => {
    const data = {};

    if (body?.firstName !== undefined) data.firstName = normalizeRequiredString(body.firstName);
    if (body?.lastName !== undefined) data.lastName = normalizeRequiredString(body.lastName);
    if (body?.profilePic !== undefined) data.profilePic = body.profilePic ? String(body.profilePic).trim() : "";
    if (body?.dateOfBirth !== undefined) data.dateOfBirth = normalizeDate(body.dateOfBirth);
    if (body?.gender !== undefined) data.gender = normalizeRequiredString(body.gender)?.toUpperCase();
    if (body?.phoneNo !== undefined) data.phoneNo = normalizeRequiredString(body.phoneNo);
    if (body?.countryCode !== undefined) data.countryCode = normalizeRequiredString(body.countryCode);
    if (body?.email !== undefined) data.email = normalizeNullableString(body.email);
    if (body?.cityId !== undefined) data.cityId = normalizeNullableString(body.cityId);
    if (body?.status !== undefined) data.status = normalizeRequiredString(body.status)?.toUpperCase();
    if (body?.password !== undefined) data.password = normalizeNullableString(body.password);

    return data;
};

export const manageDriverActivityQueryFormatter = (query) => {
    const typeUpper = query?.type ? String(query.type).toUpperCase() : null;
    let bookingType = null;
    if (['LOCAL', 'NORMAL', 'REGULAR'].includes(typeUpper)) {
        bookingType = 'NORMAL';
    } else if (['RENTAL', 'OUTSTATION', 'PARCEL', 'AIRPORT'].includes(typeUpper)) {
        bookingType = typeUpper;
    }

    return {
        driverId: normalizeRequiredString(query?.driverId || query?.id),
        page: normalizeInteger(query?.page, 1),
        limit: normalizeInteger(query?.limit, 10),
        fromDate: normalizeDate(query?.fromDate),
        toDate: normalizeDate(query?.toDate),
        bookingType,
    };
};

const stripCountryCode = (phoneStr) => {
    if (!phoneStr) return phoneStr;
    const cleaned = String(phoneStr).trim();
    if (cleaned.startsWith('+91')) {
        return cleaned.slice(3);
    }
    return cleaned;
};

export const manageDriverListItemFormatter = (driver) => ({
    driverId: driver.driverId,
    displayId: driver.displayId,
    name: driver.name,
    email: driver.email || null,
    phoneNo: stripCountryCode(driver.phoneNo) || null,
    vehicleNo: driver.vehicleNo || null,
    vehicleCategory: driver.vehicleCategory || null,
    vehicleModel: driver.vehicleModel || null,
    vehicleBrand: driver.vehicleBrand || null,
    trips: driver.trips,
    rating: driver.rating,
    earnings: driver.earnings,
    status: driver.status,
    onboardingStatus: driver.onboardingStatus || null,
    isOnline: driver.isOnline,
    isMerchantOwned: driver.isMerchantOwned,
    onboardingDateTime: driver.onboardingDateTime || null,
});

export const manageDriverDetailFormatter = (driver) => ({
    driverId: driver.driverId,
    displayId: driver.displayId,
    firstName: driver.firstName,
    lastName: driver.lastName,
    name: driver.name,
    email: driver.email,
    phoneNo: stripCountryCode(driver.phoneNo),
    countryCode: driver.countryCode,
    phone: stripCountryCode(driver.phone),
    profilePic: driver.profilePic || null,
    cityId: driver.cityId,
    city: driver.city,
    dateOfBirth: driver.dateOfBirth,
    gender: driver.gender,
    status: driver.status,
    rawStatus: driver.rawStatus,
    onboardingStatus: driver.onboardingStatus,
    isOnline: driver.isOnline,
    isAvailable: driver.isAvailable,
    isMerchantOwned: driver.isMerchantOwned,
    isBlockedByAdmin: driver.isBlockedByAdmin,
    blockReason: driver.blockReason || null,
    approvedAt: driver.approvedAt || null,
    approvedBy: driver.approvedBy || null,
    joinedAt: driver.joinedAt,
    walletBalance: driver.walletBalance,
    bankDetails: driver.bankDetails || null,
    stats: driver.stats,
    currentVehicle: driver.currentVehicle || null,
    vehicles: driver.vehicles || [],
    documentSummary: driver.documentSummary || null,
    documents: driver.documents || [],
    personalDocuments: driver.personalDocuments || [],
    vehicleDocuments: driver.vehicleDocuments || [],
    recentTrips: driver.recentTrips,
    activityLogs: driver.activityLogs,
});

export const manageDriverExportRowFormatter = (driver) => ({
    driverId: driver.displayId,
    name: driver.name,
    vehicle: driver.vehicle,
    trips: driver.trips,
    rating: driver.rating,
    earnings: driver.earnings,
    status: driver.status,
    isOnline: driver.isOnline ? "Yes" : "No",
    city: driver.city,
    joinedAt: driver.joinedAt,
});

export const manageDriverRideHistoryItemFormatter = (ride) => ({
    bookingId: ride.bookingId,
    displayId: ride.displayId,
    riderName: ride.riderName,
    route: ride.route,
    type: ride.type,
    fare: ride.fare,
    status: ride.status,
    date: ride.date,
});

export const manageDriverWalletTransactionItemFormatter = (item) => ({
    transactionId: item.transactionId,
    type: item.type,
    amount: item.amount,
    amountDirection: item.amountDirection,
    method: item.method,
    date: item.date,
    description: item.description,
});
