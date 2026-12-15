import { z } from "zod";
import bcrypt from "bcrypt";
import prisma from "../../../config/db.js";
import { generateUniqueDriverDisplayId } from "../../../utils/displayId.util.js";
import { returnFormatter } from "../../../formatters/common.formatter.js";
import { toRound2 } from "../../../utils/currency.js";
import { buildInclusiveDateRange } from "../../../utils/dateRange.util.js";
import {
    DEFAULT_COUNTRY_CODE,
    buildPhoneLookupCandidates,
    formatCombinedPhoneDisplay,
    normalizeDialCode,
    normalizePhoneWithCountryCode,
    realEmailAddressInvalidMessage,
    validateRealEmailAddress,
    validateTenDigitPhoneNo,
} from "../../common/contactValidation.helper.js";
import {
    manageDriversListFormatter,
    manageDriverActivityQueryFormatter,
    manageDriverActionFormatter,
    manageDriverCreateFormatter,
    manageDriverRideHistoryItemFormatter,
    manageDriverUpdateFormatter,
    manageDriverListItemFormatter,
    manageDriverDetailFormatter,
    manageDriverWalletTransactionItemFormatter,
} from "../../../formatters/admin/manageDrivers/manageDrivers.formatter.js";
import {
    invalidManageDriverIdMessage,
    manageDriverCityNotFoundMessage,
    manageDriverCountryCodeRequiredMessage,
    manageDriverCreateSuccessMessage,
    manageDriverDateOfBirthRequiredMessage,
    manageDriverAlreadyActiveMessage,
    manageDriverAlreadyApprovedMessage,
    manageDriverAlreadyBlockedMessage,
    manageDriverAlreadyRejectedMessage,
    manageDriverBlockSuccessMessage,
    manageDriverDetailSuccessMessage,
    manageDriverEmailAlreadyExistsMessage,
    manageDriverEmailInvalidMessage,
    manageDriverRideHistoryExportSuccessMessage,
    manageDriverRideHistorySuccessMessage,
    manageDriverExportSuccessMessage,
    manageDriverFirstNameRequiredMessage,
    manageDriverGenderInvalidMessage,
    manageDriverLastNameRequiredMessage,
    manageDriverNoUpdateDataMessage,
    manageDriverNotFoundMessage,
    manageDriverPhoneAlreadyExistsMessage,
    manageDriverPhoneRequiredMessage,
    manageDriverProfilePicRequiredMessage,
    manageDriverApproveSuccessMessage,
    manageDriverUpdateSuccessMessage,
    manageDriverDateRangeInvalidMessage,
    manageDriverRejectSuccessMessage,
    manageDriverStatusInvalidMessage,
    manageDriverUnblockSuccessMessage,
    manageDriversListSuccessMessage,
    driverApprovalDocumentsPendingMessage,
    manageDriverWalletTransactionsSuccessMessage,
    manageDriverWalletTransactionsExportSuccessMessage,
    rejectionReasonRequiredMessage,
    driverDocumentSelectionRequiredMessage,
} from "../../../constants/adminMessage.constant.js";
import {
    createDriverProfileFormatter,
    createDriverUserFormatter,
    generateDriverReferralCodeFormatter,
    updateDriverProfileFormatter,
    updateDriverUserFormatter,
} from "../../../formatters/driver/driverProfile/driverProfile.formatter.js";
import {
    deriveManageDriverStatus,
    getBatchDriverDocumentSummaries,
    resolveDriverDocumentApprovalCutoff,
} from "./manageDriverDocument.helper.js";
import { getMerchantDocumentState, createMerchantDocumentReviewLog } from "../../common/document/merchantDocumentRules.helper.js";
import { writeMerchantAuditLog } from "../audit/merchantAudit.helper.js";
import { generateRandomPassword, sendDriverWelcomeEmail } from "../../../utills/mail.js";
import { formatBankDetails } from "../../driver/bankDetails/driverBankDetails.helper.js";

const directOnboardingFilterStatuses = ["PERSONAL", "VEHICLE"];
const listStatuses = ["ALL", "APPROVED", "PENDING", "REJECTED", "ONLINE", "BLOCKED", ...directOnboardingFilterStatuses];
const genders = ["MALE", "FEMALE", "OTHER"];
const driverIdSchema = z.string().min(1, invalidManageDriverIdMessage);

const toNumber = (value) => toRound2(value);

const getPhoneDisplay = (countryCode, phoneNo) => {
    return formatCombinedPhoneDisplay(countryCode, phoneNo, DEFAULT_COUNTRY_CODE);
};

const resolveAdminUserId = (adminUser) => adminUser?.uid || null;

const validateDriverCreatePayload = async (payload) => {
    if (!payload.firstName) {
        return returnFormatter(false, manageDriverFirstNameRequiredMessage, null);
    }

    if (!payload.lastName) {
        return returnFormatter(false, manageDriverLastNameRequiredMessage, null);
    }

    if (!payload.dateOfBirth) {
        return returnFormatter(false, manageDriverDateOfBirthRequiredMessage, null);
    }

    if (payload.dateOfBirth instanceof Date) {
        if (Number.isNaN(payload.dateOfBirth.getTime())) {
            return returnFormatter(false, manageDriverDateOfBirthRequiredMessage, null);
        }

        const today = new Date();
        let age = today.getFullYear() - payload.dateOfBirth.getFullYear();
        const m = today.getMonth() - payload.dateOfBirth.getMonth();
        if (m < 0 || (m === 0 && today.getDate() < payload.dateOfBirth.getDate())) {
            age--;
        }

        if (age < 18) {
            return returnFormatter(false, "Driver must be at least 18 years old.", null);
        }
    }

    if (!payload.gender || !genders.includes(payload.gender)) {
        return returnFormatter(false, manageDriverGenderInvalidMessage, null);
    }

    if (!payload.phoneNo) {
        return returnFormatter(false, manageDriverPhoneRequiredMessage, null);
    }

    payload.countryCode = normalizeDialCode(payload.countryCode, DEFAULT_COUNTRY_CODE);

    const phoneValidation = normalizePhoneWithCountryCode(payload.phoneNo, payload.countryCode, DEFAULT_COUNTRY_CODE);
    if (!phoneValidation.ok) {
        return returnFormatter(false, phoneValidation.message, null);
    }

    payload.phoneNo = phoneValidation.phoneNo;
    payload.countryCode = phoneValidation.countryCode;

    if (payload.email) {
        const emailValidation = validateRealEmailAddress(payload.email);
        if (!emailValidation.ok) {
            return returnFormatter(false, emailValidation.message || realEmailAddressInvalidMessage, null);
        }

        payload.email = emailValidation.value;
    }

    if (payload.cityId) {
        const city = await prisma.city.findUnique({
            where: { id: payload.cityId },
            select: { id: true },
        });

        if (!city) {
            return returnFormatter(false, manageDriverCityNotFoundMessage, null);
        }
    }

    return returnFormatter(true, null, payload);
};

const validateDriverUpdatePayload = async (payload) => {
    if (payload.firstName !== undefined && !payload.firstName) {
        return returnFormatter(false, manageDriverFirstNameRequiredMessage, null);
    }

    if (payload.lastName !== undefined && !payload.lastName) {
        return returnFormatter(false, manageDriverLastNameRequiredMessage, null);
    }

    if (payload.dateOfBirth instanceof Date) {
        if (Number.isNaN(payload.dateOfBirth.getTime())) {
            return returnFormatter(false, manageDriverDateOfBirthRequiredMessage, null);
        }

        const today = new Date();
        let age = today.getFullYear() - payload.dateOfBirth.getFullYear();
        const m = today.getMonth() - payload.dateOfBirth.getMonth();
        if (m < 0 || (m === 0 && today.getDate() < payload.dateOfBirth.getDate())) {
            age--;
        }

        if (age < 18) {
            return returnFormatter(false, "Driver must be at least 18 years old.", null);
        }
    }

    if (payload.gender !== undefined && (!payload.gender || !genders.includes(payload.gender))) {
        return returnFormatter(false, manageDriverGenderInvalidMessage, null);
    }

    if (payload.phoneNo !== undefined && !payload.phoneNo) {
        return returnFormatter(false, manageDriverPhoneRequiredMessage, null);
    }

    if (payload.countryCode !== undefined && !payload.countryCode) {
        return returnFormatter(false, manageDriverCountryCodeRequiredMessage, null);
    }

    if (payload.countryCode !== undefined) {
        payload.countryCode = normalizeDialCode(payload.countryCode, DEFAULT_COUNTRY_CODE);
    }

    if (payload.phoneNo !== undefined && payload.phoneNo !== null) {
        const phoneValidation = normalizePhoneWithCountryCode(
            payload.phoneNo,
            payload.countryCode || DEFAULT_COUNTRY_CODE,
            DEFAULT_COUNTRY_CODE
        );
        if (!phoneValidation.ok) {
            return returnFormatter(false, phoneValidation.message, null);
        }

        payload.phoneNo = phoneValidation.phoneNo;
        if (payload.countryCode === undefined) {
            payload.countryCode = phoneValidation.countryCode;
        }
    }

    if (payload.email) {
        const emailValidation = validateRealEmailAddress(payload.email);
        if (!emailValidation.ok) {
            return returnFormatter(false, emailValidation.message || realEmailAddressInvalidMessage, null);
        }

        payload.email = emailValidation.value;
    }

    if (payload.cityId) {
        const city = await prisma.city.findUnique({
            where: { id: payload.cityId },
            select: { id: true },
        });

        if (!city) {
            return returnFormatter(false, manageDriverCityNotFoundMessage, null);
        }
    }

    if (payload.status !== undefined && (!payload.status || !['ACTIVE', 'INACTIVE', 'SUSPENDED'].includes(payload.status))) {
        return returnFormatter(false, "Invalid driver status. Allowed values are ACTIVE, INACTIVE, SUSPENDED", null);
    }

    if (payload.password !== undefined && (!payload.password || String(payload.password).trim().length < 4)) {
        return returnFormatter(false, "Password must be at least 4 characters long", null);
    }

    return returnFormatter(true, null, payload);
};

