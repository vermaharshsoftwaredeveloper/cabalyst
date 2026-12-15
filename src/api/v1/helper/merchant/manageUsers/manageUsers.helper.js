import crypto from "crypto";
import { z } from "zod";
import prisma from "../../../config/db.js";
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
    manageUserActivityQueryFormatter,
    manageUserBlockFormatter,
    manageUserCreateFormatter,
    manageUserDetailFormatter,
    manageUserListItemFormatter,
    manageUserRideHistoryItemFormatter,
    manageUsersListFormatter,
    manageUserWalletTransactionItemFormatter,
    manageUserUpdateFormatter,
    splitFullNameFormatter
} from "../../../formatters/admin/manageUsers/manageUsers.formatter.js";
import {
    invalidManageUserIdMessage,
    manageUserAlreadyActiveMessage,
    manageUserAlreadyBlockedMessage,
    manageUserBlockReasonRequiredMessage,
    manageUserCreateSuccessMessage,
    manageUserDateRangeInvalidMessage,
    manageUserDetailSuccessMessage,
    manageUserEmailAlreadyExistsMessage,
    manageUserEmailInvalidMessage,
    manageUserExportSuccessMessage,
    manageUserFullNameRequiredMessage,
    manageUsersListSuccessMessage,
    manageUserNotFoundMessage,
    manageUserPhoneAlreadyExistsMessage,
    manageUserPhoneRequiredMessage,
    manageUserRideHistoryExportSuccessMessage,
    manageUserRideHistorySuccessMessage,
    manageUserStatusInvalidMessage,
    manageUserUnblockSuccessMessage,
    manageUserUpdateSuccessMessage,
    manageUserBlockSuccessMessage,
    manageUserCityNotFoundMessage,
    manageUserWalletTransactionsExportSuccessMessage,
    manageUserWalletTransactionsSuccessMessage
} from "../../../constants/adminMessage.constant.js";
import { generateDisplayIdFormatter } from "../../../formatters/user/auth/auth.formatter.js";
import {
    generateReferralCodeFormatter,
    generateRideOtpFormatter
} from "../../../formatters/user/user/passenger.formatter.js";
import { writeMerchantAuditLog } from "../audit/merchantAudit.helper.js";
import { generateRandomPassword, sendPassengerWelcomeEmail } from "../../../utills/mail.js";

const listStatuses = ["ALL", "ACTIVE", "INACTIVE", "SUSPENDED", "BLOCKED"];
const profileStatuses = ["ACTIVE", "INACTIVE", "SUSPENDED"];
const genders = ["MALE", "FEMALE", "OTHER"];
const defaultDateOfBirth = new Date("2000-01-01T00:00:00.000Z");
const invalidDateOfBirthMessage = "Invalid date of birth";

const userIdSchema = z.string().min(1, invalidManageUserIdMessage);

const toNumber = (value) => toRound2(value);

const getPhoneDisplay = (countryCode, phoneNo) => {
    return formatCombinedPhoneDisplay(countryCode, phoneNo, DEFAULT_COUNTRY_CODE);
};

const averageNumbers = (values) => {
    const filtered = values.filter((value) => Number.isFinite(value));
    if (!filtered.length) return 0;

    const total = filtered.reduce((sum, value) => sum + value, 0);
    return Number((total / filtered.length).toFixed(1));
};

const normalizeProfileStatus = (status) => {
    const normalized = String(status || "").trim().toUpperCase();
    return profileStatuses.includes(normalized) ? normalized : "ACTIVE";
};

const getUserStatus = (passengerProfile) => {
    if (passengerProfile.isBlockedByAdmin) {
        return "BLOCKED";
    }

    return normalizeProfileStatus(passengerProfile.status);
};

const buildManageUsersWhere = ({ search, status, cityId, merchantId, fromDate, toDate, minRating, maxRating }) => {
    const where = {};

    const createdRange = buildInclusiveDateRange(fromDate, toDate);
    if (createdRange) {
        where.createdAt = createdRange;
    }

    if (status === "BLOCKED") {
        where.isBlockedByAdmin = true;
    } else if (profileStatuses.includes(status)) {
        where.isBlockedByAdmin = false;
        where.status = status;
    }

    if (cityId) {
        where.cityId = cityId;
    }

    if (merchantId) {
        where.user = {
            is: {
                merchantId,
            },
        };
    }

    if (minRating !== undefined || maxRating !== undefined) {
        where.bookings = {
            some: {
                ratingByDriver: {
                    ...(minRating !== undefined ? { gte: minRating } : {}),
                    ...(maxRating !== undefined ? { lte: maxRating } : {})
                }
            }
        };
    }

    if (search) {
        const searchNumber = Number(search);
        where.OR = [
            { firstName: { contains: search, mode: "insensitive" } },
            { lastName: { contains: search, mode: "insensitive" } },
            { referralCode: { contains: search, mode: "insensitive" } },
            {
                user: {
                    is: {
                        OR: [
                            { fullName: { contains: search, mode: "insensitive" } },
                            { email: { contains: search, mode: "insensitive" } },
                            { phoneNo: { contains: search, mode: "insensitive" } },
                            { displayId: { contains: search, mode: "insensitive" } }
                        ]
                    }
                }
            },
            ...(!Number.isNaN(searchNumber) ? [{ bookings: { some: { ratingByDriver: { equals: searchNumber } } } }] : [])
        ];
    }

    return where;
};

