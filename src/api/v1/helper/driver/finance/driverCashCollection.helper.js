import prisma from "../../../config/db.js";
import { returnFormatter } from "../../../formatters/common.formatter.js";
import { toRound2 } from "../../../utils/currency.js";

/**
 * Get Driver Cash Collection Summary & KPIs (for isMerchantOwned fleet drivers)
 */
export const getDriverCashCollectionSummaryHelper = async (driverId) => {
    try {
        const driver = await prisma.driverProfile.findUnique({
            where: { driverId },
            include: {
                user: {
                    select: { merchantId: true, fullName: true }
                }
            }
        });

        if (!driver) {
            return returnFormatter(false, "Driver profile not found.", null);
        }

        const isMerchantOwned = Boolean(driver.isMerchantOwned);

        // 1. Fetch all completed CASH bookings for this driver
        const cashBookings = await prisma.booking.findMany({
            where: {
                driverId,
                status: "COMPLETED",
                paymentMethod: "CASH"
            },
            select: {
                fare: true,
                finalFare: true,
                createdAt: true
            }
        });

        const totalCashCollected = toRound2(cashBookings.reduce((sum, b) => {
            const fare = Number(b.finalFare ?? b.fare ?? 0);
            return sum + (Number.isFinite(fare) ? fare : 0);
        }, 0));

        // 2. Fetch all verified cash collections submitted by this driver to merchant
        const verifiedCollections = await prisma.merchantCashCollection.findMany({
            where: {
                driverId,
                status: "VERIFIED"
            },
            include: {
                collectedBy: {
                    select: {
                        fullName: true,
                        userRole: true
                    }
                }
            },
            orderBy: {
                collectionDate: "desc"
            }
        });

        const totalCashSubmitted = toRound2(verifiedCollections.reduce((sum, c) => {
            const amt = Number(c.amount || 0);
            return sum + (Number.isFinite(amt) ? amt : 0);
        }, 0));

        const pendingCashToSubmit = toRound2(Math.max(totalCashCollected - totalCashSubmitted, 0));

        // 3. Calculate this month's submitted cash
        const now = new Date();
        const startOfCurrentMonth = new Date(now.getFullYear(), now.getMonth(), 1);

        const thisMonthCashSubmitted = toRound2(verifiedCollections
            .filter(c => new Date(c.collectionDate) >= startOfCurrentMonth)
            .reduce((sum, c) => sum + Number(c.amount || 0), 0));

        // 4. Determine status
        let collectionStatus = "NORMAL";
        if (pendingCashToSubmit >= 1500) {
            collectionStatus = "OVERDUE";
        } else if (pendingCashToSubmit >= 1000) {
            collectionStatus = "WARNING";
        }

        // 5. Last submission details
        const latestSubmission = verifiedCollections[0] || null;

        const data = {
            isMerchantOwned,
            pendingCashToSubmit: toRound2(pendingCashToSubmit),
            thisMonthCashSubmitted: toRound2(thisMonthCashSubmitted),
            totalCashSubmitted: toRound2(totalCashSubmitted),
            totalCashCollected: toRound2(totalCashCollected),
            currency: "INR",
            currencySymbol: "₹",
            status: collectionStatus,
            lastSubmission: latestSubmission ? {
                id: latestSubmission.id,
                receiptNumber: latestSubmission.receiptNumber,
                amount: toRound2(latestSubmission.amount),
                collectionDate: latestSubmission.collectionDate,
                paymentMode: latestSubmission.paymentMode,
                status: latestSubmission.status,
                notes: latestSubmission.notes,
                collectedBy: latestSubmission.collectedBy ? {
                    name: latestSubmission.collectedBy.fullName,
                    role: latestSubmission.collectedBy.userRole
                } : null
            } : null
        };

        return returnFormatter(true, "Driver cash collection summary fetched successfully.", data);
    } catch (error) {
        console.error("getDriverCashCollectionSummaryHelper error:", error);
        return returnFormatter(false, error.message, null);
    }
};

/**
 * Get Driver Cash Submission & Cash Rides History (Paginated)
 */