const validateDriverActivityQuery = (query) => {
    const payload = manageDriverActivityQueryFormatter(query);
    const parsedId = driverIdSchema.safeParse(payload.driverId);

    if (!parsedId.success) {
        return returnFormatter(false, invalidManageDriverIdMessage, parsedId.error.issues);
    }

    const fromDateValid = payload.fromDate === undefined || !Number.isNaN(payload.fromDate?.getTime?.());
    const toDateValid = payload.toDate === undefined || !Number.isNaN(payload.toDate?.getTime?.());

    if (!fromDateValid || !toDateValid) {
        return returnFormatter(false, manageDriverDateRangeInvalidMessage, null);
    }

    if (payload.fromDate && payload.toDate && payload.fromDate > payload.toDate) {
        return returnFormatter(false, manageDriverDateRangeInvalidMessage, null);
    }

    return returnFormatter(true, null, payload);
};

const buildDateRangeWhere = (field, fromDate, toDate) => {
    const range = buildInclusiveDateRange(fromDate, toDate);
    if (!range) return {};

    return {
        [field]: range,
    };
};

const formatRideType = (booking) => {
    const typeMap = {
        NORMAL: "local",
        OUTSTATION: "outstation",
        AIRPORT: "airport",
        PARCEL: "parcel",
        RENTAL: "rental",
    };

    if (!booking?.bookingType) return "local";
    return typeMap[booking.bookingType] || String(booking.bookingType).toLowerCase();
};

const formatRideRoute = (booking) => {
    const pickup = booking?.pickupAddress || "N/A";
    const drop = booking?.dropAddress || "N/A";
    return `${pickup} -> ${drop}`;
};

const formatRideStatus = (status) => String(status || "").toLowerCase();

const buildDriverWhere = async ({
    search,
    status,
    merchantId,
    fromDate,
    toDate,
    minRating,
    maxRating,
    isMerchantOwnedOnly,
    isMerchantOwned,
    phoneNo,
    email,
    vehicleNo,
}) => {
    const where = {
        user: {
            is: {
                isDeleted: false,
                ...(merchantId ? { merchantId } : {}),
            },
        },
        ...(isMerchantOwnedOnly ? { isMerchantOwned: true } : {}),
        ...(isMerchantOwned !== undefined && isMerchantOwned !== ""
            ? { isMerchantOwned: isMerchantOwned === "true" || isMerchantOwned === true }
            : {}),
    };

    const createdRange = buildInclusiveDateRange(fromDate, toDate);
    if (createdRange) {
        where.createdAt = createdRange;
    }

    if (status === "ONLINE") {
        where.isOnline = true;
    } else if (directOnboardingFilterStatuses.includes(status)) {
        where.onboardingStatus = status;
    }

    if (minRating !== undefined || maxRating !== undefined) {
        where.bookings = {
            some: {
                ratingByPassenger: {
                    ...(minRating !== undefined ? { gte: minRating } : {}),
                    ...(maxRating !== undefined ? { lte: maxRating } : {}),
                },
            },
        };
    }

    if (phoneNo) {
        const cleanPhone = phoneNo.replace(/^\+91/, "").replace(/^91(?=\d{10}$)/, "").trim();
        where.AND = [
            ...(where.AND || []),
            {
                user: {
                    is: {
                        phoneNo: { contains: cleanPhone, mode: "insensitive" },
                    },
                },
            },
        ];
    }

    if (email) {
        where.AND = [
            ...(where.AND || []),
            {
                user: {
                    is: {
                        email: { contains: email.trim(), mode: "insensitive" },
                    },
                },
            },
        ];
    }

    if (vehicleNo) {
        const vNo = vehicleNo.trim();
        const matchingDriverVehicles = await prisma.driverVehicle.findMany({
            where: {
                vehicleNumber: { contains: vNo, mode: "insensitive" },
            },
            select: { driverId: true },
        });
        const matchedDriverIds = [...new Set(matchingDriverVehicles.map((dv) => dv.driverId).filter(Boolean))];

        where.AND = [
            ...(where.AND || []),
            {
                OR: [
                    { vehicle: { is: { vehiclePlateNo: { contains: vNo, mode: "insensitive" } } } },
                    ...(matchedDriverIds.length > 0 ? [{ driverId: { in: matchedDriverIds } }] : []),
                ],
            },
        ];
    }

    if (search) {
        const trimmedSearch = search.trim();
        const searchNumber = Number(trimmedSearch);
        const cleanPhone = trimmedSearch.replace(/^\+91/, "").replace(/^91(?=\d{10}$)/, "");

        // Multi-vehicle search matching DriverVehicle records
        const matchingDriverVehicles = await prisma.driverVehicle.findMany({
            where: {
                OR: [
                    { vehicleNumber: { contains: trimmedSearch, mode: "insensitive" } },
                    { brandName: { contains: trimmedSearch, mode: "insensitive" } },
                    { modelName: { contains: trimmedSearch, mode: "insensitive" } },
                    { vehicleCategory: { is: { name: { contains: trimmedSearch, mode: "insensitive" } } } },
                ],
            },
            select: { driverId: true },
        });
        const matchedDriverIds = [...new Set(matchingDriverVehicles.map((dv) => dv.driverId).filter(Boolean))];

        const searchOr = [
            { driverId: { contains: trimmedSearch, mode: "insensitive" } },
            { firstName: { contains: trimmedSearch, mode: "insensitive" } },
            { lastName: { contains: trimmedSearch, mode: "insensitive" } },
            { user: { is: { displayId: { contains: trimmedSearch, mode: "insensitive" } } } },
            { user: { is: { fullName: { contains: trimmedSearch, mode: "insensitive" } } } },
            { user: { is: { phoneNo: { contains: trimmedSearch, mode: "insensitive" } } } },
            ...(cleanPhone && cleanPhone !== trimmedSearch ? [{ user: { is: { phoneNo: { contains: cleanPhone, mode: "insensitive" } } } }] : []),
            { user: { is: { email: { contains: trimmedSearch, mode: "insensitive" } } } },
            { vehicle: { is: { vehiclePlateNo: { contains: trimmedSearch, mode: "insensitive" } } } },
            { vehicle: { is: { rcNo: { contains: trimmedSearch, mode: "insensitive" } } } },
            { city: { is: { name: { contains: trimmedSearch, mode: "insensitive" } } } },
            ...(!Number.isNaN(searchNumber) && searchNumber >= 0 && searchNumber <= 5 ? [{ bookings: { some: { ratingByPassenger: { equals: searchNumber } } } }] : []),
            ...(matchedDriverIds.length > 0 ? [{ driverId: { in: matchedDriverIds } }] : []),
        ];

        where.AND = [
            ...(where.AND || []),
            {
                OR: searchOr,
            },
        ];
    }

    return where;
};

const getOrderBy = (sortBy, sortOrder) => {
    if (sortBy === "name") return { firstName: sortOrder };
    if (sortBy === "status") return { status: sortOrder };
    if (sortBy === "online") return { isOnline: sortOrder };
    return { createdAt: sortOrder };
};

const buildDriverListItem = (driver, statMap, documentSummary, vehicleInfo = {}) => {
    const stats = statMap.get(driver.driverId) || {
        trips: 0,
        rating: 0,
        earnings: 0,
    };

    return manageDriverListItemFormatter({
        driverId: driver.driverId,
        displayId: driver.user?.displayId || driver.driverId,
        name: driver.user?.fullName || [driver.firstName, driver.lastName].filter(Boolean).join(" "),
        email: driver.user?.email || null,
        phoneNo: driver.user?.phoneNo || null,
        vehicleNo: vehicleInfo?.vehicleNo || driver.vehicle?.vehiclePlateNo || null,
        vehicleCategory: vehicleInfo?.vehicleCategory || driver.vehicle?.vehicleCategory?.name || null,
        vehicleModel: vehicleInfo?.vehicleModel || driver.vehicle?.vehicleModel || null,
        vehicleBrand: vehicleInfo?.vehicleBrand || null,
        trips: stats.trips,
        rating: stats.rating,
        earnings: stats.earnings,
        status: deriveManageDriverStatus(driver, documentSummary),
        onboardingStatus: driver.onboardingStatus || null,
        isOnline: Boolean(driver.isOnline),
        isMerchantOwned: Boolean(driver.isMerchantOwned),
        onboardingDateTime: driver.approvedAt || driver.createdAt || null,
    });
};