const getOrderBy = (sortBy, sortOrder) => {
    if (sortBy === "name") {
        return { firstName: sortOrder };
    }

    return { createdAt: sortOrder };
};

const ensureUniqueDisplayId = async () => {
    let displayId;
    let existingUser = null;

    do {
        displayId = generateDisplayIdFormatter('PASSENGER');
        existingUser = await prisma.user.findUnique({
            where: { displayId },
            select: { uid: true }
        });
    } while (existingUser);

    return displayId;
};

const ensureUniqueReferralCode = async (name) => {
    let referralCode;
    let existingProfile = null;

    do {
        referralCode = generateReferralCodeFormatter(name || "USER");
        existingProfile = await prisma.passengerProfile.findUnique({
            where: { referralCode },
            select: { passengerId: true }
        });
    } while (existingProfile);

    return referralCode;
};

const validateCity = async (cityId) => {
    if (!cityId) return returnFormatter(true, null, null);

    const city = await prisma.city.findUnique({
        where: { id: cityId },
        select: { id: true, name: true }
    });

    if (!city) {
        return returnFormatter(false, manageUserCityNotFoundMessage, null);
    }

    return returnFormatter(true, null, city);
};

const ensureManageUserExists = async (userId) => {
    const profile = await prisma.passengerProfile.findUnique({
        where: { passengerId: userId },
        select: { passengerId: true }
    });

    if (!profile) {
        return returnFormatter(false, manageUserNotFoundMessage, null);
    }

    return returnFormatter(true, null, profile);
};

const validateCreatePayload = async (payload) => {
    if (!payload.fullName) {
        return returnFormatter(false, manageUserFullNameRequiredMessage, null);
    }

    if (!payload.phoneNo) {
        return returnFormatter(false, manageUserPhoneRequiredMessage, null);
    }

    payload.countryCode = normalizeDialCode(payload.countryCode, DEFAULT_COUNTRY_CODE);

    const phoneValidation = normalizePhoneWithCountryCode(payload.phoneNo, payload.countryCode, DEFAULT_COUNTRY_CODE);
    if (!phoneValidation.ok) {
        return returnFormatter(false, phoneValidation.message, null);
    }

    payload.phoneNo = phoneValidation.phoneNo;
    payload.countryCode = phoneValidation.countryCode;

    if (payload.email !== null && payload.email !== undefined) {
        const emailValidation = validateRealEmailAddress(payload.email);
        if (!emailValidation.ok) {
            return returnFormatter(false, emailValidation.message || realEmailAddressInvalidMessage, null);
        }

        payload.email = emailValidation.value;
    }

    if (payload.gender && !genders.includes(payload.gender)) {
        return returnFormatter(false, manageUserEmailInvalidMessage, null);
    }

    if (payload.dateOfBirth instanceof Date) {
        if (Number.isNaN(payload.dateOfBirth.getTime())) {
            return returnFormatter(false, invalidDateOfBirthMessage, null);
        }

        const today = new Date();
        let age = today.getFullYear() - payload.dateOfBirth.getFullYear();
        const m = today.getMonth() - payload.dateOfBirth.getMonth();
        if (m < 0 || (m === 0 && today.getDate() < payload.dateOfBirth.getDate())) {
            age--;
        }

        if (age < 16) {
            return returnFormatter(false, "User must be at least 16 years old.", null);
        }
    }

    const cityValidation = await validateCity(payload.cityId);
    if (!cityValidation.status) return cityValidation;

    return returnFormatter(true, null, payload);
};

