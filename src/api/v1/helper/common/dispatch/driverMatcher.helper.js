import prisma from "../../../config/db.js";
import { getMerchantDocumentState } from "../document/merchantDocumentRules.helper.js";
import { getScheduledDriverActionWindowStart } from "./driverRequestPayload.helper.js";
import { isPlatformFeatureEnabled } from "../platformFeature.helper.js";
import { getMerchantMinimumWalletBalanceMap } from "../../driver/wallet/driverNegativeWallet.helper.js";

const toNumber = (value) => {
    if (value === null || value === undefined) return 0;
    if (typeof value?.toNumber === "function") return value.toNumber();
    return Number(value) || 0;
};

const toRadians = (value) => (toNumber(value) * Math.PI) / 180;

const getDistanceKm = (fromLat, fromLng, toLat, toLng) => {
    const earthRadiusKm = 6371;
    const dLat = toRadians(toLat - fromLat);
    const dLng = toRadians(toLng - fromLng);

    const startLat = toRadians(fromLat);
    const endLat = toRadians(toLat);

    const haversine =
        Math.sin(dLat / 2) * Math.sin(dLat / 2) +
        Math.cos(startLat) * Math.cos(endLat) * Math.sin(dLng / 2) * Math.sin(dLng / 2);

    return earthRadiusKm * (2 * Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine)));
};

const isDriverApprovedForDispatch = async (driverOrId, merchantId = null, tx = prisma) => {
    const driverId = typeof driverOrId === "string" ? driverOrId : driverOrId?.driverId;

    // Testing / Development bypass flag
    if (process.env.BYPASS_DRIVER_ONBOARDING === "true") {
        console.log(`[DriverMatchDebug] BYPASS_DRIVER_ONBOARDING=true: Driver ${driverId} automatically approved for dispatch.`);
        return true;
    }

    let onboardingStatus = typeof driverOrId === "object" ? String(driverOrId?.onboardingStatus || "").trim().toUpperCase() : "";

    if (!onboardingStatus && driverId) {
        const profile = await tx.driverProfile.findUnique({
            where: { driverId },
            select: { onboardingStatus: true },
        });
        onboardingStatus = String(profile?.onboardingStatus || "").trim().toUpperCase();
    }

    // If driver onboarding is already marked COMPLETED by the merchant, driver is approved for dispatch
    if (onboardingStatus === "COMPLETED") {
        console.log(`[DriverMatchDebug] Driver ${driverId} has COMPLETED onboarding. Approved for dispatch.`);
        return true;
    }

    const documentState = await getMerchantDocumentState({
        merchantId,
        ownerId: driverId,
        targetType: "DRIVER",
        tx,
    });
    console.log(`[DriverMatchDebug] Driver ${driverId} documentState summary:`, JSON.stringify(documentState.summary, null, 2));
    return documentState.summary.totalRequired === 0 || documentState.summary.allRequiredApproved;
};

const BLOCKING_BOOKING_STATUSES = [
    "ACCEPTED",
    "SCHEDULED_CONFIRMED",
    "ARRIVED",
    "IN_PROGRESS",
];

const BACK_TO_BACK_DISALLOWED_ACTIVE_TYPES = new Set(["RENTAL", "OUTSTATION"]);

export const getDispatchBlockingBookingsByDriverId = async (driverIds = [], tx = prisma) => {
    if (!driverIds.length) return new Map();

    const bookings = await tx.booking.findMany({
        where: {
            driverId: {
                in: driverIds,
            },
            status: {
                in: BLOCKING_BOOKING_STATUSES,
            },
        },
        select: {
            bookingId: true,
            driverId: true,
            bookingType: true,
            status: true,
            isScheduled: true,
            scheduledAt: true,
            dropLat: true,
            dropLong: true,
            acceptedAt: true,
            startedAt: true,
        },
    });

    return bookings.reduce((map, booking) => {
        if (!booking.driverId) return map;

        const current = map.get(booking.driverId) || [];
        current.push(booking);
        map.set(booking.driverId, current);
        return map;
    }, new Map());
};

export const isBookingLockingDriverNow = (booking, now = new Date()) => {
    if (!booking) return false;

    if (["ARRIVED", "IN_PROGRESS", "RETURN_IN_PROGRESS"].includes(booking.status)) {
        return true;
    }

    if (booking.status === "ACCEPTED" && !booking.isScheduled) {
        return true;
    }

    if (["ACCEPTED", "SCHEDULED_CONFIRMED"].includes(booking.status) && booking.isScheduled) {
        const actionWindowStart = getScheduledDriverActionWindowStart(booking.scheduledAt);
        if (!actionWindowStart) {
            return true;
        }
        return now.getTime() >= actionWindowStart.getTime();
    }

    return false;
};