const createAuditLog = async (tx, adminUser, action, entityId, oldValue, newValue) => {
    const performedBy = typeof adminUser === 'string' ? adminUser : adminUser?.uid || null;
    const merchantId = adminUser?.merchantId || oldValue?.user?.merchantId || null;

    await writeMerchantAuditLog(tx, {
        merchantId,
        action,
        entityId,
        oldValue,
        newValue,
        performedBy,
    });
};

const getDriverStatsMap = async () => {
    const stats = await prisma.booking.groupBy({
        by: ["driverId"],
        where: {
            driverId: { not: null },
            status: "COMPLETED",
        },
        _count: {
            bookingId: true,
        },
        _sum: {
            finalFare: true,
        },
        _avg: {
            ratingByPassenger: true,
        },
    });

    return new Map(
        stats
            .filter((item) => item.driverId)
            .map((item) => [
                item.driverId,
                {
                    trips: item._count?.bookingId || 0,
                    rating: Number((item._avg?.ratingByPassenger || 0).toFixed(1)),
                    earnings: toNumber(item._sum?.finalFare),
                },
            ]),
    );
};

const calculateDriverGrowth = (current, previous) => {
    if (previous === 0) return current > 0 ? 100 : 0;
    return Number((((current - previous) / previous) * 100).toFixed(1));
};

const getDriversCountStats = async (merchantId = null) => {
    const baseWhere = {
        user: {
            is: {
                isDeleted: false,
                ...(merchantId ? { merchantId } : {}),
            },
        },
    };

    const now = new Date();
    const currentMonthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const lastMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);

    const previousMonthWhere = { ...baseWhere, createdAt: { gte: lastMonthStart, lt: currentMonthStart } };
    const currentMonthWhere = { ...baseWhere, createdAt: { gte: currentMonthStart } };

    const [drivers, ratingAggregate, lastMonthCount, currentMonthCount] = await Promise.all([
        prisma.driverProfile.findMany({
            where: baseWhere,
            select: {
                driverId: true,
                status: true,
                onboardingStatus: true,
                isBlockedByAdmin: true,
                isOnline: true,
            },
        }),
        prisma.booking.aggregate({
            where: {
                driverId: { not: null },
                status: "COMPLETED",
                ...(merchantId
                    ? {
                        driver: {
                            is: {
                                user: {
                                    is: {
                                        merchantId,
                                    },
                                },
                            },
                        },
                    }
                    : {}),
            },
            _avg: {
                ratingByPassenger: true,
            },
        }),
        prisma.driverProfile.count({ where: previousMonthWhere }),
        prisma.driverProfile.count({ where: currentMonthWhere }),
    ]);

    const documentSummaryMap = await getBatchDriverDocumentSummaries(drivers.map((driver) => driver.driverId));

    let approvedDrivers = 0;
    let pendingDrivers = 0;
    let rejectedDrivers = 0;
    let blockedDrivers = 0;
    let onlineDrivers = 0;

    drivers.forEach((driver) => {
        const derivedStatus = deriveManageDriverStatus(driver, documentSummaryMap.get(driver.driverId));

        if (derivedStatus === "approved") approvedDrivers += 1;
        else if (derivedStatus === "rejected") rejectedDrivers += 1;
        else if (derivedStatus === "blocked") blockedDrivers += 1;
        else pendingDrivers += 1;

        if (driver.isOnline && derivedStatus === "approved") {
            onlineDrivers += 1;
        }
    });

    return {
        totalDrivers: drivers.length,
        approvedDrivers,
        pendingDrivers,
        rejectedDrivers,
        blockedDrivers,
        onlineDrivers,
        avgRating: Number((ratingAggregate._avg.ratingByPassenger || 0).toFixed(1)),
        totalDriversGrowth: calculateDriverGrowth(currentMonthCount, lastMonthCount),
    };
};

const getDriversRows = async (query, includePagination = true, merchantId = null, isMerchantOwnedOnly = false) => {
    const formattedQuery = manageDriversListFormatter(query);

    if (!listStatuses.includes(formattedQuery.status)) {
        return returnFormatter(false, manageDriverStatusInvalidMessage, null);
    }

    const where = await buildDriverWhere({ ...formattedQuery, isMerchantOwned: query?.isMerchantOwned, merchantId, isMerchantOwnedOnly });
    const statsMap = await getDriverStatsMap();
    const needsComputedSort = ["trips", "rating", "earnings", "status", "online"].includes(formattedQuery.sortBy);
    const needsDerivedStatusFiltering = !["ALL", "ONLINE", ...directOnboardingFilterStatuses].includes(formattedQuery.status);
    const needsRatingFiltering = formattedQuery.minRating !== undefined || formattedQuery.maxRating !== undefined;
    const useInMemoryPagination = needsComputedSort || needsDerivedStatusFiltering || needsRatingFiltering;
    const skip = includePagination && !useInMemoryPagination ? (formattedQuery.page - 1) * formattedQuery.limit : undefined;
    const take = includePagination && !useInMemoryPagination ? formattedQuery.limit : undefined;

    const drivers = await prisma.driverProfile.findMany({
        where,
        include: {
            user: {
                select: {
                    uid: true,
                    displayId: true,
                    fullName: true,
                    email: true,
                    phoneNo: true,
                    countryCode: true,
                    profileImage: true,
                    merchantId: true,
                    wallet: {
                        select: {
                            balance: true,
                        },
                    },
                },
            },
            vehicle: {
                select: {
                    vehiclePlateNo: true,
                    vehicleModel: true,
                    vehicleCategory: {
                        select: {
                            name: true,
                        },
                    },
                },
            },
            city: {
                select: {
                    id: true,
                    name: true,
                },
            },
        },
        orderBy: getOrderBy(formattedQuery.sortBy, formattedQuery.sortOrder),
        ...(skip !== undefined ? { skip } : {}),
        ...(take !== undefined ? { take } : {}),
    });

    const driverIds = drivers.map((driver) => driver.driverId);
    const documentSummaryMap = await getBatchDriverDocumentSummaries(driverIds);

    const driverVehicles = driverIds.length > 0
        ? await prisma.driverVehicle.findMany({
            where: { driverId: { in: driverIds } },
            orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }],
            select: {
                driverId: true,
                vehicleNumber: true,
                brandName: true,
                modelName: true,
                vehicleCategory: {
                    select: {
                        name: true,
                    },
                },
            },
        })
        : [];

    const vehicleMap = new Map();
    for (const dv of driverVehicles) {
        if (!vehicleMap.has(dv.driverId)) {
            vehicleMap.set(dv.driverId, {
                vehicleNo: dv.vehicleNumber || null,
                vehicleCategory: dv.vehicleCategory?.name || null,
                vehicleModel: dv.modelName || null,
                vehicleBrand: dv.brandName || null,
            });
        }
    }

    const items = drivers.map((driver) => {
        const vInfo = vehicleMap.get(driver.driverId) || {
            vehicleNo: driver.vehicle?.vehiclePlateNo || null,
            vehicleCategory: driver.vehicle?.vehicleCategory?.name || null,
            vehicleModel: driver.vehicle?.vehicleModel || null,
            vehicleBrand: null,
        };
        return buildDriverListItem(
            driver,
            statsMap,
            documentSummaryMap.get(driver.driverId),
            vInfo,
        );
    });

    let filteredItems =
        ["ALL", ...directOnboardingFilterStatuses].includes(formattedQuery.status)
            ? items
            : formattedQuery.status === "ONLINE"
                ? items.filter((item) => item.isOnline)
            : items.filter((item) => item.status.toUpperCase() === formattedQuery.status);

    if (formattedQuery.minRating !== undefined) {
        filteredItems = filteredItems.filter((item) => item.rating >= formattedQuery.minRating);
    }
    if (formattedQuery.maxRating !== undefined) {
        filteredItems = filteredItems.filter((item) => item.rating <= formattedQuery.maxRating);
    }

    if (needsComputedSort) {
        filteredItems.sort((a, b) => {
            if (formattedQuery.sortBy === "status") {
                const aValue = String(a.status || "");
                const bValue = String(b.status || "");
                return formattedQuery.sortOrder === "asc"
                    ? aValue.localeCompare(bValue)
                    : bValue.localeCompare(aValue);
            }

            if (formattedQuery.sortBy === "online") {
                const aValue = Number(Boolean(a.isOnline));
                const bValue = Number(Boolean(b.isOnline));
                return formattedQuery.sortOrder === "asc" ? aValue - bValue : bValue - aValue;
            }

            const aValue = Number(a[formattedQuery.sortBy] || 0);
            const bValue = Number(b[formattedQuery.sortBy] || 0);
            return formattedQuery.sortOrder === "asc" ? aValue - bValue : bValue - aValue;
        });
    }

    const allItems = includePagination && useInMemoryPagination
        ? filteredItems.slice((formattedQuery.page - 1) * formattedQuery.limit, formattedQuery.page * formattedQuery.limit)
        : filteredItems;

    const total = includePagination && !useInMemoryPagination
        ? await prisma.driverProfile.count({ where })
        : filteredItems.length;

    return returnFormatter(true, manageDriversListSuccessMessage, {
        stats: await getDriversCountStats(merchantId),
        items: allItems,
        pagination: includePagination ? {
            page: formattedQuery.page,
            limit: formattedQuery.limit,
            total,
            totalPages: Math.ceil(total / formattedQuery.limit) || 1,
        } : null,
    });
};