const validateUpdatePayload = async (payload) => {
    if (payload.fullName !== undefined && !payload.fullName) {
        return returnFormatter(false, manageUserFullNameRequiredMessage, null);
    }

    if (payload.phoneNo !== undefined && !payload.phoneNo) {
        return returnFormatter(false, manageUserPhoneRequiredMessage, null);
    }

    if (payload.email !== undefined && payload.email !== null) {
        const emailValidation = validateRealEmailAddress(payload.email);
        if (!emailValidation.ok) {
            return returnFormatter(false, emailValidation.message || realEmailAddressInvalidMessage, null);
        }

        payload.email = emailValidation.value;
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

    if (payload.gender !== undefined && payload.gender !== null && !genders.includes(payload.gender)) {
        return returnFormatter(false, manageUserEmailInvalidMessage, null);
    }

    if (payload.dateOfBirth instanceof Date) {
        if (Number.isNaN(payload.dateOfBirth.getTime())) {
            return returnFormatter(false, invalidDateOfBirthMessage, null);
        }

        const today = new Date();
        let age = today.getFullYear() - payload.dateOfBirth.getFullYear();
        const m = today.getMonth() - payload.dateOfBirth.getMonth();
        if (m < 0 || (m === 0 && today.getDate() < payload.dateOfBirth.getDate())) {
            age--;
        }

        if (age < 16) {
            return returnFormatter(false, "User must be at least 16 years old.", null);
        }
    }

    if (payload.status !== undefined && payload.status !== null && !profileStatuses.includes(payload.status)) {
        return returnFormatter(false, manageUserStatusInvalidMessage, null);
    }

    const cityValidation = await validateCity(payload.cityId);
    if (!cityValidation.status) return cityValidation;

    return returnFormatter(true, null, payload);
};

const formatRecentTrip = (trip) => ({
    bookingId: trip.bookingId,
    displayId: trip.displayId || trip.bookingId,
    status: trip.status,
    amount: toNumber(trip.finalFare),
    createdAt: trip.createdAt
});

const validateActivityQuery = (query) => {
    const payload = manageUserActivityQueryFormatter(query);
    const parsedId = userIdSchema.safeParse(payload.userId);

    if (!parsedId.success) {
        return returnFormatter(false, invalidManageUserIdMessage, parsedId.error.issues);
    }

    const fromDateValid = payload.fromDate === undefined || !Number.isNaN(payload.fromDate?.getTime?.());
    const toDateValid = payload.toDate === undefined || !Number.isNaN(payload.toDate?.getTime?.());

    if (!fromDateValid || !toDateValid) {
        return returnFormatter(false, manageUserDateRangeInvalidMessage, null);
    }

    if (payload.fromDate && payload.toDate && payload.fromDate > payload.toDate) {
        return returnFormatter(false, manageUserDateRangeInvalidMessage, null);
    }

    return returnFormatter(true, null, payload);
};

const buildDateRangeWhere = (field, fromDate, toDate) => {
    const range = buildInclusiveDateRange(fromDate, toDate);
    if (!range) return {};

    return {
        [field]: range
    };
};

const formatRideType = (booking) => {
    const typeMap = {
        NORMAL: "local",
        OUTSTATION: "outstation",
        AIRPORT: "airport",
        PARCEL: "parcel",
        RENTAL: "rental"
    };

    if (!booking?.bookingType) return "local";
    return typeMap[booking.bookingType] || String(booking.bookingType).toLowerCase();
};

const formatRideRoute = (booking) => {
    const pickup = booking?.pickupAddress || "N/A";
    const drop = booking?.dropAddress || "N/A";
    return `${pickup} \u2192 ${drop}`;
};

const formatRideStatus = (status) => String(status || "").toLowerCase();

const inferWalletTransactionType = (transaction) => {
    const description = String(transaction.description || "").toLowerCase();

    if (description.includes("referral")) return "Referral Bonus";
    if (description.includes("promo")) return "Promo Credit";
    if (description.includes("top up") || description.includes("topup") || transaction.cfPaymentId || transaction.cfOrderId) {
        return "Top Up";
    }
    if (transaction.bookingId && transaction.type === "DEBIT") return "Ride Payment";
    if (transaction.type === "CREDIT") return "Credit";
    return "Debit";
};

const inferWalletTransactionMethod = (transaction) => {
    const description = String(transaction.description || "").toLowerCase();

    if (transaction.bookingId && transaction.type === "DEBIT") return "Wallet";
    if (transaction.cfPaymentId || transaction.cfOrderId) return "Credit Card";
    if (description.includes("upi")) return "UPI";
    return "System";
};

const buildListItem = (profile) => {
    const ratings = profile.bookings
        .map((booking) => booking.ratingByDriver)
        .filter((rating) => Number.isFinite(rating));
    const spentAmount = profile.bookings.reduce((sum, booking) => {
        if (booking.status !== "COMPLETED") return sum;
        return sum + toNumber(booking.finalFare);
    }, 0);

    return manageUserListItemFormatter({
        userId: profile.passengerId,
        displayId: profile.user?.displayId || profile.passengerId,
        name: profile.user?.fullName || [profile.firstName, profile.lastName].filter(Boolean).join(" "),
        email: profile.user?.email || null,
        phone: getPhoneDisplay(profile.user?.countryCode, profile.user?.phoneNo),
        city: profile.city?.name || null,
        tripCount: profile._count?.bookings || 0,
        rating: averageNumbers(ratings),
        spentAmount: toNumber(spentAmount),
        walletBalance: toNumber(profile.user?.wallet?.balance),
        status: getUserStatus(profile),
        joinedAt: profile.createdAt,
        isBlocked: profile.isBlockedByAdmin
    });
};

const createAuditLog = async (tx, adminUser, action, entityId, oldValue, newValue) => {
    const performedBy = typeof adminUser === 'string' ? adminUser : adminUser?.uid || null;
    const merchantId = adminUser?.merchantId || null;

    await writeMerchantAuditLog(tx, {
        merchantId,
        action,
        entityId,
        oldValue,
        newValue,
        performedBy
    });
};

const calculateGrowth = (current, previous) => {
    if (previous === 0) return current > 0 ? 100 : 0;
    return Number((((current - previous) / previous) * 100).toFixed(1));
};

const getManageUsersRows = async (query, includePagination = true, merchantId = null) => {
    const formattedQuery = manageUsersListFormatter(query);

    if (!listStatuses.includes(formattedQuery.status)) {
        return returnFormatter(false, manageUserStatusInvalidMessage, null);
    }

    // Date range validation
    const fromDateValid = formattedQuery.fromDate === undefined || !Number.isNaN(formattedQuery.fromDate?.getTime?.());
    const toDateValid = formattedQuery.toDate === undefined || !Number.isNaN(formattedQuery.toDate?.getTime?.());

    if (!fromDateValid || !toDateValid) {
        return returnFormatter(false, manageUserDateRangeInvalidMessage, null);
    }

    if (formattedQuery.fromDate && formattedQuery.toDate && formattedQuery.fromDate > formattedQuery.toDate) {
        return returnFormatter(false, manageUserDateRangeInvalidMessage, null);
    }

    // toDate ko us din ke end tak set karo (inclusive filter)
    if (formattedQuery.toDate) {
        const toDateEnd = new Date(formattedQuery.toDate);
        toDateEnd.setHours(23, 59, 59, 999);
        formattedQuery.toDate = toDateEnd;
    }

    const where = buildManageUsersWhere({ ...formattedQuery, merchantId });
    const merchantScopedBaseWhere = merchantId
        ? {
            user: {
                is: {
                    merchantId,
                },
            },
        }
        : {};
    const skip = includePagination ? (formattedQuery.page - 1) * formattedQuery.limit : undefined;
    const take = includePagination ? formattedQuery.limit : undefined;

    const now = new Date();
    const currentMonthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const lastMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);

    const previousMonthWhere = { ...merchantScopedBaseWhere, createdAt: { gte: lastMonthStart, lt: currentMonthStart } };
    const currentMonthWhere = { ...merchantScopedBaseWhere, createdAt: { gte: currentMonthStart } };

    const [profiles, total, totalUsers, activeUsers, inactiveUsers, suspendedUsers, blockedUsers, bookingRatingAggregate, lastMonthTotalUsers, currentMonthTotalUsers, lastMonthActiveUsers, currentMonthActiveUsers] = await Promise.all([
        prisma.passengerProfile.findMany({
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
                        merchantId: true,
                        wallet: {
                            select: {
                                balance: true
                            }
                        }
                    }
                },
                city: {
                    select: {
                        id: true,
                        name: true
                    }
                },
                bookings: {
                    select: {
                        ratingByDriver: true,
                        finalFare: true,
                        status: true
                    }
                },
                _count: {
                    select: {
                        bookings: true
                    }
                }
            },
            orderBy: getOrderBy(formattedQuery.sortBy, formattedQuery.sortOrder),
            ...(skip !== undefined ? { skip } : {}),
            ...(take !== undefined ? { take } : {})
        }),
        prisma.passengerProfile.count({ where }),
        prisma.passengerProfile.count({ where: merchantScopedBaseWhere }),
        prisma.passengerProfile.count({ where: { ...merchantScopedBaseWhere, isBlockedByAdmin: false, status: "ACTIVE" } }),
        prisma.passengerProfile.count({ where: { ...merchantScopedBaseWhere, isBlockedByAdmin: false, status: "INACTIVE" } }),
        prisma.passengerProfile.count({ where: { ...merchantScopedBaseWhere, isBlockedByAdmin: false, status: "SUSPENDED" } }),
        prisma.passengerProfile.count({ where: { ...merchantScopedBaseWhere, isBlockedByAdmin: true } }),
        prisma.booking.aggregate({
            where: {
                passengerId: { not: null },
                ratingByDriver: { not: null },
                ...(merchantId
                    ? {
                        passenger: {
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
                ratingByDriver: true
            }
        }),
        prisma.passengerProfile.count({ where: previousMonthWhere }),
        prisma.passengerProfile.count({ where: currentMonthWhere }),
        prisma.passengerProfile.count({ where: { ...previousMonthWhere, isBlockedByAdmin: false, status: "ACTIVE" } }),
        prisma.passengerProfile.count({ where: { ...currentMonthWhere, isBlockedByAdmin: false, status: "ACTIVE" } })
    ]);

    const items = profiles.map(buildListItem);

    return returnFormatter(true, manageUsersListSuccessMessage, {
        stats: {
            totalUsers,
            activeUsers,
            inactiveUsers,
            suspendedUsers,
            blockedUsers,
            avgRating: Number((bookingRatingAggregate._avg.ratingByDriver || 0).toFixed(1)),
            totalUsersGrowth: calculateGrowth(currentMonthTotalUsers, lastMonthTotalUsers),
            activeUsersGrowth: calculateGrowth(currentMonthActiveUsers, lastMonthActiveUsers)
        },
        rows: items,
        summary: includePagination ? {
            page: formattedQuery.page,
            limit: formattedQuery.limit,
            total,
            totalPages: Math.ceil(total / formattedQuery.limit) || 1
        } : null
    }); 
};