export const evaluateDriverBackToBackEligibility = ({
    driver,
    blockingBookings = [],
    now = new Date(),
    backToBackEnabled = true,
    targetBooking = null,
}) => {
    const driverBackToBackEnabled = Boolean(driver?.setting?.backToBackTrips);

    if (!backToBackEnabled) {
        if (blockingBookings.length > 0 || !driver?.isAvailable) {
            return { eligible: false, anchorBooking: null, reason: "BLOCKED_OR_UNAVAILABLE" };
        }
        return { eligible: true, anchorBooking: null, reason: "AVAILABLE" };
    }

    const lockingBookings = blockingBookings.filter((b) => isBookingLockingDriverNow(b, now));

    // Free of any live locking booking (may still have a future scheduled ride outside window)
    if (lockingBookings.length === 0) {
        if (!driver?.isAvailable) {
            return { eligible: false, anchorBooking: null, reason: "DRIVER_UNAVAILABLE" };
        }
        return { eligible: true, anchorBooking: null, reason: "AVAILABLE" };
    }

    // Back-to-back queuing requires both platform feature AND driver's setting enabled,
    // no scheduled target booking collision, and at most 1 ongoing IN_PROGRESS ride with 0 queued rides.
    if (!driverBackToBackEnabled) {
        return { eligible: false, anchorBooking: null, reason: "DRIVER_BACK_TO_BACK_DISABLED" };
    }

    if (targetBooking?.isScheduled) {
        return { eligible: false, anchorBooking: null, reason: "BUSY_FOR_SCHEDULED_BOOKING" };
    }

    if (lockingBookings.length > 1) {
        return { eligible: false, anchorBooking: null, reason: "BACK_TO_BACK_QUEUE_FULL" };
    }

    const activeBooking = lockingBookings[0];
    if (
        activeBooking.status !== "IN_PROGRESS" ||
        BACK_TO_BACK_DISALLOWED_ACTIVE_TYPES.has(String(activeBooking.bookingType || "").toUpperCase())
    ) {
        return { eligible: false, anchorBooking: null, reason: "ACTIVE_BOOKING_NOT_ELIGIBLE_FOR_QUEUE" };
    }

    return {
        eligible: true,
        anchorBooking: activeBooking,
        reason: "BACK_TO_BACK_IN_PROGRESS",
    };
};

export const syncDriverAvailability = async (driverId, tx = prisma, now = new Date()) => {
    if (!driverId) return null;

    const [profile, blockingBookings] = await Promise.all([
        tx.driverProfile.findUnique({
            where: { driverId },
            select: { driverId: true, isOnline: true, isAvailable: true },
        }),
        tx.booking.findMany({
            where: {
                driverId,
                status: { in: BLOCKING_BOOKING_STATUSES },
            },
            select: {
                bookingId: true,
                status: true,
                isScheduled: true,
                scheduledAt: true,
            },
        }),
    ]);

    if (!profile) return null;

    const hasLockingBooking = blockingBookings.some((b) => isBookingLockingDriverNow(b, now));
    const nextIsAvailable = Boolean(profile.isOnline) && !hasLockingBooking;

    if (profile.isAvailable !== nextIsAvailable) {
        return tx.driverProfile.update({
            where: { driverId },
            data: {
                isAvailable: nextIsAvailable,
                updatedAt: new Date(),
            },
        });
    }

    return profile;
};