const formatDriverVehicleDetail = (vehicle) => ({
    driverVehicleId: vehicle.driverVehicleId,
    id: vehicle.driverVehicleId,
    brandName: vehicle.brandName,
    modelName: vehicle.modelName,
    vehicleNumber: vehicle.vehicleNumber,
    manufacturingYear: vehicle.manufacturingYear,
    color: vehicle.color,
    isDefault: Boolean(vehicle.isDefault),
    isActiveForRide: Boolean(vehicle.isActiveForRide),
    approvalStatus: vehicle.approvalStatus,
    operationalStatus: vehicle.operationalStatus,
    category: vehicle.vehicleCategory ? {
        id: vehicle.vehicleCategory.id,
        name: vehicle.vehicleCategory.name,
        vehicleType: vehicle.vehicleCategory.vehicleType,
        icon: vehicle.vehicleCategory.vehicleIcon || vehicle.vehicleCategory.vehicleImage || null,
    } : null,
});

const getDriverDetailRow = async (driverId) => {
    const profile = await prisma.driverProfile.findUnique({
        where: { driverId: driverId },
        include: {
            user: {
                select: {
                    uid: true,
                    displayId: true,
                    fullName: true,
                    email: true,
                    phoneNo: true,
                    countryCode: true,
                    profileImage: true,
                    merchantId: true,
                    wallet: {
                        select: {
                            balance: true,
                        },
                    },
                },
            },
            city: {
                select: {
                    id: true,
                    name: true,
                },
            },
            bankDetail: true,
        },
    });

    if (!profile?.user) {
        return null;
    }

    const [tripStats, recentTrips, activityLogs, completedTrips, cancelledTrips, completedBookings, driverVehicles] = await Promise.all([
        prisma.booking.aggregate({
            where: {
                driverId,
            },
            _count: {
                bookingId: true,
            },
            _avg: {
                ratingByPassenger: true,
            },
            _sum: {
                finalFare: true,
            },
        }),
        prisma.booking.findMany({
            where: {
                driverId,
            },
            orderBy: {
                createdAt: "desc",
            },
            take: 5,
            select: {
                bookingId: true,
                displayId: true,
                bookingType: true,
                pickupAddress: true,
                dropAddress: true,
                finalFare: true,
                status: true,
                createdAt: true,
            },
        }),
        prisma.driverActivityLog.findMany({
            where: {
                driverId,
            },
            orderBy: {
                createdAt: "desc",
            },
            take: 10,
            select: {
                id: true,
                onlineAt: true,
                offlineAt: true,
                createdAt: true,
            },
        }),
        prisma.booking.count({
            where: {
                driverId,
                status: "COMPLETED",
            },
        }),
        prisma.booking.count({
            where: {
                driverId,
                status: "CANCELED",
            },
        }),
        prisma.booking.findMany({
            where: {
                driverId,
                status: "COMPLETED",
            },
            select: {
                finalFare: true,
                fare: true,
                subtotal: true,
                tipAmount: true,
                pricingSnapshot: true,
            },
        }),
        profile.vehicleId
            ? prisma.driverVehicle.findMany({
                where: {
                    driverId,
                    driverVehicleId: profile.vehicleId,
                },
                include: {
                    vehicleCategory: {
                        select: {
                            id: true,
                            name: true,
                            vehicleType: true,
                            vehicleIcon: true,
                            vehicleImage: true,
                            seatingCapacity: true,
                        },
                    },
                },
                orderBy: [
                    { isDefault: "desc" },
                    { createdAt: "desc" },
                ],
            })
            : Promise.resolve([]),
    ]);

    let commissionPaid = 0;
    for (const b of completedBookings) {
        const grossAmount = toNumber(b.finalFare ?? b.fare ?? b.subtotal ?? 0) + toNumber(b.tipAmount ?? 0);
        const rate = b.pricingSnapshot?.revenue?.commissionRate 
            ?? profile.commissionRate 
            ?? 0;
        commissionPaid = toRound2(commissionPaid + ((grossAmount * toNumber(rate)) / 100));
    }

    const approvedAt = resolveDriverDocumentApprovalCutoff(profile);
    const personalDocState = await getMerchantDocumentState({
        merchantId: profile.user.merchantId,
        ownerId: driverId,
        targetType: "DRIVER",
        approvedAt,
    });

    const vehicleDocStates = [];
    const vehicleDocItems = [];
    for (const vehicle of driverVehicles) {
        const vState = await getMerchantDocumentState({
            merchantId: profile.user.merchantId,
            ownerId: vehicle.driverVehicleId,
            targetType: "VEHICLE",
            filters: {
                vehicleCategoryId: vehicle.vehicleCategoryId,
            },
            approvedAt,
        });
        if (vState) {
            vehicleDocStates.push(vState);
            if (Array.isArray(vState.items)) {
                vehicleDocItems.push(
                    ...vState.items.map((item) => ({
                        ...item,
                        vehicleId: vehicle.driverVehicleId,
                        vehicleNumber: vehicle.vehicleNumber,
                    }))
                );
            }
        }
    }

    const aggregatedSummary = {
        overallStatus: "APPROVED",
        totalRequired: personalDocState.summary?.totalRequired || 0,
        uploadedRequired: personalDocState.summary?.uploadedRequired || 0,
        approvedRequired: personalDocState.summary?.approvedRequired || 0,
        pendingRequired: personalDocState.summary?.pendingRequired || 0,
        rejectedRequired: personalDocState.summary?.rejectedRequired || 0,
        missingRequired: personalDocState.summary?.missingRequired || 0,
        allRequiredUploaded: Boolean(personalDocState.summary?.allRequiredUploaded),
        allRequiredApproved: Boolean(personalDocState.summary?.allRequiredApproved),
        blockingDocuments: [...(personalDocState.summary?.blockingDocuments || [])],
    };

    for (const vState of vehicleDocStates) {
        if (!vState?.summary) continue;
        aggregatedSummary.totalRequired += vState.summary.totalRequired || 0;
        aggregatedSummary.uploadedRequired += vState.summary.uploadedRequired || 0;
        aggregatedSummary.approvedRequired += vState.summary.approvedRequired || 0;
        aggregatedSummary.pendingRequired += vState.summary.pendingRequired || 0;
        aggregatedSummary.rejectedRequired += vState.summary.rejectedRequired || 0;
        aggregatedSummary.missingRequired += vState.summary.missingRequired || 0;
        aggregatedSummary.allRequiredUploaded =
            aggregatedSummary.allRequiredUploaded && Boolean(vState.summary.allRequiredUploaded);
        aggregatedSummary.allRequiredApproved =
            aggregatedSummary.allRequiredApproved && Boolean(vState.summary.allRequiredApproved);
        if (Array.isArray(vState.summary.blockingDocuments)) {
            aggregatedSummary.blockingDocuments.push(...vState.summary.blockingDocuments);
        }
    }

    if (aggregatedSummary.rejectedRequired > 0) {
        aggregatedSummary.overallStatus = "REJECTED";
    } else if (aggregatedSummary.allRequiredApproved && aggregatedSummary.totalRequired > 0) {
        aggregatedSummary.overallStatus = "APPROVED";
    } else if (aggregatedSummary.allRequiredUploaded && aggregatedSummary.totalRequired > 0) {
        aggregatedSummary.overallStatus = "PENDING";
    } else if (aggregatedSummary.uploadedRequired > 0) {
        aggregatedSummary.overallStatus = "PENDING";
    } else {
        aggregatedSummary.overallStatus = aggregatedSummary.totalRequired === 0 ? "APPROVED" : "PENDING";
    }

    const combinedDocuments = [
        ...(personalDocState.items || []),
        ...vehicleDocItems,
    ];

    return manageDriverDetailFormatter({
        driverId: profile.driverId,
        displayId: profile.user.displayId || profile.driverId,
        firstName: profile.firstName,
        lastName: profile.lastName,
        name: profile.user.fullName || [profile.firstName, profile.lastName].filter(Boolean).join(" "),
        email: profile.user.email,
        phoneNo: profile.user.phoneNo,
        countryCode: profile.user.countryCode,
        phone: getPhoneDisplay(profile.user.countryCode, profile.user.phoneNo),
        profilePic: profile.user.profileImage || profile.profilePic || null,
        cityId: profile.cityId,
        city: profile.city?.name || null,
        dateOfBirth: profile.dateOfBirth,
        gender: profile.gender,
        status: deriveManageDriverStatus(profile, aggregatedSummary),
        rawStatus: profile.status,
        onboardingStatus: profile.onboardingStatus,
        isOnline: Boolean(profile.isOnline),
        isAvailable: Boolean(profile.isAvailable),
        isMerchantOwned: Boolean(profile.isMerchantOwned),
        isBlockedByAdmin: Boolean(profile.isBlockedByAdmin),
        blockReason: profile.blockReason || null,
        approvedAt: profile.approvedAt || null,
        approvedBy: profile.approvedBy || null,
        joinedAt: profile.createdAt,
        walletBalance: toNumber(profile.user.wallet?.balance),
        bankDetails: formatBankDetails(profile.bankDetail),
        stats: {
            totalTrips: tripStats._count?.bookingId || 0,
            completedTrips,
            cancelledTrips,
            avgRating: Number((tripStats._avg?.ratingByPassenger || 0).toFixed(1)),
            earnings: toNumber(tripStats._sum?.finalFare),
            commissionPaid: toNumber(commissionPaid),
            walletBalance: toNumber(profile.user.wallet?.balance),
        },
        currentVehicle: driverVehicles[0] ? formatDriverVehicleDetail(driverVehicles[0]) : null,
        vehicles: driverVehicles.map(formatDriverVehicleDetail),
        documentSummary: aggregatedSummary,
        documents: combinedDocuments,
        personalDocuments: personalDocState.items || [],
        vehicleDocuments: vehicleDocItems,
        recentTrips: recentTrips.map((trip) => ({
            bookingId: trip.bookingId,
            displayId: trip.displayId || trip.bookingId,
            route: [trip.pickupAddress, trip.dropAddress].filter(Boolean).join(" -> ") || null,
            type: String(trip.bookingType || "").toLowerCase(),
            fare: toNumber(trip.finalFare),
            status: String(trip.status || "").toLowerCase(),
            createdAt: trip.createdAt,
        })),
        activityLogs,
    });
};