export const getManageUsersHelper = async (query, merchantId = null) => {
    try {
        return await getManageUsersRows(query, true, merchantId);
    } catch (error) {
        console.error("getManageUsersHelper error :", error);
        return returnFormatter(false, "Failed to fetch users", error);
    }
};

export const createManageUserHelper = async (body, adminUser, merchantId = null) => {
    try {
        const payload = manageUserCreateFormatter(body);
        const validationResult = await validateCreatePayload(payload);

        if (!validationResult.status) {
            return validationResult;
        }

        const existingPhoneUser = await prisma.user.findFirst({
            where: {
                phoneNo: { in: buildPhoneLookupCandidates(payload.phoneNo, payload.countryCode, DEFAULT_COUNTRY_CODE) },
                userRole: 'PASSENGER',
                ...(merchantId ? { merchantId } : {}),
                isDeleted: false,
            },
            select: { uid: true },
        });

        if (existingPhoneUser) {
            return returnFormatter(false, manageUserPhoneAlreadyExistsMessage, null);
        }

        if (payload.email) {
            const existingEmailUser = await prisma.user.findFirst({
                where: {
                    email: payload.email,
                    userRole: 'PASSENGER',
                    ...(merchantId ? { merchantId } : {}),
                    isDeleted: false,
                },
                select: { uid: true },
            });

            if (existingEmailUser) {
                return returnFormatter(false, manageUserEmailAlreadyExistsMessage, null);
            }
        }

        const { firstName, lastName } = splitFullNameFormatter(payload.fullName);
        const displayId = await ensureUniqueDisplayId();
        const referralCode = await ensureUniqueReferralCode(firstName);
        const rideOtp = generateRideOtpFormatter();
        const createdUserId = crypto.randomUUID();
        const dateOfBirth = payload.dateOfBirth ? new Date(payload.dateOfBirth) : null;
        const gender = payload.gender || null;

        // Determine plain password (provided or auto-generated)
        const plainPassword = payload.password || generateRandomPassword();
        const hashedPassword = payload.email
            ? await (await import('bcrypt')).default.hash(plainPassword, 10)
            : null;

        const createdUser = await prisma.$transaction(async (tx) => {
            const user = await tx.user.create({
                data: {
                    uid: createdUserId,
                    displayId,
                    email: payload.email || null,
                    phoneNo: payload.phoneNo,
                    countryCode: payload.countryCode || DEFAULT_COUNTRY_CODE,
                    provider: payload.email ? "EMAIL" : "MOBILE",
                    userRole: "PASSENGER",
                    fullName: payload.fullName,
                    merchantId,
                    password: hashedPassword,
                },
                select: {
                    uid: true,
                    displayId: true,
                    email: true,
                    phoneNo: true,
                    countryCode: true,
                    fullName: true
                }
            });

            await tx.passengerProfile.create({
                data: {
                    passengerId: createdUserId,
                    firstName,
                    lastName,
                    dateOfBirth,
                    gender,
                    status: "ACTIVE",
                    onboardingStatus: false,
                    rideOtp,
                    referralCode,
                    ...(payload.cityId ? { cityId: payload.cityId } : {})
                }
            });

            await tx.wallet.create({
                data: {
                    userId: createdUserId,
                    balance: 0
                }
            });

            await createAuditLog(tx, adminUser, "CREATE_USER", createdUserId, null, {
                displayId,
                fullName: payload.fullName,
                email: payload.email || null,
                phoneNo: payload.phoneNo
            });

            return user;
        });

        // Send welcome email with credentials if email is provided
        if (createdUser.email) {
            sendPassengerWelcomeEmail({
                to: createdUser.email,
                fullName: createdUser.fullName,
                email: createdUser.email,
                password: plainPassword,
                merchantId,
            }).catch((err) => console.error('sendPassengerWelcomeEmail error:', err));
        }

        return returnFormatter(true, manageUserCreateSuccessMessage, {
            userId: createdUserId,
            displayId: createdUser.displayId,
            name: createdUser.fullName,
            email: createdUser.email,
            phone: getPhoneDisplay(createdUser.countryCode, createdUser.phoneNo),
            status: "ACTIVE"
        });
    } catch (error) {
        console.error("createManageUserHelper error :", error);
        return returnFormatter(false, "Failed to create user", error);
    }
};