export const getDriverCashCollectionHistoryHelper = async (driverId, query = {}) => {
    try {
        const page = Math.max(Number(query.page || 1), 1);
        const limit = Math.max(Number(query.limit || 10), 1);

        const submissionsPage = Math.max(Number(query.submissionsPage || page), 1);
        const submissionsLimit = Math.max(Number(query.submissionsLimit || limit), 1);

        const ridesPage = Math.max(Number(query.ridesPage || page), 1);
        const ridesLimit = Math.max(Number(query.ridesLimit || limit), 1);

        const { paymentMode, fromDate, toDate, sortBy = "collectionDate", sortOrder = "desc" } = query;

        const submissionsWhere = {
            driverId
        };

        const ridesWhere = {
            driverId,
            status: "COMPLETED",
            paymentMethod: "CASH"
        };

        if (paymentMode && paymentMode !== "ALL") {
            submissionsWhere.paymentMode = String(paymentMode).toUpperCase();
        }

        if (fromDate || toDate) {
            let gte = undefined;
            let lte = undefined;
            if (fromDate) {
                const parsed = new Date(fromDate);
                if (!Number.isNaN(parsed.getTime())) {
                    gte = parsed;
                }
            }
            if (toDate) {
                const parsed = new Date(toDate);
                if (!Number.isNaN(parsed.getTime())) {
                    const lteEnd = new Date(parsed);
                    lteEnd.setHours(23, 59, 59, 999);
                    lte = lteEnd;
                }
            }

            if (gte || lte) {
                submissionsWhere.collectionDate = {
                    ...(gte ? { gte } : {}),
                    ...(lte ? { lte } : {})
                };
                ridesWhere.createdAt = {
                    ...(gte ? { gte } : {}),
                    ...(lte ? { lte } : {})
                };
            }
        }

        const validSortFields = ["collectionDate", "amount", "createdAt"];
        const sortField = validSortFields.includes(sortBy) ? sortBy : "collectionDate";
        const sortDirection = String(sortOrder).toLowerCase() === "asc" ? "asc" : "desc";

        const [collections, totalSubmissions, cashRides, totalCashRides] = await Promise.all([
            prisma.merchantCashCollection.findMany({
                where: submissionsWhere,
                include: {
                    collectedBy: {
                        select: {
                            fullName: true,
                            userRole: true
                        }
                    }
                },
                orderBy: { [sortField]: sortDirection },
                skip: (submissionsPage - 1) * submissionsLimit,
                take: submissionsLimit
            }),
            prisma.merchantCashCollection.count({ where: submissionsWhere }),
            prisma.booking.findMany({
                where: ridesWhere,
                include: {
                    passenger: {
                        select: {
                            firstName: true,
                            lastName: true,
                            user: {
                                select: {
                                    fullName: true,
                                    phoneNo: true
                                }
                            }
                        }
                    },
                    vehicleCategory: {
                        select: {
                            name: true
                        }
                    }
                },
                orderBy: { createdAt: "desc" },
                skip: (ridesPage - 1) * ridesLimit,
                take: ridesLimit
            }),
            prisma.booking.count({ where: ridesWhere })
        ]);

        const mappedSubmissions = collections.map(c => ({
            id: c.id,
            receiptNumber: c.receiptNumber,
            amount: toRound2(c.amount),
            collectionDate: c.collectionDate,
            paymentMode: c.paymentMode,
            status: c.status,
            notes: c.notes,
            collectedBy: c.collectedBy ? {
                name: c.collectedBy.fullName,
                role: c.collectedBy.userRole
            } : null,
            createdAt: c.createdAt
        }));

        const mappedCashRides = cashRides.map(b => {
            const fareAmount = Number(b.finalFare ?? b.fare ?? 0);
            const passengerName = b.passenger?.user?.fullName || 
                `${b.passenger?.firstName || ""} ${b.passenger?.lastName || ""}`.trim() || 
                "Passenger";

            return {
                bookingId: b.bookingId,
                fare: toRound2(fareAmount),
                pickupAddress: b.pickupAddress || null,
                dropAddress: b.dropAddress || null,
                paymentMethod: b.paymentMethod,
                paymentStatus: b.paymentStatus,
                status: b.status,
                passengerName,
                vehicleCategory: b.vehicleCategory?.name || null,
                createdAt: b.createdAt,
                completedAt: b.completedAt || b.createdAt
            };
        });

        const data = {
            submissions: mappedSubmissions,
            cashRides: mappedCashRides,
            pagination: {
                submissions: {
                    total: totalSubmissions,
                    page: submissionsPage,
                    limit: submissionsLimit,
                    pages: Math.ceil(totalSubmissions / submissionsLimit) || 1
                },
                cashRides: {
                    total: totalCashRides,
                    page: ridesPage,
                    limit: ridesLimit,
                    pages: Math.ceil(totalCashRides / ridesLimit) || 1
                },
                total: totalSubmissions,
                page: submissionsPage,
                limit: submissionsLimit,
                pages: Math.ceil(totalSubmissions / submissionsLimit) || 1
            }
        };

        return returnFormatter(true, "Driver cash submission history fetched successfully.", data);
    } catch (error) {
        console.error("getDriverCashCollectionHistoryHelper error:", error);
        return returnFormatter(false, error.message, null);
    }
};