export const getManageDriversHelper = async (query, merchantId = null) => {
    try {
        return await getDriversRows(query, true, merchantId);
    } catch (error) {
        console.error("getManageDriversHelper error :", error);
        return returnFormatter(false, "Failed to fetch drivers", error);
    }
};

export const getMerchantOwnedDriversHelper = async (query, merchantId = null) => {
    try {
        return await getDriversRows(query, false, merchantId, true);
    } catch (error) {
        console.error("getMerchantOwnedDriversHelper error :", error);
        return returnFormatter(false, "Failed to fetch merchant owned drivers", error);
    }
};

export const getManageDriverDetailHelper = async (targetDriverId, merchantId = null) => {
    try {
        const parsedId = driverIdSchema.safeParse(targetDriverId);
        if (!parsedId.success) {
            return returnFormatter(false, invalidManageDriverIdMessage, parsedId.error.issues);
        }

        const scopedDriver = await prisma.driverProfile.findFirst({
            where: {
                driverId: targetDriverId,
                ...(merchantId
                    ? {
                        user: {
                            is: {
                                merchantId,
                            },
                        },
                    }
                    : {}),
            },
            select: {
                driverId: true,
            },
        });

        if (!scopedDriver) {
            return returnFormatter(false, manageDriverNotFoundMessage, null);
        }

        const driver = await getDriverDetailRow(targetDriverId);
        if (!driver) {
            return returnFormatter(false, manageDriverNotFoundMessage, null);
        }

        return returnFormatter(true, manageDriverDetailSuccessMessage, driver);
    } catch (error) {
        console.error("getManageDriverDetailHelper error :", error);
        return returnFormatter(false, "Failed to fetch driver details", error);
    }
};

export const exportManageDriversHelper = async (query, merchantId = null) => {
    try {
        const result = await getDriversRows(query, false, merchantId);
        if (!result.status) return result;
        return returnFormatter(true, manageDriverExportSuccessMessage, result.data.items);
    } catch (error) {
        console.error("exportManageDriversHelper error :", error);
        return returnFormatter(false, "Failed to export drivers", error);
    }
};

export const createManageDriverHelper = async (body, adminUser, merchantId = null) => {
    try {
        const payload = manageDriverCreateFormatter(body);
        const validationResult = await validateDriverCreatePayload(payload);

        if (!validationResult.status) {
            return validationResult;
        }

        const existingPhoneUser = await prisma.user.findFirst({
            where: {
                phoneNo: { in: buildPhoneLookupCandidates(payload.phoneNo, payload.countryCode, DEFAULT_COUNTRY_CODE) },
                userRole: 'DRIVER',
                ...(merchantId ? { merchantId } : {}),
                isDeleted: false,
            },
            select: { uid: true },
        });

        if (existingPhoneUser) {
            return returnFormatter(false, manageDriverPhoneAlreadyExistsMessage, null);
        }

        if (payload.email) {
            const existingEmailUser = await prisma.user.findFirst({
                where: {
                    email: payload.email,
                    userRole: 'DRIVER',
                    ...(merchantId ? { merchantId } : {}),
                    isDeleted: false,
                },
                select: { uid: true },
            });

            if (existingEmailUser) {
                return returnFormatter(false, manageDriverEmailAlreadyExistsMessage, null);
            }
        }

        const displayId = await generateUniqueDriverDisplayId(prisma);

        // Determine plain password (provided or auto-generated)
        const plainPassword = payload.email
            ? (payload.password || generateRandomPassword())
            : payload.password || null;

        const hashedPassword = plainPassword
            ? await bcrypt.hash(plainPassword, 10)
            : null;

        const getUniqueDriverReferralCode = async (name = '') => {
            let referralCode;
            let isUnique = false;
            while (!isUnique) {
                referralCode = generateDriverReferralCodeFormatter(name || 'DRIVER');
                const existingUser = await prisma.user.findUnique({
                    where: { referralCode },
                });
                if (!existingUser) {
                    isUnique = true;
                }
            }
            return referralCode;
        };

        const referralCode = await getUniqueDriverReferralCode(payload.firstName);

        const createdDriver = await prisma.$transaction(async (tx) => {
            const user = await tx.user.create({
                data: createDriverUserFormatter({
                    ...payload,
                    displayId,
                    merchantId,
                    hashedPassword,
                    referralCode,
                }),
                select: {
                    uid: true,
                },
            });
            const createdDriverId = user.uid;

            await tx.driverProfile.create({
                data: {
                    ...createDriverProfileFormatter({
                        uid: createdDriverId,
                        ...payload,
                    }),
                    status: "ACTIVE",
                    onboardingStatus: "COMPLETED",
                    isMerchantOwned: true,
                    approvedAt: new Date(),
                    approvedBy: resolveAdminUserId(adminUser),
                },
            });

            await createAuditLog(tx, adminUser, "CREATE_DRIVER", createdDriverId, null, {
                displayId,
                firstName: payload.firstName,
                lastName: payload.lastName,
                email: payload.email || null,
                phoneNo: payload.phoneNo,
                cityId: payload.cityId || null,
            });

            return user;
        });

        // Send welcome email with credentials if email is provided
        if (payload.email) {
            sendDriverWelcomeEmail({
                to: payload.email,
                fullName: `${payload.firstName || ''} ${payload.lastName || ''}`.trim(),
                email: payload.email,
                password: plainPassword,
                merchantId,
            }).catch((err) => console.error('sendDriverWelcomeEmail error:', err));
        }

        return returnFormatter(
            true,
            manageDriverCreateSuccessMessage,
            await getDriverDetailRow(createdDriver.uid),
        );
    } catch (error) {
        console.error("createManageDriverHelper error :", error);
        return returnFormatter(false, "Failed to create driver", error);
    }
};

export const updateManageDriverHelper = async (targetDriverId, body, adminUser, merchantId = null) => {
    try {
        const parsedId = driverIdSchema.safeParse(targetDriverId);
        if (!parsedId.success) {
            return returnFormatter(false, invalidManageDriverIdMessage, parsedId.error.issues);
        }

        const payload = manageDriverUpdateFormatter(body);
        const validationResult = await validateDriverUpdatePayload(payload);
        if (!validationResult.status) {
            return validationResult;
        }

        const existingProfile = await prisma.driverProfile.findUnique({
            where: { driverId: targetDriverId },
            include: {
                user: {
                    select: {
                        uid: true,
                        email: true,
                        phoneNo: true,
                        countryCode: true,
                        merchantId: true,
                    },
                },
            },
        });

        if (!existingProfile?.user || (merchantId && existingProfile.user.merchantId !== merchantId)) {
            return returnFormatter(false, manageDriverNotFoundMessage, null);
        }

        const userUpdateData = updateDriverUserFormatter(payload);
        const profileUpdateData = updateDriverProfileFormatter(payload);

        // Sync fullName if firstName or lastName is updated
        if (payload.firstName !== undefined || payload.lastName !== undefined) {
            const newFirstName = payload.firstName !== undefined ? payload.firstName : existingProfile.firstName;
            const newLastName = payload.lastName !== undefined ? payload.lastName : existingProfile.lastName;
            userUpdateData.fullName = [newFirstName, newLastName].filter(Boolean).join(" ");
        }

        // Sync profileImage on User model if profilePic is updated
        if (payload.profilePic !== undefined) {
            userUpdateData.profileImage = payload.profilePic || null;
        }

        // Handle status update
        if (payload.status !== undefined) {
            profileUpdateData.status = payload.status;
        }

        // Handle password update
        if (payload.password !== undefined && payload.password !== null) {
            userUpdateData.password = await bcrypt.hash(payload.password, 10);
        }

        if (Object.keys(userUpdateData).length === 0 && Object.keys(profileUpdateData).length === 0) {
            return returnFormatter(false, manageDriverNoUpdateDataMessage, null);
        }

        if (payload.phoneNo && payload.phoneNo !== existingProfile.user.phoneNo) {
            const existingPhoneUser = await prisma.user.findFirst({
                where: {
                    phoneNo: { in: buildPhoneLookupCandidates(payload.phoneNo, payload.countryCode || existingProfile.user.countryCode, DEFAULT_COUNTRY_CODE) },
                    userRole: 'DRIVER',
                    ...(merchantId ? { merchantId } : {}),
                    isDeleted: false,
                    NOT: { uid: targetDriverId },
                },
                select: { uid: true },
            });

            if (existingPhoneUser) {
                return returnFormatter(false, manageDriverPhoneAlreadyExistsMessage, null);
            }
        }

        if (payload.email && payload.email !== existingProfile.user.email) {
            const existingEmailUser = await prisma.user.findFirst({
                where: {
                    email: payload.email,
                    userRole: 'DRIVER',
                    ...(merchantId ? { merchantId } : {}),
                    isDeleted: false,
                    NOT: { uid: targetDriverId },
                },
                select: { uid: true },
            });

            if (existingEmailUser) {
                return returnFormatter(false, manageDriverEmailAlreadyExistsMessage, null);
            }
        }

        await prisma.$transaction(async (tx) => {
            if (Object.keys(userUpdateData).length > 0) {
                await tx.user.update({
                    where: { uid: targetDriverId },
                    data: userUpdateData,
                });
            }

            if (Object.keys(profileUpdateData).length > 0) {
                await tx.driverProfile.update({
                    where: { driverId: targetDriverId },
                    data: profileUpdateData,
                });
            }

            await createAuditLog(tx, adminUser, "UPDATE_DRIVER", targetDriverId, {
                email: existingProfile.user.email,
                phoneNo: existingProfile.user.phoneNo,
                countryCode: existingProfile.user.countryCode,
                firstName: existingProfile.firstName,
                lastName: existingProfile.lastName,
                profilePic: existingProfile.profilePic,
                cityId: existingProfile.cityId,
            }, {
                ...payload,
            });
        });

        return returnFormatter(true, manageDriverUpdateSuccessMessage, await getDriverDetailRow(targetDriverId));
    } catch (error) {
        console.error("updateManageDriverHelper error :", error);
        return returnFormatter(false, "Failed to update driver", error);
    }
};