export const getManageUserDetailHelper = async (targetUserId, merchantId = null) => {
    try {
        const parsedId = userIdSchema.safeParse(targetUserId);
        if (!parsedId.success) {
            return returnFormatter(false, invalidManageUserIdMessage, parsedId.error.issues);
        }

        const profile = await prisma.passengerProfile.findUnique({
            where: { passengerId: targetUserId },
            include: {
                user: {
                    select: {
                        uid: true,
                        merchantId: true,
                        displayId: true,
                        fullName: true,
                        email: true,
                        phoneNo: true,
                        countryCode: true,
                        wallet: {
                            select: {
                                balance: true
                            }
                        }
                    }
                },
                city: {
                    select: {
                        id: true,
                        name: true
                    }
                }
            }
        });

        if (!profile?.user || (merchantId && profile.user.merchantId !== merchantId)) {
            return returnFormatter(false, manageUserNotFoundMessage, null);
        }

        const [tripStats, recentTrips, completedTrips, cancelledTrips, spendingStats] = await Promise.all([
            prisma.booking.aggregate({
                where: { passengerId: targetUserId },
                _count: { bookingId: true },
                _avg: { ratingByDriver: true }
            }),
            prisma.booking.findMany({
                where: { passengerId: targetUserId },
                orderBy: { createdAt: "desc" },
                take: 5,
                select: {
                    bookingId: true,
                    displayId: true,
                    status: true,
                    finalFare: true,
                    createdAt: true
                }
            }),
            prisma.booking.count({
                where: {
                    passengerId: targetUserId,
                    status: "COMPLETED"
                }
            }),
            prisma.booking.count({
                where: {
                    passengerId: targetUserId,
                    status: "CANCELED"
                }
            }),
            prisma.booking.aggregate({
                where: {
                    passengerId: targetUserId,
                    status: "COMPLETED"
                },
                _sum: {
                    finalFare: true
                }
            })
        ]);

        const detail = manageUserDetailFormatter({
            userId: profile.passengerId,
            displayId: profile.user.displayId || profile.passengerId,
            fullName: profile.user.fullName || [profile.firstName, profile.lastName].filter(Boolean).join(" "),
            email: profile.user.email,
            phoneNo: profile.user.phoneNo,
            countryCode: profile.user.countryCode,
            phone: getPhoneDisplay(profile.user.countryCode, profile.user.phoneNo),
            gender: profile.gender,
            dob: profile.dateOfBirth,
            dateOfBirth: profile.dateOfBirth,
            city: profile.city,
            status: getUserStatus(profile),
            isBlocked: profile.isBlockedByAdmin,
            blockReason: profile.blockReason,
            joinedAt: profile.createdAt,
            stats: {
                totalTrips: tripStats._count.bookingId || 0,
                completedTrips,
                cancelledTrips,
                avgRating: Number((tripStats._avg.ratingByDriver || 0).toFixed(1)),
                spentAmount: toNumber(spendingStats._sum.finalFare),
                walletBalance: toNumber(profile.user.wallet?.balance)
            },
            recentTrips: recentTrips.map(formatRecentTrip)
        });

        return returnFormatter(true, manageUserDetailSuccessMessage, detail);
    } catch (error) {
        console.error("getManageUserDetailHelper error :", error);
        return returnFormatter(false, "Failed to fetch user details", error);
    }
};