export const findEligibleDriversForBooking = async (
    booking,
    { limit = 8, radiusKm = 15, excludeDriverIds = [] } = {},
    tx = prisma,
) => {
    if (!booking?.vehicleCategoryId) {
        return [];
    }

    const backToBackEnabled = await isPlatformFeatureEnabled("driver.back_to_back_trips");

    const drivers = await tx.driverProfile.findMany({
        where: {
            isOnline: true,
            ...(backToBackEnabled ? {} : { isAvailable: true }),
            isBlockedByAdmin: false,
            status: "ACTIVE",
            vehicleId: {
                not: null,
            },
            user: {
                is: {
                    merchantId: booking?.merchantId ?? null,
                },
            },
        },
        include: {
            setting: {
                select: {
                    backToBackTrips: true,
                },
            },
            vehicle: {
                include: {
                    vehicleCategory: true,
                },
            },
            user: {
                select: {
                    fullName: true,
                    profileImage: true,
                    merchantId: true,
                    wallet: {
                        select: {
                            balance: true,
                        },
                    },
                },
            },
        },
    });

    const pickupLat = toNumber(booking.pickupLat);
    const pickupLng = toNumber(booking.pickupLong);
    const driverBlockingBookings = await getDispatchBlockingBookingsByDriverId(
        drivers.map((driver) => driver.driverId),
        tx,
    );

    const now = new Date();
    const minBalanceMap = await getMerchantMinimumWalletBalanceMap(drivers.map((d) => d.user?.merchantId || d.merchantId || booking?.merchantId));
    const filtered = [];

    for (const driver of drivers) {
        if (excludeDriverIds.includes(driver.driverId)) {
            console.log(`[DriverMatchDebug] Driver ${driver.driverId} excluded because they are in excludeDriverIds.`);
            continue;
        }

        if (!driver.isMerchantOwned) {
            const walletBalance = Number(driver.user?.wallet?.balance || 0);
            const minRequired = minBalanceMap.get(driver.user?.merchantId || driver.merchantId || booking?.merchantId) ?? 0;
            if (walletBalance < minRequired) {
                console.log(`[DriverMatchDebug] Driver ${driver.driverId} excluded due to low/negative wallet balance: ₹${walletBalance} < min ₹${minRequired}`);
                continue;
            }
        }

        const blockingBookings = driverBlockingBookings.get(driver.driverId) || [];
        const availabilityEval = evaluateDriverBackToBackEligibility({
            driver,
            blockingBookings,
            now,
            backToBackEnabled,
            targetBooking: booking,
        });
        if (!availabilityEval.eligible) {
            console.log(`[DriverMatchDebug] Driver ${driver.driverId} excluded (${availabilityEval.reason}).`);
            continue;
        }

        if (!driver.vehicle?.verified) {
            console.log(`[DriverMatchDebug] Driver ${driver.driverId} excluded because vehicle is not verified:`, driver.vehicle);
            continue;
        }
        if (driver.vehicle?.vehicleCategoryId !== booking.vehicleCategoryId) {
            console.log(`[DriverMatchDebug] Driver ${driver.driverId} excluded because of category mismatch. Driver vehicleCategory: ${driver.vehicle?.vehicleCategoryId}, Booking category: ${booking.vehicleCategoryId}`);
            continue;
        }
        if (booking.pickupCityId && driver.cityId && booking.pickupCityId !== driver.cityId) {
            console.log(`[DriverMatchDebug] Driver ${driver.driverId} excluded because of city mismatch.`);
            continue;
        }

        // For drivers on an IN_PROGRESS ride eligible for back-to-back, measure from their current trip dropoff
        const anchorDropLat = availabilityEval.anchorBooking ? toNumber(availabilityEval.anchorBooking.dropLat) : 0;
        const anchorDropLng = availabilityEval.anchorBooking ? toNumber(availabilityEval.anchorBooking.dropLong) : 0;
        const originLat = anchorDropLat && anchorDropLng ? anchorDropLat : toNumber(driver.locationLat);
        const originLng = anchorDropLat && anchorDropLng ? anchorDropLng : toNumber(driver.locationLong);

        const distanceKm = originLat && originLng
            ? getDistanceKm(originLat, originLng, pickupLat, pickupLng)
            : Number.MAX_SAFE_INTEGER;

        if (distanceKm > radiusKm) {
            console.log(`[DriverMatchDebug] Driver ${driver.driverId} excluded because distance ${distanceKm} > radius ${radiusKm}`);
            continue;
        }

        const driverDocumentsApproved = await isDriverApprovedForDispatch(
            driver,
            driver.user?.merchantId || booking.merchantId || null,
            tx,
        );
        if (!driverDocumentsApproved) {
            console.log(`[DriverMatchDebug] Driver ${driver.driverId} excluded because driverDocumentsApproved is false.`);
            continue;
        }

        console.log(`[DriverMatchDebug] Driver ${driver.driverId} is eligible (${availabilityEval.reason})! Distance: ${distanceKm}`);
        filtered.push({
            ...driver,
            dispatchDistanceKm: Number(distanceKm.toFixed(2)),
            isBackToBackMatch: Boolean(availabilityEval.anchorBooking),
        });
    }

    // Prefer free drivers ahead of busy back-to-back drivers at similar distances
    filtered.sort((left, right) => {
        if (left.isBackToBackMatch !== right.isBackToBackMatch) {
            return left.isBackToBackMatch ? 1 : -1;
        }
        return left.dispatchDistanceKm - right.dispatchDistanceKm;
    });

    return filtered.slice(0, limit);
};