export const getManageDriverRideHistoryHelper = async (query, includePagination = true, merchantId = null) => {
    try {
        const validationResult = validateDriverActivityQuery(query);
        if (!validationResult.status) return validationResult;

        const { driverId, fromDate, toDate, page, limit, bookingType } = validationResult.data;
        const driver = await prisma.driverProfile.findUnique({
            where: { driverId: driverId },
            select: {
                driverId: true,
                user: {
                    select: {
                        merchantId: true,
                    },
                },
            },
        });

        if (!driver || (merchantId && driver.user?.merchantId !== merchantId)) {
            return returnFormatter(false, manageDriverNotFoundMessage, null);
        }

        const where = {
            driverId,
            ...buildDateRangeWhere("createdAt", fromDate, toDate),
            ...(bookingType ? { bookingType } : {}),
        };

        const [rides, total] = await Promise.all([
            prisma.booking.findMany({
                where,
                orderBy: { createdAt: "desc" },
                ...(includePagination ? { skip: (page - 1) * limit, take: limit } : {}),
                select: {
                    bookingId: true,
                    displayId: true,
                    pickupAddress: true,
                    dropAddress: true,
                    bookingType: true,
                    finalFare: true,
                    status: true,
                    createdAt: true,
                    passenger: {
                        select: {
                            user: {
                                select: {
                                    fullName: true,
                                },
                            },
                        },
                    },
                },
            }),
            prisma.booking.count({ where }),
        ]);

        const items = rides.map((ride) => manageDriverRideHistoryItemFormatter({
            bookingId: ride.bookingId,
            displayId: ride.displayId || ride.bookingId,
            riderName: ride.passenger?.user?.fullName || "N/A",
            route: formatRideRoute(ride),
            type: formatRideType(ride),
            fare: toNumber(ride.finalFare),
            status: formatRideStatus(ride.status),
            date: ride.createdAt,
        }));

        return returnFormatter(true, manageDriverRideHistorySuccessMessage, {
            items,
            pagination: includePagination ? {
                page,
                limit,
                total,
                totalPages: Math.ceil(total / limit) || 1,
            } : null,
        });
    } catch (error) {
        console.error("getManageDriverRideHistoryHelper error :", error);
        return returnFormatter(false, "Failed to fetch driver ride history", error);
    }
};

export const exportManageDriverRideHistoryHelper = async (query, merchantId = null) => {
    try {
        const result = await getManageDriverRideHistoryHelper(query, false, merchantId);
        if (!result.status) return result;
        return returnFormatter(true, manageDriverRideHistoryExportSuccessMessage, result.data.items);
    } catch (error) {
        console.error("exportManageDriverRideHistoryHelper error :", error);
        return returnFormatter(false, "Failed to export driver ride history", error);
    }
};

export const approveManageDriverHelper = async (body, adminUser, merchantId = null) => {
    try {
        const payload = manageDriverActionFormatter(body);
        const parsedId = driverIdSchema.safeParse(payload.driverId);
        if (!parsedId.success) {
            return returnFormatter(false, invalidManageDriverIdMessage, parsedId.error.issues);
        }

        const driver = await prisma.driverProfile.findUnique({
            where: { driverId: payload.driverId },
            select: {
                driverId: true,
                status: true,
                onboardingStatus: true,
                isBlockedByAdmin: true,
                user: {
                    select: {
                        merchantId: true,
                    },
                },
            },
        });

        if (!driver || (merchantId && driver.user?.merchantId !== merchantId)) {
            return returnFormatter(false, manageDriverNotFoundMessage, null);
        }

        const docSummaryMap = await getBatchDriverDocumentSummaries([payload.driverId]);
        const docSummary = docSummaryMap.get(payload.driverId);

        if (
            driver.status === "ACTIVE" &&
            driver.onboardingStatus === "COMPLETED" &&
            !driver.isBlockedByAdmin &&
            docSummary?.allRequiredApproved
        ) {
            return returnFormatter(false, manageDriverAlreadyApprovedMessage, null);
        }

        await prisma.$transaction(async (tx) => {
            const driverDocs = await tx.merchantDriverDocument.findMany({
                where: {
                    driverId: payload.driverId,
                    merchantId: driver.user?.merchantId || null,
                    status: { not: "APPROVED" }
                }
            });

            for (const doc of driverDocs) {
                await tx.merchantDriverDocument.update({
                    where: { documentId: doc.documentId },
                    data: {
                        status: "APPROVED",
                        reviewedBy: resolveAdminUserId(adminUser),
                        reviewedAt: new Date(),
                        rejectionReason: null,
                    }
                });

                await createMerchantDocumentReviewLog(tx, "DRIVER", {
                    documentId: doc.documentId,
                    oldStatus: doc.status,
                    newStatus: "APPROVED",
                    actionBy: resolveAdminUserId(adminUser),
                    remarks: "Auto-approved during driver onboarding approval",
                });
            }

            // Activate driver vehicles and ensure linked to driver profile
            const vehicles = await tx.driverVehicle.findMany({
                where: { driverId: payload.driverId },
            });
            for (const v of vehicles) {
                const isAlreadyFullyActive =
                    v.approvalStatus === "APPROVED" &&
                    v.operationalStatus === "ACTIVE" &&
                    v.isActiveForRide === true &&
                    v.isDefault === true &&
                    v.isOnlineEligible === true;

                if (!isAlreadyFullyActive) {
                    await tx.driverVehicle.update({
                        where: { driverVehicleId: v.driverVehicleId },
                        data: {
                            approvalStatus: "APPROVED",
                            operationalStatus: "ACTIVE",
                            isActiveForRide: true,
                            isDefault: true,
                            isOnlineEligible: true,
                            approvedBy: resolveAdminUserId(adminUser) || "MERCHANT",
                            approvedAt: new Date(),
                            rejectionReason: null,
                        },
                    });

                    await tx.driverVehicleApprovalLog.create({
                        data: {
                            driverVehicleId: v.driverVehicleId,
                            actionBy: resolveAdminUserId(adminUser) || "MERCHANT",
                            actionType: "APPROVED",
                            oldStatus: v.approvalStatus,
                            newStatus: "APPROVED",
                            remarks: "Auto-activated during driver onboarding approval",
                        },
                    });
                }
            }

            // Auto-approve unapproved vehicle documents for this driver's vehicles
            const vehicleIds = vehicles.map((v) => v.driverVehicleId);
            if (vehicleIds.length > 0) {
                const vehicleDocs = await tx.merchantVehicleDocument.findMany({
                    where: {
                        vehicleId: { in: vehicleIds },
                        ...(driver.user?.merchantId ? { merchantId: driver.user.merchantId } : {}),
                        status: { not: "APPROVED" },
                    },
                });

                for (const vDoc of vehicleDocs) {
                    await tx.merchantVehicleDocument.update({
                        where: { documentId: vDoc.documentId },
                        data: {
                            status: "APPROVED",
                            reviewedBy: resolveAdminUserId(adminUser),
                            reviewedAt: new Date(),
                            rejectionReason: null,
                        },
                    });

                    await createMerchantDocumentReviewLog(tx, "VEHICLE", {
                        documentId: vDoc.documentId,
                        oldStatus: vDoc.status,
                        newStatus: "APPROVED",
                        actionBy: resolveAdminUserId(adminUser),
                        remarks: "Auto-approved during driver onboarding approval",
                    });
                }
            }

            const defaultVeh = vehicles.find((v) => v.isDefault) || vehicles[0];

            await tx.driverProfile.update({
                where: { driverId: payload.driverId },
                data: {
                    status: "ACTIVE",
                    onboardingStatus: "COMPLETED",
                    isBlockedByAdmin: false,
                    blockReason: null,
                    rejectionReason: null,
                    ...(driver.status !== "ACTIVE" ? { isOnline: false, isAvailable: false } : {}),
                    approvedAt: driver.approvedAt || new Date(),
                    approvedBy: resolveAdminUserId(adminUser) || driver.approvedBy,
                    ...(defaultVeh ? { vehicleId: defaultVeh.driverVehicleId } : {}),
                },
            });

            await createAuditLog(tx, adminUser, "APPROVE_DRIVER", payload.driverId, driver, {
                status: "ACTIVE",
                onboardingStatus: "COMPLETED",
            });
        });

        return returnFormatter(true, manageDriverApproveSuccessMessage, await getDriverDetailRow(payload.driverId));
    } catch (error) {
        console.error("approveManageDriverHelper error :", error);
        return returnFormatter(false, "Failed to approve driver", error);
    }
};