export const getManageUserRideHistoryHelper = async (query, includePagination = true, merchantId = null) => {
    try {
        const validationResult = validateActivityQuery(query);
        if (!validationResult.status) return validationResult;

        const { userId, fromDate, toDate, page, limit, bookingType } = validationResult.data;
        const userValidation = await ensureManageUserExists(userId);
        if (!userValidation.status) return userValidation;

        if (merchantId) {
            const merchantScopedProfile = await prisma.passengerProfile.findUnique({
                where: { passengerId: userId },
                select: {
                    passengerId: true,
                    user: {
                        select: {
                            merchantId: true,
                        },
                    },
                },
            });

            if (!merchantScopedProfile?.user || merchantScopedProfile.user.merchantId !== merchantId) {
                return returnFormatter(false, manageUserNotFoundMessage, null);
            }
        }

        const where = {
            passengerId: userId,
            ...buildDateRangeWhere("createdAt", fromDate, toDate),
            ...(bookingType ? { bookingType } : {})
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
                    createdAt: true
                }
            }),
            prisma.booking.count({ where })
        ]);

        const items = rides.map((ride) => manageUserRideHistoryItemFormatter({
            bookingId: ride.bookingId,
            displayId: ride.displayId || ride.bookingId,
            route: formatRideRoute(ride),
            type: formatRideType(ride),
            fare: toNumber(ride.finalFare),
            status: formatRideStatus(ride.status),
            date: ride.createdAt
        }));

        return returnFormatter(true, manageUserRideHistorySuccessMessage, {
            items,
            pagination: includePagination ? {
                page,
                limit,
                total,
                totalPages: Math.ceil(total / limit) || 1
            } : null
        });
    } catch (error) {
        console.error("getManageUserRideHistoryHelper error :", error);
        return returnFormatter(false, "Failed to fetch user ride history", error);
    }
};

export const exportManageUserRideHistoryHelper = async (query, merchantId = null) => {
    try {
        const result = await getManageUserRideHistoryHelper(query, false, merchantId);
        if (!result.status) return result;
        return returnFormatter(true, manageUserRideHistoryExportSuccessMessage, result.data.items);
    } catch (error) {
        console.error("exportManageUserRideHistoryHelper error :", error);
        return returnFormatter(false, "Failed to export user ride history", error);
    }
};

export const getManageUserWalletTransactionsHelper = async (query, includePagination = true, merchantId = null) => {
    try {
        const validationResult = validateActivityQuery(query);
        if (!validationResult.status) return validationResult;

        const { userId, fromDate, toDate, page, limit } = validationResult.data;
        const userValidation = await ensureManageUserExists(userId);
        if (!userValidation.status) return userValidation;

        if (merchantId) {
            const merchantScopedProfile = await prisma.passengerProfile.findUnique({
                where: { passengerId: userId },
                select: {
                    passengerId: true,
                    user: {
                        select: {
                            merchantId: true,
                        },
                    },
                },
            });

            if (!merchantScopedProfile?.user || merchantScopedProfile.user.merchantId !== merchantId) {
                return returnFormatter(false, manageUserNotFoundMessage, null);
            }
        }

        const wallet = await prisma.wallet.findUnique({
            where: { userId },
            select: { id: true }
        });

        if (!wallet) {
            return returnFormatter(true, manageUserWalletTransactionsSuccessMessage, {
                items: [],
                pagination: includePagination ? {
                    page,
                    limit,
                    total: 0,
                    totalPages: 1
                } : null
            });
        }

        const where = {
            walletId: wallet.id,
            ...buildDateRangeWhere("createdAt", fromDate, toDate)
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
                    cfPaymentId: true
                }
            }),
            prisma.walletTransaction.count({ where })
        ]);

        const items = transactions.map((transaction) => manageUserWalletTransactionItemFormatter({
            transactionId: transaction.id,
            type: inferWalletTransactionType(transaction),
            amount: toNumber(transaction.amount),
            amountDirection: transaction.type,
            method: inferWalletTransactionMethod(transaction),
            date: transaction.createdAt,
            description: transaction.description || null
        }));

        return returnFormatter(true, manageUserWalletTransactionsSuccessMessage, {
            items,
            pagination: includePagination ? {
                page,
                limit,
                total,
                totalPages: Math.ceil(total / limit) || 1
            } : null
        });
    } catch (error) {
        console.error("getManageUserWalletTransactionsHelper error :", error);
        return returnFormatter(false, "Failed to fetch user wallet transactions", error);
    }
};