export const rejectManageDriverHelper = async (body, adminUser, merchantId = null) => {
    try {
        const payload = manageDriverActionFormatter(body);
        const parsedId = driverIdSchema.safeParse(payload.driverId);
        if (!parsedId.success) {
            return returnFormatter(false, invalidManageDriverIdMessage, parsedId.error.issues);
        }

        const driver = await prisma.driverProfile.findUnique({
            where: { driverId: payload.driverId },
            select: {
                driverId: true,
                status: true,
                onboardingStatus: true,
                isBlockedByAdmin: true,
                vehicleId: true,
                user: {
                    select: {
                        merchantId: true,
                    },
                },
            },
        });

        if (!driver || (merchantId && driver.user?.merchantId !== merchantId)) {
            return returnFormatter(false, manageDriverNotFoundMessage, null);
        }

        if (!payload.reason || !payload.reason.trim()) {
            return returnFormatter(false, rejectionReasonRequiredMessage, null);
        }

        if (driver.isBlockedByAdmin) {
            return returnFormatter(false, "Driver is currently blocked. Please unblock first.", null);
        }

        if (driver.status === "SUSPENDED" || (driver.onboardingStatus === "REJECTED" && (!payload.documentIds || payload.documentIds.length === 0))) {
            return returnFormatter(false, manageDriverAlreadyRejectedMessage, null);
        }

        const effectiveMerchantId = merchantId || driver.user?.merchantId || null;

        const driverVehicles = await prisma.driverVehicle.findMany({
            where: { driverId: payload.driverId },
            select: { driverVehicleId: true },
        });
        const vehicleIds = [
            ...driverVehicles.map((v) => v.driverVehicleId),
            driver.vehicleId,
        ].filter(Boolean);

        // Count all uploaded documents submitted by this driver (Driver KYC + Vehicle Compliance)
        const [
            uploadedDriverDocsCount,
            uploadedVehicleDocsCount,
            legacyDriverDocsCount,
            legacyVehicleDocsCount,
        ] = await Promise.all([
            prisma.merchantDriverDocument.count({
                where: {
                    driverId: payload.driverId,
                    ...(effectiveMerchantId ? { merchantId: effectiveMerchantId } : {}),
                },
            }),
            vehicleIds.length > 0
                ? prisma.merchantVehicleDocument.count({
                    where: {
                        vehicleId: { in: vehicleIds },
                        ...(effectiveMerchantId ? { merchantId: effectiveMerchantId } : {}),
                    },
                })
                : 0,
            prisma.driverDocument.count({
                where: { driverId: payload.driverId },
            }).catch(() => 0),
            vehicleIds.length > 0
                ? prisma.driverVehicleComplianceDocument.count({
                    where: { driverVehicleId: { in: vehicleIds } },
                }).catch(() => 0)
                : 0,
        ]);

        const totalUploadedDocuments =
            uploadedDriverDocsCount +
            uploadedVehicleDocsCount +
            legacyDriverDocsCount +
            legacyVehicleDocsCount;

        // If driver has uploaded documents during onboarding, merchant MUST select at least one document to reject
        if (totalUploadedDocuments > 0 && (!payload.documentIds || payload.documentIds.length === 0)) {
            return returnFormatter(
                false,
                driverDocumentSelectionRequiredMessage,
                {
                    totalUploadedDocuments,
                    requiresDocumentSelection: true,
                }
            );
        }

        const rejectedDocsInfo = [];

        await prisma.$transaction(async (tx) => {
            if (payload.documentIds && payload.documentIds.length > 0) {
                for (const item of payload.documentIds) {
                    const docReason = item.reason || payload.reason || "Document rejected by merchant admin";

                    // 1. Check merchantDriverDocument
                    const driverDoc = await tx.merchantDriverDocument.findFirst({
                        where: {
                            driverId: payload.driverId,
                            ...(effectiveMerchantId ? { merchantId: effectiveMerchantId } : {}),
                            OR: [
                                { documentId: item.documentId },
                                { ruleItemId: item.documentId },
                            ],
                        },
                        include: {
                            ruleItem: true,
                        },
                    });

                    if (driverDoc) {
                        const updated = await tx.merchantDriverDocument.update({
                            where: { documentId: driverDoc.documentId },
                            data: {
                                status: "REJECTED",
                                rejectionReason: docReason,
                                reviewedBy: resolveAdminUserId(adminUser),
                                reviewedAt: new Date(),
                            },
                        });

                        await createMerchantDocumentReviewLog(tx, "DRIVER", {
                            documentId: updated.documentId,
                            oldStatus: driverDoc.status,
                            newStatus: "REJECTED",
                            actionBy: resolveAdminUserId(adminUser),
                            remarks: docReason,
                        });

                        rejectedDocsInfo.push({
                            documentId: updated.documentId,
                            name: driverDoc.ruleItem?.title || "Driver Document",
                            targetType: "driver",
                            status: "rejected",
                            rejectionReason: docReason,
                        });
                        continue;
                    }

                    // 2. Check merchantVehicleDocument
                    const vehicleDoc = await tx.merchantVehicleDocument.findFirst({
                        where: {
                            vehicleId: { in: vehicleIds },
                            ...(effectiveMerchantId ? { merchantId: effectiveMerchantId } : {}),
                            OR: [
                                { documentId: item.documentId },
                                { ruleItemId: item.documentId },
                            ],
                        },
                        include: {
                            ruleItem: true,
                        },
                    });

                    if (vehicleDoc) {
                        const updated = await tx.merchantVehicleDocument.update({
                            where: { documentId: vehicleDoc.documentId },
                            data: {
                                status: "REJECTED",
                                rejectionReason: docReason,
                                reviewedBy: resolveAdminUserId(adminUser),
                                reviewedAt: new Date(),
                            },
                        });

                        await createMerchantDocumentReviewLog(tx, "VEHICLE", {
                            documentId: updated.documentId,
                            oldStatus: vehicleDoc.status,
                            newStatus: "REJECTED",
                            actionBy: resolveAdminUserId(adminUser),
                            remarks: docReason,
                        });

                        rejectedDocsInfo.push({
                            documentId: updated.documentId,
                            name: vehicleDoc.ruleItem?.title || "Vehicle Document",
                            targetType: "vehicle",
                            status: "rejected",
                            rejectionReason: docReason,
                        });
                        continue;
                    }

                    // 3. Fallback: check legacy driverDocument
                    const legacyDriverDoc = await tx.driverDocument.findFirst({
                        where: {
                            driverId: payload.driverId,
                            OR: [
                                { id: item.documentId },
                                { documentConfigId: item.documentId },
                            ],
                        },
                        include: {
                            documentConfig: true,
                        },
                    }).catch(() => null);

                    if (legacyDriverDoc) {
                        await tx.driverDocument.update({
                            where: { id: legacyDriverDoc.id },
                            data: {
                                status: "REJECTED",
                                rejectionReason: docReason,
                                reviewedBy: resolveAdminUserId(adminUser),
                                reviewedAt: new Date(),
                            },
                        });

                        rejectedDocsInfo.push({
                            documentId: legacyDriverDoc.id,
                            name: legacyDriverDoc.documentConfig?.name || "Driver Document",
                            targetType: "driver",
                            status: "rejected",
                            rejectionReason: docReason,
                        });
                        continue;
                    }

                    // 4. Fallback: check legacy driverVehicleComplianceDocument
                    const legacyVehicleDoc = await tx.driverVehicleComplianceDocument.findFirst({
                        where: {
                            driverVehicleId: { in: vehicleIds },
                            OR: [
                                { driverVehicleDocumentId: item.documentId },
                                { documentConfigId: item.documentId },
                            ],
                        },
                        include: {
                            documentConfig: true,
                        },
                    }).catch(() => null);

                    if (legacyVehicleDoc) {
                        await tx.driverVehicleComplianceDocument.update({
                            where: { driverVehicleDocumentId: legacyVehicleDoc.driverVehicleDocumentId },
                            data: {
                                status: "REJECTED",
                                rejectionReason: docReason,
                                reviewedBy: resolveAdminUserId(adminUser),
                                reviewedAt: new Date(),
                            },
                        });

                        rejectedDocsInfo.push({
                            documentId: legacyVehicleDoc.driverVehicleDocumentId,
                            name: legacyVehicleDoc.documentConfig?.name || "Vehicle Document",
                            targetType: "vehicle",
                            status: "rejected",
                            rejectionReason: docReason,
                        });
                        continue;
                    }

                    throw new Error(`Document with ID '${item.documentId}' not found for this driver.`);
                }
            }

            await tx.driverProfile.update({
                where: { driverId: payload.driverId },
                data: {
                    status: "INACTIVE",
                    onboardingStatus: "REJECTED",
                    isBlockedByAdmin: false,
                    blockReason: null,
                    rejectionReason: payload.reason || "Driver rejected by admin",
                    isOnline: false,
                    isAvailable: false,
                },
            });
        }, {
            maxWait: 10000,
            timeout: 30000,
        });

        await createAuditLog(prisma, adminUser, "REJECT_DRIVER", payload.driverId, driver, {
            status: "INACTIVE",
            onboardingStatus: "REJECTED",
            reason: payload.reason || "Driver rejected by admin",
            rejectedDocuments: rejectedDocsInfo,
        });

        const detailRow = await getDriverDetailRow(payload.driverId);
        return returnFormatter(true, manageDriverRejectSuccessMessage, {
            ...detailRow,
            rejectedDocuments: rejectedDocsInfo,
        });
    } catch (error) {
        console.error("rejectManageDriverHelper error :", error);
        return returnFormatter(false, error.message || "Failed to reject driver", error);
    }
};