export const exportManageUserWalletTransactionsHelper = async (query, merchantId = null) => {
    try {
        const result = await getManageUserWalletTransactionsHelper(query, false, merchantId);
        if (!result.status) return result;
        return returnFormatter(true, manageUserWalletTransactionsExportSuccessMessage, result.data.items);
    } catch (error) {
        console.error("exportManageUserWalletTransactionsHelper error :", error);
        return returnFormatter(false, "Failed to export user wallet transactions", error);
    }
};

export const updateManageUserHelper = async (targetUserId, body, adminUser, merchantId = null) => {
    try {
        const parsedId = userIdSchema.safeParse(targetUserId);
        if (!parsedId.success) {
            return returnFormatter(false, invalidManageUserIdMessage, parsedId.error.issues);
        }

        const payload = manageUserUpdateFormatter(body);
        const validationResult = await validateUpdatePayload(payload);
        if (!validationResult.status) {
            return validationResult;
        }

        const existingProfile = await prisma.passengerProfile.findUnique({
            where: { passengerId: targetUserId },
            select: {
                passengerId: true,
                status: true,
                isBlockedByAdmin: true,
                firstName: true,
                lastName: true,
                user: {
                    select: {
                        uid: true,
                        fullName: true,
                        email: true,
                        phoneNo: true,
                        countryCode: true,
                        merchantId: true
                    }
                }
            }
        });

        if (!existingProfile?.user || (merchantId && existingProfile.user.merchantId !== merchantId)) {
            return returnFormatter(false, manageUserNotFoundMessage, null);
        }

        if (payload.phoneNo && payload.phoneNo !== existingProfile.user.phoneNo) {
            const existingPhoneUser = await prisma.user.findFirst({
                where: {
                    phoneNo: { in: buildPhoneLookupCandidates(payload.phoneNo, payload.countryCode || existingProfile.user.countryCode, DEFAULT_COUNTRY_CODE) },
                    userRole: 'PASSENGER',
                    ...(merchantId ? { merchantId } : {}),
                    isDeleted: false,
                    NOT: { uid: targetUserId },
                },
                select: { uid: true },
            });

            if (existingPhoneUser) {
                return returnFormatter(false, manageUserPhoneAlreadyExistsMessage, null);
            }
        }

        if (payload.email && payload.email !== existingProfile.user.email) {
            const existingEmailUser = await prisma.user.findFirst({
                where: {
                    email: payload.email,
                    userRole: 'PASSENGER',
                    ...(merchantId ? { merchantId } : {}),
                    isDeleted: false,
                    NOT: { uid: targetUserId },
                },
                select: { uid: true },
            });

            if (existingEmailUser) {
                return returnFormatter(false, manageUserEmailAlreadyExistsMessage, null);
            }
        }

        const splitName = payload.fullName !== undefined
            ? splitFullNameFormatter(payload.fullName)
            : null;

        const updatedUser = await prisma.$transaction(async (tx) => {
            await tx.user.update({
                where: { uid: targetUserId },
                data: {
                    ...(payload.fullName !== undefined ? { fullName: payload.fullName } : {}),
                    ...(payload.email !== undefined ? { email: payload.email } : {}),
                    ...(payload.phoneNo !== undefined ? { phoneNo: payload.phoneNo } : {}),
                    ...(payload.countryCode !== undefined ? { countryCode: payload.countryCode } : {})
                }
            });

            await tx.passengerProfile.update({
                where: { passengerId: targetUserId },
                data: {
                    ...(splitName ? {
                        firstName: splitName.firstName,
                        lastName: splitName.lastName
                    } : {}),
                    ...(payload.gender !== undefined ? { gender: payload.gender || null } : {}),
                    ...(payload.cityId !== undefined ? { cityId: payload.cityId } : {}),
                    ...(payload.dateOfBirth !== undefined ? { dateOfBirth: payload.dateOfBirth ? new Date(payload.dateOfBirth) : null } : {}),
                    ...(payload.status !== undefined ? { status: payload.status } : {})
                }
            });

            await createAuditLog(
                tx,
                adminUser,
                "UPDATE_USER",
                targetUserId,
                {
                    fullName: existingProfile.user.fullName,
                    email: existingProfile.user.email,
                    phoneNo: existingProfile.user.phoneNo,
                    countryCode: existingProfile.user.countryCode,
                    status: getUserStatus(existingProfile),
                },
                {
                    fullName: payload.fullName ?? existingProfile.user.fullName,
                    email: payload.email ?? existingProfile.user.email,
                    phoneNo: payload.phoneNo ?? existingProfile.user.phoneNo,
                    countryCode: payload.countryCode ?? existingProfile.user.countryCode,
                    status: payload.status ?? getUserStatus(existingProfile),
                }
            );

            return tx.passengerProfile.findUnique({
                where: { passengerId: targetUserId },
                include: {
                    user: {
                        select: {
                            uid: true,
                            fullName: true,
                            email: true,
                            phoneNo: true,
                            countryCode: true
                        }
                    }
                }
            });
        });

        return returnFormatter(true, manageUserUpdateSuccessMessage, {
            userId: updatedUser.passengerId,
            fullName: updatedUser.user.fullName,
            email: updatedUser.user.email,
            phone: getPhoneDisplay(updatedUser.user.countryCode, updatedUser.user.phoneNo),
            status: getUserStatus(updatedUser)
        });
    } catch (error) {
        console.error("updateManageUserHelper error :", error);
        return returnFormatter(false, "Failed to update user", error);
    }
};

export const blockManageUserHelper = async (targetUserId, body, adminUser, merchantId = null) => {
    try {
        const parsedId = userIdSchema.safeParse(targetUserId);
        if (!parsedId.success) {
            return returnFormatter(false, invalidManageUserIdMessage, parsedId.error.issues);
        }

        const payload = manageUserBlockFormatter(body);

        if (!payload.reason) {
            return returnFormatter(false, manageUserBlockReasonRequiredMessage, null);
        }

        const profile = await prisma.passengerProfile.findUnique({
            where: { passengerId: targetUserId },
            select: {
                passengerId: true,
                isBlockedByAdmin: true,
                blockReason: true
            }
        });

        if (!profile) {
            return returnFormatter(false, manageUserNotFoundMessage, null);
        }

        if (merchantId) {
            const merchantScopedProfile = await prisma.passengerProfile.findUnique({
                where: { passengerId: targetUserId },
                select: {
                    passengerId: true,
                    user: {
                        select: {
                            merchantId: true,
                        },
                    },
                },
            });

            if (!merchantScopedProfile?.user || merchantScopedProfile.user.merchantId !== merchantId) {
                return returnFormatter(false, manageUserNotFoundMessage, null);
            }
        }

        if (profile.isBlockedByAdmin) {
            return returnFormatter(false, manageUserAlreadyBlockedMessage, null);
        }

        const updatedProfile = await prisma.$transaction(async (tx) => {
            await tx.passengerProfile.update({
                where: { passengerId: targetUserId },
                data: {
                    isBlockedByAdmin: true,
                    blockReason: payload.reason
                }
            });

            await createAuditLog(
                tx,
                adminUser,
                "BLOCK_USER",
                targetUserId,
                {
                    isBlockedByAdmin: false,
                    blockReason: null
                },
                {
                    isBlockedByAdmin: true,
                    blockReason: payload.reason
                }
            );
            return tx.passengerProfile.findUnique({
                where: { passengerId: targetUserId },
                select: {
                    passengerId: true,
                    status: true,
                    isBlockedByAdmin: true,
                    blockReason: true,
                }
            });
        });

        return returnFormatter(true, manageUserBlockSuccessMessage, {
            userId: targetUserId,
            status: getUserStatus(updatedProfile),
            isBlocked: true,
            blockReason: payload.reason
        });
    } catch (error) {
        console.error("blockManageUserHelper error :", error);
        return returnFormatter(false, "Failed to block user", error);
    }
};

export const unblockManageUserHelper = async (targetUserId, adminUser, merchantId = null) => {
    try {
        const parsedId = userIdSchema.safeParse(targetUserId);
        if (!parsedId.success) {
            return returnFormatter(false, invalidManageUserIdMessage, parsedId.error.issues);
        }

        const profile = await prisma.passengerProfile.findUnique({
            where: { passengerId: targetUserId },
            select: {
                passengerId: true,
                isBlockedByAdmin: true,
                blockReason: true
            }
        });

        if (!profile) {
            return returnFormatter(false, manageUserNotFoundMessage, null);
        }

        if (merchantId) {
            const merchantScopedProfile = await prisma.passengerProfile.findUnique({
                where: { passengerId: targetUserId },
                select: {
                    passengerId: true,
                    user: {
                        select: {
                            merchantId: true,
                        },
                    },
                },
            });

            if (!merchantScopedProfile?.user || merchantScopedProfile.user.merchantId !== merchantId) {
                return returnFormatter(false, manageUserNotFoundMessage, null);
            }
        }

        if (!profile.isBlockedByAdmin) {
            return returnFormatter(false, manageUserAlreadyActiveMessage, null);
        }

        const updatedProfile = await prisma.$transaction(async (tx) => {
            await tx.passengerProfile.update({
                where: { passengerId: targetUserId },
                data: {
                    isBlockedByAdmin: false,
                    blockReason: null
                }
            });

            await createAuditLog(
                tx,
                adminUser,
                "UNBLOCK_USER",
                targetUserId,
                {
                    isBlockedByAdmin: true,
                    blockReason: profile.blockReason
                },
                {
                    isBlockedByAdmin: false,
                    blockReason: null
                }
            );
            return tx.passengerProfile.findUnique({
                where: { passengerId: targetUserId },
                select: {
                    passengerId: true,
                    status: true,
                    isBlockedByAdmin: true,
                    blockReason: true,
                }
            });
        });

        return returnFormatter(true, manageUserUnblockSuccessMessage, {
            userId: targetUserId,
            status: getUserStatus(updatedProfile),
            isBlocked: false,
            blockReason: null
        });
    } catch (error) {
        console.error("unblockManageUserHelper error :", error);
        return returnFormatter(false, "Failed to unblock user", error);
    }
};

export const exportManageUsersHelper = async (query, merchantId = null) => {
    try {
        const result = await getManageUsersRows(query, false, merchantId);
        if (!result.status) return result;

        return returnFormatter(true, manageUserExportSuccessMessage, result.data.rows);
    } catch (error) {
        console.error("exportManageUsersHelper error :", error);
        return returnFormatter(false, "Failed to export users", error);
    }
};