export const blockManageDriverHelper = async (body, adminUser, merchantId = null) => {
    try {
        const payload = manageDriverActionFormatter(body);
        const parsedId = driverIdSchema.safeParse(payload.driverId);
        if (!parsedId.success) {
            return returnFormatter(false, invalidManageDriverIdMessage, parsedId.error.issues);
        }

        const driver = await prisma.driverProfile.findUnique({
            where: { driverId: payload.driverId },
            select: {
                driverId: true,
                status: true,
                onboardingStatus: true,
                isBlockedByAdmin: true,
                user: {
                    select: {
                        merchantId: true,
                    },
                },
            },
        });

        if (!driver || (merchantId && driver.user?.merchantId !== merchantId)) {
            return returnFormatter(false, manageDriverNotFoundMessage, null);
        }

        if (driver.isBlockedByAdmin || driver.status === "SUSPENDED") {
            return returnFormatter(false, manageDriverAlreadyBlockedMessage, null);
        }

        await prisma.$transaction(async (tx) => {
            await tx.driverProfile.update({
                where: { driverId: payload.driverId },
                data: {
                    isBlockedByAdmin: true,
                    blockReason: payload.reason || "Driver blocked by admin",
                    isOnline: false,
                    isAvailable: false,
                    status: "SUSPENDED",
                },
            });

            await createAuditLog(tx, adminUser, "BLOCK_DRIVER", payload.driverId, driver, {
                isBlockedByAdmin: true,
                blockReason: payload.reason || "Driver blocked by admin",
            });
        });

        return returnFormatter(true, manageDriverBlockSuccessMessage, await getDriverDetailRow(payload.driverId));
    } catch (error) {
        console.error("blockManageDriverHelper error :", error);
        return returnFormatter(false, "Failed to block driver", error);
    }
};

export const unblockManageDriverHelper = async (body, adminUser, merchantId = null) => {
    try {
        const payload = manageDriverActionFormatter(body);
        const parsedId = driverIdSchema.safeParse(payload.driverId);
        if (!parsedId.success) {
            return returnFormatter(false, invalidManageDriverIdMessage, parsedId.error.issues);
        }

        const driver = await prisma.driverProfile.findUnique({
            where: { driverId: payload.driverId },
            select: {
                driverId: true,
                status: true,
                onboardingStatus: true,
                isBlockedByAdmin: true,
                blockReason: true,
                user: {
                    select: {
                        merchantId: true,
                    },
                },
            },
        });

        if (!driver) {
            return returnFormatter(false, manageDriverNotFoundMessage, null);
        }

        if (merchantId && driver.user?.merchantId !== merchantId) {
            return returnFormatter(false, manageDriverNotFoundMessage, null);
        }

        if (!driver.isBlockedByAdmin && driver.status !== "SUSPENDED") {
            return returnFormatter(false, manageDriverAlreadyActiveMessage, null);
        }

        const nextStatus = driver.onboardingStatus === "COMPLETED" ? "ACTIVE" : "INACTIVE";

        await prisma.$transaction(async (tx) => {
            await tx.driverProfile.update({
                where: { driverId: payload.driverId },
                data: {
                    isBlockedByAdmin: false,
                    blockReason: null,
                    rejectionReason: null,
                    status: nextStatus,
                    isOnline: false,
                    isAvailable: false,
                },
            });

            await createAuditLog(tx, adminUser, "UNBLOCK_DRIVER", payload.driverId, driver, {
                isBlockedByAdmin: false,
                status: nextStatus,
            });
        });

        return returnFormatter(true, manageDriverUnblockSuccessMessage, await getDriverDetailRow(payload.driverId));
    } catch (error) {
        console.error("unblockManageDriverHelper error :", error);
        return returnFormatter(false, "Failed to unblock driver", error);
    }
};

const inferDriverWalletTransactionType = (transaction) => {
    const description = String(transaction.description || "").toLowerCase();

    if (description.includes("referral")) return "Referral Bonus";
    if (description.includes("reward") || description.includes("redeem")) return "Reward Coins Redeemed";
    if (description.includes("payout") || (transaction.bookingId && transaction.type === "CREDIT")) {
        return "Ride Earning";
    }
    if (description.includes("commission")) return "Commission";
    if (description.includes("withdrawal")) return "Withdrawal";
    if (transaction.type === "CREDIT") return "Credit";
    return "Debit";
};

const inferDriverWalletTransactionMethod = (transaction) => {
    const description = String(transaction.description || "").toLowerCase();

    if (transaction.bookingId) return "Wallet";
    if (description.includes("bank") || description.includes("transfer")) return "Bank Transfer";
    if (description.includes("upi")) return "UPI";
    return "System";
};

export const getManageDriverWalletTransactionsHelper = async (query, includePagination = true, merchantId = null) => {
    try {
        const validationResult = validateDriverActivityQuery(query);
        if (!validationResult.status) return validationResult;

        const { driverId, fromDate, toDate, page, limit } = validationResult.data;
        const driver = await prisma.driverProfile.findUnique({
            where: { driverId },
            select: {
                driverId: true,
                user: {
                    select: {
                        merchantId: true,
                    },
                },
            },
        });

        if (!driver || (merchantId && driver.user?.merchantId !== merchantId)) {
            return returnFormatter(false, manageDriverNotFoundMessage, null);
        }

        const wallet = await prisma.wallet.findUnique({
            where: { userId: driverId },
            select: { id: true },
        });

        if (!wallet) {
            return returnFormatter(true, manageDriverWalletTransactionsSuccessMessage, {
                items: [],
                pagination: includePagination ? {
                    page,
                    limit,
                    total: 0,
                    totalPages: 1,
                } : null,
            });
        }

        const where = {
            walletId: wallet.id,
            ...buildDateRangeWhere("createdAt", fromDate, toDate),
        };

        const [transactions, total] = await Promise.all([
            prisma.walletTransaction.findMany({
                where,
                orderBy: { createdAt: "desc" },
                ...(includePagination ? { skip: (page - 1) * limit, take: limit } : {}),
                select: {
                    id: true,
                    amount: true,
                    type: true,
                    description: true,
                    createdAt: true,
                    bookingId: true,
                    cfOrderId: true,
                    cfPaymentId: true,
                },
            }),
            prisma.walletTransaction.count({ where }),
        ]);

        const items = transactions.map((transaction) => manageDriverWalletTransactionItemFormatter({
            transactionId: transaction.id,
            type: inferDriverWalletTransactionType(transaction),
            amount: toNumber(transaction.amount),
            amountDirection: transaction.type,
            method: inferDriverWalletTransactionMethod(transaction),
            date: transaction.createdAt,
            description: transaction.description || null,
        }));

        return returnFormatter(true, manageDriverWalletTransactionsSuccessMessage, {
            items,
            pagination: includePagination ? {
                page,
                limit,
                total,
                totalPages: Math.ceil(total / limit) || 1,
            } : null,
        });
    } catch (error) {
        console.error("getManageDriverWalletTransactionsHelper error :", error);
        return returnFormatter(false, "Failed to fetch driver wallet transactions", error);
    }
};

export const exportManageDriverWalletTransactionsHelper = async (query, merchantId = null) => {
    try {
        const result = await getManageDriverWalletTransactionsHelper(query, false, merchantId);
        if (!result.status) return result;
        return returnFormatter(true, manageDriverWalletTransactionsExportSuccessMessage, result.data.items);
    } catch (error) {
        console.error("exportManageDriverWalletTransactionsHelper error :", error);
        return returnFormatter(false, "Failed to export driver wallet transactions", error);
    }
};
