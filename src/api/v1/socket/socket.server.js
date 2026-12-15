import { Server } from "socket.io";
import prisma from "../config/db.js";
import { toRound2 } from "../utils/currency.js";
import { verifyAppToken, isAppTokenRevoked } from "../utils/jwt.js";
import { validateSingleSession } from "../helper/auth/session.helper.js";
import {
    activeBookingFormatter,
    bookingResponseFormatter,
} from "../formatters/user/ride/rideBooking.formatter.js";
import {
    driverBookingResponseFormatter,
    getDriverActiveBookingFormatter,
    prioritizeDriverActiveBookings,
} from "../formatters/driver/booking/driverBooking.formatter.js";

import { corsOriginValidator } from "../helper/common/cors/dynamicCors.helper.js";
import { getAdminTrackingVehicleIcons, resolveTrackingVehicleIcon } from "../utils/tracking.util.js";
import { haversineDistance } from "../utils/geospatial.js";
import { isBookingChatEligible } from "../formatters/user/bookingUiRules.formatter.js";
import { sendPushNotification } from "../services/pushNotification.service.js";
import { getBookingChatHistoryHelper } from "../helper/user/booking/unifiedBooking.helper.js";
import { resolveVehicleCategoryContext } from "../helper/user/pricing/userPricingResolver.helper.js";
import { recordTripLocationPing } from "../services/tripDistanceTracker.service.js";
import {
    canSendNegativeWalletReminder,
    recordNegativeWalletReminderSent,
    buildNegativeWalletPayload,
    getMerchantMinimumWalletBalance,
} from "../helper/driver/wallet/driverNegativeWallet.helper.js";
import {
    registerWebRTCSocketHandlers,
    handleSocketDisconnect,
    terminateActiveCallsForBooking,
} from "../services/webrtcSignaling.service.js";

let io = null;

const DRIVER_ROOM_PREFIX = "driver:";
const PASSENGER_ROOM_PREFIX = "passenger:";
const BOOKING_ROOM_PREFIX = "booking:";
const SESSION_ROOM_PREFIX = "session:";

const buildDriverRoom = (driverId, merchantId = null) => {
    const activeMerchantId = merchantId || "default";
    return `merchant:${activeMerchantId}:${DRIVER_ROOM_PREFIX}${driverId}`;
};
const buildPassengerRoom = (passengerId, merchantId = null) => {
    const activeMerchantId = merchantId || "default";
    return `merchant:${activeMerchantId}:${PASSENGER_ROOM_PREFIX}${passengerId}`;
};
const buildBookingRoom = (bookingId, merchantId = null) => {
    const activeMerchantId = merchantId || "default";
    return `merchant:${activeMerchantId}:${BOOKING_ROOM_PREFIX}${bookingId}`;
};
const buildSessionRoom = (sessionId) => `${SESSION_ROOM_PREFIX}${sessionId}`;
const NEARBY_DRIVERS_ROOM_PREFIX = "nearby_drivers:";

const buildNearbyDriversRoom = (merchantId = null) => {
    const activeMerchantId = merchantId || "default";
    return `merchant:${activeMerchantId}:${NEARBY_DRIVERS_ROOM_PREFIX}room`;
};

const LIVE_TRACKING_BOOKING_STATUSES = ["ACCEPTED", "SCHEDULED_CONFIRMED", "ARRIVED", "IN_PROGRESS"];

const getTokenFromHandshake = (socket) => {
    const authToken = socket.handshake?.auth?.token;
    if (authToken) return authToken;

    const header = socket.handshake?.headers?.authorization;
    if (header?.startsWith("Bearer ")) {
        return header.split(" ")[1];
    }

    return null;
};

const resolveSocketUser = async (token, socketId = null) => {
    console.log(`[Socket:Auth:Attempt] socketId=${socketId || "unknown"} verifying token...`);
    const decodedPayload = verifyAppToken(token);

    if (await isAppTokenRevoked(token)) {
        console.warn(`[Socket:Auth:Failed] socketId=${socketId || "unknown"} reason="Token has been revoked"`);
        throw new Error("Token has been revoked");
    }

    const socketUserId = decodedPayload?.uid;

    if (!socketUserId) {
        console.warn(`[Socket:Auth:Failed] socketId=${socketId || "unknown"} reason="Invalid token payload: missing uid"`);
        throw new Error("Invalid token payload");
    }

    const user = await prisma.user.findUnique({
        where: {
            uid: socketUserId,
        },
        select: {
            uid: true,
            userRole: true,
            activeSessionId: true,
            merchantId: true,
        },
    });

    if (!user) {
        console.warn(`[Socket:Auth:Failed] socketId=${socketId || "unknown"} reason="User not found in DB: uid=${socketUserId}"`);
        throw new Error("User not found");
    }

    const sessionValidation = await validateSingleSession(decodedPayload, user);

    if (!sessionValidation.ok) {
        console.warn(`[Socket:Auth:Failed] socketId=${socketId || "unknown"} uid=${socketUserId} reason="${sessionValidation.message}"`);
        throw new Error(sessionValidation.message);
    }

    console.log(`[Socket:Auth:Success] socketId=${socketId || "unknown"} uid=${socketUserId} role=${user.userRole} merchantId=${user.merchantId || "null"} sessionId=${decodedPayload.sid || "null"}`);

    return {
        userId: socketUserId,
        userRole: user.userRole,
        merchantId: user.merchantId || null,
        sessionId: decodedPayload.sid || null,
    };
};

const emitActiveBookingSnapshot = async (socket) => {
    const userId = socket.data.userId;
    const userRole = socket.data.userRole;

    console.log(`[Socket:Snapshot:Fetch] socketId=${socket.id} userId=${userId} role=${userRole} querying active booking snapshot...`);

    try {
        if (userRole === "PASSENGER") {
            const activeBooking = await prisma.booking.findFirst(
                activeBookingFormatter(userId),
            );

            if (activeBooking?.vehicleCategory) {
                const vehicleIcons = await getAdminTrackingVehicleIcons();
                activeBooking.vehicleCategory.trackingIcon = resolveTrackingVehicleIcon(
                    activeBooking.vehicleCategory.superType,
                    vehicleIcons
                );
            }

            if (activeBooking) {
                console.log(`[Socket:Snapshot:Found] socketId=${socket.id} audience=PASSENGER bookingId=${activeBooking.bookingId} status=${activeBooking.status}`);
            } else {
                console.log(`[Socket:Snapshot:Empty] socketId=${socket.id} audience=PASSENGER userId=${userId} has no active booking`);
            }

            socket.emit("booking.active.snapshot", {
                audience: "PASSENGER",
                hasActiveBooking: Boolean(activeBooking),
                booking: activeBooking ? bookingResponseFormatter(activeBooking) : null,
                emittedAt: new Date().toISOString(),
            });

            return;
        }

        if (userRole === "DRIVER") {
            const activeCandidates = await prisma.booking.findMany(
                getDriverActiveBookingFormatter(userId),
            );
            const { activeBooking, queuedBooking } = prioritizeDriverActiveBookings(activeCandidates);

            if (activeBooking) {
                console.log(`[Socket:Snapshot:Found] socketId=${socket.id} audience=DRIVER bookingId=${activeBooking.bookingId} status=${activeBooking.status}`);
            } else {
                console.log(`[Socket:Snapshot:Empty] socketId=${socket.id} audience=DRIVER userId=${userId} has no active booking`);
            }

            socket.emit("driver.active.snapshot", {
                audience: "DRIVER",
                hasActiveBooking: Boolean(activeBooking),
                booking: activeBooking ? driverBookingResponseFormatter(activeBooking) : null,
                queuedBooking: queuedBooking ? driverBookingResponseFormatter(queuedBooking) : null,
                emittedAt: new Date().toISOString(),
            });

            // Check if driver wallet balance is below merchant minimum on connection (throttled to 3 minutes cooldown)
            if (canSendNegativeWalletReminder(userId)) {
                const driverProfileCheck = await prisma.driverProfile.findUnique({
                    where: { driverId: userId },
                    select: {
                        isMerchantOwned: true,
                        user: {
                            select: {
                                merchantId: true,
                                wallet: {
                                    select: { balance: true }
                                }
                            }
                        }
                    }
                });

                if (driverProfileCheck && !driverProfileCheck.isMerchantOwned) {
                    const balance = toRound2(driverProfileCheck.user?.wallet?.balance || 0);
                    const minimumWalletBalance = await getMerchantMinimumWalletBalance(driverProfileCheck.user?.merchantId);
                    if (balance < minimumWalletBalance) {
                        recordNegativeWalletReminderSent(userId);
                        socket.emit("driver.wallet.negative_balance", buildNegativeWalletPayload(userId, balance, minimumWalletBalance));
                    }
                }
            }
        }
    } catch (error) {
        console.error(`[Socket:Snapshot:Error] socketId=${socket.id} userId=${userId} error="${error.message}"`);
        socket.emit("socket.snapshot_error", {
            message: error.message || "Failed to load active booking snapshot.",
            emittedAt: new Date().toISOString(),
        });
    }
};

const normalizeCoordinate = (value) => {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
};

const normalizeHeading = (value) => {
    if (value === undefined || value === null || value === "") {
        return null;
    }

    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
};

const fetchNearbyDriversForSocket = async (
    merchantId,
    latitude,
    longitude,
    searchRadiusKm = 2,
    vehicleCategoryId = null,
    resolvedCategoryContext = null
) => {
    let matchingCategoryIds = [];
    let resolvedCategory = resolvedCategoryContext;

    if (vehicleCategoryId && !resolvedCategory) {
        resolvedCategory = await resolveVehicleCategoryContext(vehicleCategoryId).catch(() => null);
    }

    if (resolvedCategory) {
        matchingCategoryIds = [
            resolvedCategory.vehicleCategoryId,
            resolvedCategory.legacyVehicleCategoryId,
        ].filter(Boolean);
    } else if (vehicleCategoryId) {
        matchingCategoryIds = [vehicleCategoryId];
    }

    console.log(
        `[Socket:Nearby:FetchDrivers:Start] merchantId=${merchantId || "ALL"} coords=(${latitude}, ${longitude}) radius=${searchRadiusKm}km inputCategoryId=${vehicleCategoryId} matchingCategoryIds=${JSON.stringify(matchingCategoryIds)}`
    );

    const whereClause = {
        isAvailable: true,
        status: "ACTIVE",
        isOnline: true,
        isBlockedByAdmin: false,
        locationLat: { not: null },
        locationLong: { not: null },
        vehicleId: { not: null },
        vehicle: {
            verified: true,
            isActive: true,
            ...(matchingCategoryIds.length > 0 ? { vehicleCategoryId: { in: matchingCategoryIds } } : {}),
        },
    };

    if (merchantId) {
        whereClause.user = { merchantId };
    }

    const allDriversRaw = await prisma.driverProfile.findMany({
        where: whereClause,
        select: {
            driverId: true,
            isMerchantOwned: true,
            locationLat: true,
            locationLong: true,
            updatedAt: true,
            vehicle: {
                select: {
                    vehicleCategoryId: true,
                    vehicleCategory: {
                        select: {
                            superType: true,
                            name: true,
                        },
                    },
                },
            },
            user: {
                select: {
                    wallet: {
                        select: {
                            balance: true,
                        },
                    },
                },
            },
        },
    });

    const allDrivers = allDriversRaw.filter(
        (driver) => driver.isMerchantOwned || Number(driver.user?.wallet?.balance || 0) >= 0
    );

    console.log(
        `[Socket:Nearby:FetchDrivers:DBResult] foundEligibleDriversInDB=${allDrivers.length} matchingCategoryIds=${JSON.stringify(matchingCategoryIds)}`
    );

    if (allDrivers.length === 0) {
        const totalOnlineDrivers = await prisma.driverProfile.count({
            where: {
                isOnline: true,
                ...(merchantId ? { user: { merchantId } } : {}),
            },
        }).catch(() => 0);

        const totalAvailableOnlineDrivers = await prisma.driverProfile.count({
            where: {
                isOnline: true,
                isAvailable: true,
                status: "ACTIVE",
                isBlockedByAdmin: false,
                ...(merchantId ? { user: { merchantId } } : {}),
            },
        }).catch(() => 0);

        console.warn(
            `[Socket:Nearby:FetchDrivers:Diagnostic] totalOnlineForMerchant=${totalOnlineDrivers} totalAvailableOnlineForMerchant=${totalAvailableOnlineDrivers} driversMatchingVehicleFilter=0. Possible cause: driver vehicle category mismatch or vehicle unverified/inactive.`
        );
    }

    const vehicleIcons = await getAdminTrackingVehicleIcons();

    const candidates = allDrivers.map((driver) => {
        const driverLat = Number(driver.locationLat);
        const driverLng = Number(driver.locationLong);
        const distKm = haversineDistance(
            { latitude, longitude },
            { latitude: driverLat, longitude: driverLng }
        );

        return {
            driver,
            driverLat,
            driverLng,
            distKm,
        };
    });

    candidates.forEach(({ driver, driverLat, driverLng, distKm }) => {
        const inRadius = distKm <= searchRadiusKm;
        console.log(
            `[Socket:Nearby:Candidate] driverId=${driver.driverId} pos=(${driverLat}, ${driverLng}) dist=${Math.round(distKm * 1000)}m withinRadius=${inRadius}`
        );
    });

    const inRangeDrivers = candidates
        .filter((item) => item.distKm <= searchRadiusKm)
        .map(({ driver, driverLat, driverLng, distKm }) => {
            const superType =
                driver.vehicle?.vehicleCategory?.superType ||
                (resolvedCategory?.vehicleCategory?.vehicleType === "TWO_WHEELER"
                    ? "BIKE"
                    : resolvedCategory?.vehicleCategory?.vehicleType === "THREE_WHEELER"
                        ? "AUTO"
                        : "CAR");

            const categoryName =
                resolvedCategory?.vehicleCategory?.name ||
                driver.vehicle?.vehicleCategory?.name ||
                "Cab";

            return {
                driverId: driver.driverId,
                latitude: driverLat,
                longitude: driverLng,
                heading: 180,
                speed: 0,
                movementStatus: "STANDING",
                vehicleCategoryId: vehicleCategoryId || driver.vehicle?.vehicleCategoryId || null,
                vehicleCategoryType: superType,
                vehicleCategoryName: categoryName,
                trackingIcon: resolveTrackingVehicleIcon(superType, vehicleIcons),
                distanceKm: Math.round(distKm * 100) / 100,
                updatedAt: driver.updatedAt ? new Date(driver.updatedAt).toISOString() : new Date().toISOString(),
            };
        });

    console.log(
        `[Socket:Nearby:FetchDrivers:Done] totalDriversWithinRadius=${inRangeDrivers.length} of ${allDrivers.length} DB candidates`
    );

    return inRangeDrivers;
};

const registerSocketHandlers = (socket) => {
    const userId = socket.data.userId;
    const userRole = socket.data.userRole;

    if (userRole === "DRIVER") {
        const driverRoom = buildDriverRoom(userId, socket.data.merchantId);
        socket.join(driverRoom);
        console.log(`[Socket:Room:Join] socketId=${socket.id} joined driver room: "${driverRoom}"`);
    }

    if (userRole === "PASSENGER") {
        const passengerRoom = buildPassengerRoom(userId, socket.data.merchantId);
        socket.join(passengerRoom);
        console.log(`[Socket:Room:Join] socketId=${socket.id} joined passenger room: "${passengerRoom}"`);
    }

    if (socket.data.sessionId) {
        const sessionRoom = buildSessionRoom(socket.data.sessionId);
        socket.join(sessionRoom);
        console.log(`[Socket:Room:Join] socketId=${socket.id} joined session room: "${sessionRoom}"`);
    }

    // Register WebRTC Voice Calling Realtime Signaling Listeners
    registerWebRTCSocketHandlers(socket, io);

    socket.on("booking.subscribe", async ({ bookingId } = {}, callback = () => { }) => {
        console.log(`[Socket:Subscribe:Booking:Attempt] socketId=${socket.id} userId=${userId} bookingId=${bookingId}`);
        try {
            if (!bookingId) {
                console.warn(`[Socket:Subscribe:Booking:Rejected] socketId=${socket.id} userId=${userId} reason="bookingId is required"`);
                callback({ ok: false, message: "bookingId is required." });
                return;
            }

            const booking = await prisma.booking.findUnique({
                where: { bookingId: bookingId },
                select: {
                    bookingId: true,
                    passengerId: true,
                    driverId: true,
                    merchantId: true,
                    status: true,
                },
            });

            if (!booking) {
                console.warn(`[Socket:Subscribe:Booking:Rejected] socketId=${socket.id} userId=${userId} bookingId=${bookingId} reason="Booking not found"`);
                callback({ ok: false, message: "Booking not found." });
                return;
            }

            const isPassengerOwner = booking.passengerId === userId;
            const isAssignedDriver = booking.driverId === userId;
            const isSameMerchant = !booking.merchantId || booking.merchantId === socket.data.merchantId;

            if ((!isPassengerOwner && !isAssignedDriver) || !isSameMerchant) {
                console.warn(`[Socket:Subscribe:Booking:Rejected] socketId=${socket.id} userId=${userId} bookingId=${bookingId} reason="Not allowed (isOwner=${isPassengerOwner}, isDriver=${isAssignedDriver}, isSameMerchant=${isSameMerchant})"`);
                callback({ ok: false, message: "Not allowed to subscribe this booking." });
                return;
            }

            const bookingRoom = buildBookingRoom(bookingId, booking.merchantId);
            socket.join(bookingRoom);
            console.log(`[Socket:Subscribe:Booking:Success] socketId=${socket.id} userId=${userId} joined booking room: "${bookingRoom}" (status=${booking.status})`);
            callback({ ok: true, bookingId });

            // If passenger subscribes to an active ride with assigned driver, immediately emit driver's current location to this passenger
            if (isPassengerOwner && booking.driverId && LIVE_TRACKING_BOOKING_STATUSES.includes(booking.status)) {
                try {
                    const assignedDriver = await prisma.driverProfile.findUnique({
                        where: { driverId: booking.driverId },
                        select: {
                            driverId: true,
                            locationLat: true,
                            locationLong: true,
                            vehicle: {
                                select: {
                                    vehicleCategory: {
                                        select: {
                                            superType: true,
                                        },
                                    },
                                },
                            },
                        },
                    });

                    if (assignedDriver?.locationLat && assignedDriver?.locationLong) {
                        const vehicleIcons = await getAdminTrackingVehicleIcons();
                        const superType = assignedDriver.vehicle?.vehicleCategory?.superType || null;
                        const trackingIcon = resolveTrackingVehicleIcon(superType, vehicleIcons);

                        socket.emit("driver.location.updated", {
                            audience: "BOOKING",
                            driverId: assignedDriver.driverId,
                            bookingId,
                            latitude: Number(assignedDriver.locationLat),
                            longitude: Number(assignedDriver.locationLong),
                            heading: 0,
                            speed: 0,
                            emittedAt: new Date().toISOString(),
                            superType,
                            trackingIcon,
                            isInitialSnapshot: true,
                        });
                        console.log(`[Socket:Subscribe:Booking:ImmediateLocation] Emitted initial driver location to passenger userId=${userId} for bookingId=${bookingId}`);
                    }
                } catch (locErr) {
                    console.error("[Socket:Subscribe:Booking:ImmediateLocation:Error]", locErr.message);
                }
            }
        } catch (error) {
            console.error(`[Socket:Subscribe:Booking:Error] socketId=${socket.id} userId=${userId} bookingId=${bookingId} error="${error.message}"`);
            callback({ ok: false, message: error.message || "Failed to subscribe booking." });
        }
    });

    socket.on("booking.unsubscribe", ({ bookingId } = {}, callback = () => { }) => {
        console.log(`[Socket:Unsubscribe:Booking:Attempt] socketId=${socket.id} userId=${userId} bookingId=${bookingId}`);
        if (!bookingId) {
            callback({ ok: false, message: "bookingId is required." });
            return;
        }

        const scopedRoom = buildBookingRoom(bookingId, socket.data.merchantId);
        const unscopedRoom = buildBookingRoom(bookingId, null);
        socket.leave(scopedRoom);
        socket.leave(unscopedRoom);
        console.log(`[Socket:Unsubscribe:Booking:Success] socketId=${socket.id} userId=${userId} left rooms: "${scopedRoom}", "${unscopedRoom}"`);
        callback({ ok: true, bookingId });
    });

    // ============================================================
    // IN-RIDE CHAT EVENTS
    // ============================================================

    socket.on("booking.chat:send", async (payload = {}, callback = () => { }) => {
        const bookingId = payload.bookingId;
        const messageText = typeof payload.message === "string" ? payload.message.trim() : "";
        const clientMessageId = payload.clientMessageId || null;

        console.log(`[Socket:Chat:Send:Attempt] socketId=${socket.id} userId=${userId} role=${userRole} bookingId=${bookingId}`);

        try {
            if (!bookingId || !messageText) {
                console.warn(`[Socket:Chat:Send:Rejected] socketId=${socket.id} userId=${userId} reason="bookingId and non-empty message are required"`);
                callback({ ok: false, message: "bookingId and non-empty message are required." });
                return;
            }

            if (messageText.length > 1000) {
                callback({ ok: false, message: "Message cannot exceed 1000 characters." });
                return;
            }

            const booking = await prisma.booking.findUnique({
                where: { bookingId },
                select: {
                    bookingId: true,
                    passengerId: true,
                    driverId: true,
                    merchantId: true,
                    status: true,
                    chatHistory: true,
                },
            });

            if (!booking) {
                console.warn(`[Socket:Chat:Send:Rejected] socketId=${socket.id} userId=${userId} bookingId=${bookingId} reason="Booking not found"`);
                callback({ ok: false, message: "Booking not found." });
                return;
            }

            const isPassenger = booking.passengerId === userId && userRole === "PASSENGER";
            const isDriver = booking.driverId === userId && userRole === "DRIVER";

            if (!isPassenger && !isDriver) {
                console.warn(`[Socket:Chat:Send:Rejected] socketId=${socket.id} userId=${userId} bookingId=${bookingId} reason="Unauthorized participant (role=${userRole})"`);
                callback({ ok: false, message: "Unauthorized: You are not a participant in this ride." });
                return;
            }

            if (!isBookingChatEligible(booking)) {
                console.warn(`[Socket:Chat:Send:Rejected] socketId=${socket.id} userId=${userId} bookingId=${bookingId} reason="Chat not active for status=${booking.status}"`);
                callback({
                    ok: false,
                    message: `Chat is disabled when ride is in ${booking.status} status.`,
                    canChat: false,
                });
                return;
            }

            // Resolve sender display name
            let senderName = userRole === "DRIVER" ? "Driver" : "Passenger";
            if (userRole === "DRIVER") {
                const drv = await prisma.driverProfile.findUnique({
                    where: { driverId: userId },
                    select: { firstName: true, lastName: true },
                });
                if (drv) senderName = [drv.firstName, drv.lastName].filter(Boolean).join(" ").trim() || "Driver";
            } else {
                const psg = await prisma.passengerProfile.findUnique({
                    where: { passengerId: userId },
                    select: { firstName: true, lastName: true },
                });
                if (psg) senderName = [psg.firstName, psg.lastName].filter(Boolean).join(" ").trim() || "Passenger";
            }

            const messageId = `msg_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
            const sentAt = new Date().toISOString();

            const chatMessage = {
                messageId,
                clientMessageId,
                bookingId,
                senderId: userId,
                senderRole: userRole,
                senderName,
                message: messageText,
                status: "SENT",
                sentAt,
                readAt: null,
            };

            const existingHistory = Array.isArray(booking.chatHistory) ? booking.chatHistory : [];
            const updatedHistory = [...existingHistory, chatMessage];

            await prisma.booking.update({
                where: { bookingId },
                data: { chatHistory: updatedHistory },
            });

            const bookingRoom = buildBookingRoom(bookingId, booking.merchantId);

            // Auto-clear typing indicator on message send
            if (socket.data.typingBookingId === bookingId) {
                socket.data.typingBookingId = null;
                socket.to(bookingRoom).emit("booking.chat:typing", {
                    bookingId,
                    senderId: userId,
                    senderRole: userRole,
                    isTyping: false,
                });
            }

            io.to(bookingRoom).emit("booking.chat:message", chatMessage);
            console.log(`[Socket:Chat:Send:Success] socketId=${socket.id} userId=${userId} bookingId=${bookingId} messageId=${messageId} broadcastRoom="${bookingRoom}"`);

            callback({ ok: true, message: chatMessage });

            // Push notification to recipient if not currently connected
            const recipientId = userRole === "PASSENGER" ? booking.driverId : booking.passengerId;
            const recipientRole = userRole === "PASSENGER" ? "DRIVER" : "PASSENGER";

            if (recipientId) {
                sendPushNotification(
                    recipientId,
                    recipientRole,
                    `New message from ${senderName}`,
                    messageText,
                    {
                        type: "BOOKING_CHAT",
                        bookingId,
                        messageId,
                    }
                ).catch((err) => {
                    console.error(`[Socket:Chat:Push:Error] recipientId=${recipientId} error="${err.message}"`);
                });
            }
        } catch (error) {
            console.error(`[Socket:Chat:Send:Error] socketId=${socket.id} userId=${userId} error="${error.message}"`);
            callback({ ok: false, message: error.message || "Failed to send chat message." });
        }
    });

    socket.on("booking.chat:typing", async (payload = {}, callback = () => { }) => {
        const bookingId = payload.bookingId;
        const isTyping = Boolean(payload.isTyping);

        if (!bookingId) {
            if (typeof callback === "function") callback({ ok: false, message: "bookingId is required." });
            return;
        }

        try {
            const booking = await prisma.booking.findUnique({
                where: { bookingId },
                select: {
                    bookingId: true,
                    passengerId: true,
                    driverId: true,
                    merchantId: true,
                    status: true,
                },
            });

            if (!booking) {
                if (typeof callback === "function") callback({ ok: false, message: "Booking not found." });
                return;
            }

            const isPassenger = booking.passengerId === userId && userRole === "PASSENGER";
            const isDriver = booking.driverId === userId && userRole === "DRIVER";

            if (!isPassenger && !isDriver) {
                if (typeof callback === "function") callback({ ok: false, message: "Unauthorized." });
                return;
            }

            if (!isBookingChatEligible(booking)) {
                if (typeof callback === "function") callback({ ok: false, message: "Chat is disabled for inactive rides.", canChat: false });
                return;
            }

            if (isTyping) {
                socket.data.typingBookingId = bookingId;
            } else if (socket.data.typingBookingId === bookingId) {
                socket.data.typingBookingId = null;
            }

            const bookingRoom = buildBookingRoom(bookingId, booking.merchantId);
            socket.to(bookingRoom).emit("booking.chat:typing", {
                bookingId,
                senderId: userId,
                senderRole: userRole,
                isTyping,
            });

            console.log(`[Socket:Chat:Typing] socketId=${socket.id} userId=${userId} role=${userRole} bookingId=${bookingId} isTyping=${isTyping}`);
            if (typeof callback === "function") callback({ ok: true, bookingId, isTyping });
        } catch (error) {
            console.error(`[Socket:Chat:Typing:Error] socketId=${socket.id} error="${error.message}"`);
            if (typeof callback === "function") callback({ ok: false, message: error.message || "Failed to update typing state." });
        }
    });

    socket.on("booking.chat:read", async (payload = {}, callback = () => { }) => {
        const bookingId = payload.bookingId;

        if (!bookingId) {
            if (typeof callback === "function") callback({ ok: false, message: "bookingId is required." });
            return;
        }

        try {
            const booking = await prisma.booking.findUnique({
                where: { bookingId },
                select: {
                    bookingId: true,
                    passengerId: true,
                    driverId: true,
                    merchantId: true,
                    chatHistory: true,
                },
            });

            if (!booking) {
                if (typeof callback === "function") callback({ ok: false, message: "Booking not found." });
                return;
            }

            const isPassenger = booking.passengerId === userId && userRole === "PASSENGER";
            const isDriver = booking.driverId === userId && userRole === "DRIVER";

            if (!isPassenger && !isDriver) {
                if (typeof callback === "function") callback({ ok: false, message: "Unauthorized." });
                return;
            }

            const messages = Array.isArray(booking.chatHistory) ? booking.chatHistory : [];
            const readAt = new Date().toISOString();
            let hasUpdates = false;

            const updatedHistory = messages.map((msg) => {
                if (msg.senderId !== userId && msg.status !== "READ") {
                    hasUpdates = true;
                    return {
                        ...msg,
                        status: "READ",
                        readAt: msg.readAt || readAt,
                    };
                }
                return msg;
            });

            if (hasUpdates) {
                await prisma.booking.update({
                    where: { bookingId },
                    data: { chatHistory: updatedHistory },
                });

                const bookingRoom = buildBookingRoom(bookingId, booking.merchantId);
                io.to(bookingRoom).emit("booking.chat:read", {
                    bookingId,
                    readBy: userId,
                    readRole: userRole,
                    readAt,
                });
                console.log(`[Socket:Chat:Read] socketId=${socket.id} userId=${userId} bookingId=${bookingId} marked unread messages as READ`);
            }

            if (typeof callback === "function") callback({ ok: true, bookingId, readAt });
        } catch (error) {
            console.error(`[Socket:Chat:Read:Error] socketId=${socket.id} error="${error.message}"`);
            if (typeof callback === "function") callback({ ok: false, message: error.message || "Failed to mark chat as read." });
        }
    });

    socket.on("booking.chat:history", async (payload = {}, callback = () => { }) => {
        const bookingId = payload.bookingId;
        console.log(`[Socket:Chat:History:Attempt] socketId=${socket.id} userId=${userId} role=${userRole} bookingId=${bookingId}`);

        try {
            if (!bookingId) {
                if (typeof callback === "function") callback({ ok: false, message: "bookingId is required." });
                return;
            }

            const result = await getBookingChatHistoryHelper(
                userId,
                userRole,
                bookingId,
                socket.data.merchantId
            );

            if (!result.status) {
                console.warn(`[Socket:Chat:History:Rejected] socketId=${socket.id} userId=${userId} bookingId=${bookingId} reason="${result.message}"`);
                if (typeof callback === "function") callback({ ok: false, message: result.message });
                return;
            }

            console.log(`[Socket:Chat:History:Success] socketId=${socket.id} userId=${userId} bookingId=${bookingId} messageCount=${result.data?.totalMessages ?? 0}`);

            if (typeof callback === "function") {
                callback({ ok: true, data: result.data });
            }

            socket.emit("booking.chat:history", result.data);
        } catch (error) {
            console.error(`[Socket:Chat:History:Error] socketId=${socket.id} userId=${userId} error="${error.message}"`);
            if (typeof callback === "function") callback({ ok: false, message: error.message || "Failed to fetch chat history." });
        }
    });


    const handleNearbySubscribe = async (payload = {}, callback = () => { }) => {
        const latitude = normalizeCoordinate(payload.lat ?? payload.latitude);
        const longitude = normalizeCoordinate(payload.lng ?? payload.longitude ?? payload.long);
        const searchRadiusKm = Math.min(15, Math.max(0.5, Number(payload.searchRadiusKm || 2)));
        const vehicleCategoryId = payload.vehicleCategoryId ? String(payload.vehicleCategoryId).trim() : null;

        console.log(`[Socket:Subscribe:Nearby:Attempt] socketId=${socket.id} userId=${userId} coords=(${latitude}, ${longitude}) radius=${searchRadiusKm}km vehicleCategoryId=${vehicleCategoryId}`);

        if (latitude === null || longitude === null) {
            console.warn(`[Socket:Subscribe:Nearby:Rejected] socketId=${socket.id} userId=${userId} reason="Valid latitude and longitude are required"`);
            if (typeof callback === "function") callback({ ok: false, message: "Valid latitude and longitude are required." });
            return;
        }

        if (!vehicleCategoryId) {
            console.warn(`[Socket:Subscribe:Nearby:Rejected] socketId=${socket.id} userId=${userId} reason="Valid vehicleCategoryId is required"`);
            if (typeof callback === "function") callback({ ok: false, message: "Valid vehicleCategoryId is required." });
            return;
        }

        const categoryContext = await resolveVehicleCategoryContext(vehicleCategoryId).catch((err) => {
            console.error(`[Socket:Subscribe:Nearby:ResolveError] vehicleCategoryId=${vehicleCategoryId} error="${err.message}"`);
            return null;
        });

        if (!categoryContext) {
            console.warn(`[Socket:Subscribe:Nearby:Rejected] socketId=${socket.id} userId=${userId} reason="Vehicle category not found or inactive: ${vehicleCategoryId}"`);
            if (typeof callback === "function") callback({ ok: false, message: "Vehicle category not found or inactive." });
            return;
        }

        const categoryName = categoryContext.vehicleCategory?.name || categoryContext.legacyVehicleCategory?.name || "Cab";
        const matchingCategoryIds = [
            categoryContext.vehicleCategoryId,
            categoryContext.legacyVehicleCategoryId,
        ].filter(Boolean);

        console.log(`[Socket:Subscribe:Nearby:CategoryResolved] socketId=${socket.id} userId=${userId} name="${categoryName}" masterId=${categoryContext.vehicleCategoryId} legacyId=${categoryContext.legacyVehicleCategoryId} matchingIds=${JSON.stringify(matchingCategoryIds)}`);

        socket.data.nearbyDriversSubscription = {
            latitude,
            longitude,
            searchRadiusKm,
            vehicleCategoryId,
            matchingCategoryIds,
        };
        socket.data.visibleDrivers = new Set();

        const nearbyRoom = buildNearbyDriversRoom(socket.data.merchantId);
        socket.join(nearbyRoom);

        try {
            const drivers = await fetchNearbyDriversForSocket(
                socket.data.merchantId,
                latitude,
                longitude,
                searchRadiusKm,
                vehicleCategoryId,
                categoryContext
            );

            for (const d of drivers) {
                socket.data.visibleDrivers.add(d.driverId);
            }

            console.log(`[Socket:Subscribe:Nearby:Success] socketId=${socket.id} userId=${userId} room="${nearbyRoom}" category="${categoryName}" foundDrivers=${drivers.length}`);

            socket.emit("nearby.drivers", {
                audience: "PASSENGER",
                latitude,
                longitude,
                searchRadiusKm,
                vehicleCategoryId,
                vehicleCategoryName: categoryName,
                driversCount: drivers.length,
                drivers,
                emittedAt: new Date().toISOString(),
            });

            if (typeof callback === "function") {
                callback({
                    ok: true,
                    message: "Subscribed to nearby drivers",
                    searchRadiusKm,
                    vehicleCategoryId,
                    vehicleCategoryName: categoryName,
                    driversCount: drivers.length,
                });
            }
        } catch (error) {
            console.error(`[Socket:Subscribe:Nearby:Error] socketId=${socket.id} userId=${userId} error="${error.message}"`);
            if (typeof callback === "function") callback({ ok: false, message: error.message || "Failed to fetch nearby drivers" });
        }
    };

    socket.on("nearby.drivers:subscribe", handleNearbySubscribe);
    socket.on("nearby:drivers:subscribe", handleNearbySubscribe);

    const handleNearbyUnsubscribe = (payload = {}, callback = () => { }) => {
        console.log(`[Socket:Unsubscribe:Nearby] socketId=${socket.id} userId=${userId}`);
        socket.data.nearbyDriversSubscription = null;
        if (socket.data.visibleDrivers) {
            socket.data.visibleDrivers.clear();
        }
        const nearbyRoom = buildNearbyDriversRoom(socket.data.merchantId);
        socket.leave(nearbyRoom);
        callback({ ok: true, message: "Unsubscribed from nearby drivers" });
    };

    socket.on("nearby.drivers:unsubscribe", handleNearbyUnsubscribe);
    socket.on("nearby:drivers:unsubscribe", handleNearbyUnsubscribe);

    const handleDriverUpdateLocation = async (payload = {}, callback = () => { }) => {
        const latitude = normalizeCoordinate(payload.lat ?? payload.latitude);
        const longitude = normalizeCoordinate(payload.lng ?? payload.longitude ?? payload.long);
        const heading = normalizeHeading(payload.heading);
        const speed = Number(payload.speed || 0);
        const bookingId = payload.bookingId ? String(payload.bookingId) : null;

        console.log(`[Socket:Driver:LocationUpdate:Received] socketId=${socket.id} driverId=${userId} coords=(${latitude}, ${longitude}) heading=${heading} speed=${speed} bookingId=${bookingId || "none"}`);

        try {
            if (userRole !== "DRIVER") {
                console.warn(`[Socket:Driver:LocationUpdate:Rejected] socketId=${socket.id} userId=${userId} reason="User role is not DRIVER (${userRole})"`);
                callback({ ok: false, message: "Only drivers can update location." });
                return;
            }

            if (latitude === null || longitude === null) {
                console.warn(`[Socket:Driver:LocationUpdate:Rejected] socketId=${socket.id} driverId=${userId} reason="Invalid coordinates (${payload.lat}, ${payload.lng})"`);
                callback({ ok: false, message: "Valid latitude and longitude are required." });
                return;
            }

            // Check if driver wallet balance is below merchant minimum during location update (throttled to 3 minutes cooldown)
            if (canSendNegativeWalletReminder(userId)) {
                const driverLocationProfile = await prisma.driverProfile.findUnique({
                    where: { driverId: userId },
                    select: {
                        isMerchantOwned: true,
                        isOnline: true,
                        user: {
                            select: {
                                merchantId: true,
                                wallet: {
                                    select: { balance: true }
                                }
                            }
                        }
                    }
                });

                if (driverLocationProfile && !driverLocationProfile.isMerchantOwned) {
                    const balance = toRound2(driverLocationProfile.user?.wallet?.balance || 0);
                    const minimumWalletBalance = await getMerchantMinimumWalletBalance(driverLocationProfile.user?.merchantId);
                    if (balance < minimumWalletBalance) {
                        if (driverLocationProfile.isOnline) {
                            await prisma.driverProfile.update({
                                where: { driverId: userId },
                                data: { isOnline: false, isAvailable: false, updatedAt: new Date() }
                            }).catch(() => { });
                        }
                        recordNegativeWalletReminderSent(userId);
                        socket.emit("driver.wallet.negative_balance", buildNegativeWalletPayload(userId, balance, minimumWalletBalance));
                    }
                }
            }

            await prisma.driverProfile.update({
                where: {
                    driverId: userId,
                },
                data: {
                    locationLat: latitude,
                    locationLong: longitude,
                    updatedAt: new Date(),
                },
            });

            console.log(`[Socket:Driver:LocationUpdate:DBUpdated] driverId=${userId} locationLat=${latitude} locationLong=${longitude}`);

            const emittedAt = new Date().toISOString();
            const locationPayload = {
                driverId: userId,
                bookingId,
                latitude,
                longitude,
                heading,
                speed,
                emittedAt,
            };

            socket.emit("driver.location.updated", {
                audience: "DRIVER",
                ...locationPayload,
            });
            console.log(`[Socket:Driver:LocationUpdate:EmittedSelf] driver.location.updated ack to driverId=${userId}`);

            if (bookingId) {
                recordTripLocationPing(bookingId, { latitude, longitude }, speed).catch((err) => {
                    console.error("[Socket:Driver:LocationUpdate:TripDistanceError]:", err.message);
                });

                const activeBooking = await prisma.booking.findFirst({
                    where: {
                        bookingId: bookingId,
                        driverId: userId,
                        status: {
                            in: LIVE_TRACKING_BOOKING_STATUSES,
                        },
                    },
                    select: {
                        bookingId: true,
                        passengerId: true,
                        merchantId: true,
                        vehicleCategory: {
                            select: {
                                superType: true,
                            },
                        },
                    },
                });

                if (activeBooking) {
                    const vehicleIcons = await getAdminTrackingVehicleIcons();
                    const superType = activeBooking.vehicleCategory?.superType || null;
                    const trackingIcon = resolveTrackingVehicleIcon(superType, vehicleIcons);
                    const bookingRoom = buildBookingRoom(activeBooking.bookingId, activeBooking.merchantId);

                    io.to(bookingRoom).emit("driver.location.updated", {
                        audience: "BOOKING",
                        ...locationPayload,
                        superType,
                        trackingIcon,
                    });

                    const clientCount = io.sockets.adapter.rooms.get(bookingRoom)?.size || 0;
                    console.log(`[Socket:Driver:LocationUpdate:BroadcastBooking] Broadcasted to room="${bookingRoom}" (activeClients=${clientCount}) superType=${superType}`);
                } else {
                    console.warn(`[Socket:Driver:LocationUpdate:NoActiveBooking] bookingId=${bookingId} not found in live tracking statuses for driverId=${userId}`);
                }
            } else {
                // If driver is available (no booking attached), broadcast movement to subscribed passengers on home screen
                const merchantNearbyRoom = buildNearbyDriversRoom(socket.data.merchantId);
                const nearbyRoomSockets = io.sockets.adapter.rooms.get(merchantNearbyRoom);

                if (nearbyRoomSockets && nearbyRoomSockets.size > 0) {
                    const vehicleIcons = await getAdminTrackingVehicleIcons();

                    const driverVehicleInfo = await prisma.driverProfile.findUnique({
                        where: { driverId: userId },
                        select: {
                            isAvailable: true,
                            isOnline: true,
                            status: true,
                            isBlockedByAdmin: true,
                            vehicle: {
                                select: {
                                    vehicleCategoryId: true,
                                    verified: true,
                                    isActive: true,
                                    vehicleCategory: {
                                        select: {
                                            superType: true,
                                            name: true,
                                        },
                                    },
                                },
                            },
                        },
                    });

                    if (
                        driverVehicleInfo &&
                        driverVehicleInfo.status === "ACTIVE" &&
                        driverVehicleInfo.isOnline &&
                        !driverVehicleInfo.isBlockedByAdmin &&
                        driverVehicleInfo.isAvailable &&
                        driverVehicleInfo.vehicle?.verified &&
                        driverVehicleInfo.vehicle?.isActive
                    ) {
                        const superType = driverVehicleInfo.vehicle?.vehicleCategory?.superType || "CAR";
                        const vehicleCategoryName = driverVehicleInfo.vehicle?.vehicleCategory?.name || "Cab";
                        const vehicleCategoryId = driverVehicleInfo.vehicle?.vehicleCategoryId || null;
                        const trackingIcon = resolveTrackingVehicleIcon(superType, vehicleIcons);
                        const movementStatus = speed > 0.5 ? "MOVING" : "STANDING";

                        for (const socketId of nearbyRoomSockets) {
                            const passengerSocket = io.sockets.sockets.get(socketId);
                            const sub = passengerSocket?.data?.nearbyDriversSubscription;
                            if (!sub) continue;

                            const matchesCategory =
                                !sub.vehicleCategoryId ||
                                (sub.matchingCategoryIds && sub.matchingCategoryIds.includes(vehicleCategoryId)) ||
                                sub.vehicleCategoryId === vehicleCategoryId;

                            if (!matchesCategory) {
                                continue;
                            }

                            const distKm = haversineDistance(
                                { latitude: sub.latitude, longitude: sub.longitude },
                                { latitude, longitude }
                            );

                            passengerSocket.data.visibleDrivers = passengerSocket.data.visibleDrivers || new Set();

                            if (distKm <= sub.searchRadiusKm) {
                                passengerSocket.data.visibleDrivers.add(userId);
                                passengerSocket.emit("nearby.driver:updated", {
                                    audience: "PASSENGER",
                                    driverId: userId,
                                    latitude,
                                    longitude,
                                    heading,
                                    speed,
                                    movementStatus,
                                    vehicleCategoryId: sub.vehicleCategoryId || vehicleCategoryId,
                                    vehicleCategoryType: superType,
                                    vehicleCategoryName,
                                    trackingIcon,
                                    distanceKm: Math.round(distKm * 100) / 100,
                                    emittedAt,
                                });
                            } else if (passengerSocket.data.visibleDrivers.has(userId)) {
                                passengerSocket.data.visibleDrivers.delete(userId);
                                passengerSocket.emit("nearby.driver:removed", {
                                    audience: "PASSENGER",
                                    driverId: userId,
                                    reason: "OUT_OF_RANGE",
                                    emittedAt,
                                });
                            }
                        }
                    }
                }
            }

            callback({
                ok: true,
                ...locationPayload,
            });
        } catch (error) {
            console.error(`[Socket:Driver:LocationUpdate:Error] driverId=${userId} error="${error.message}"`);
            callback({ ok: false, message: error.message || "Failed to update driver location." });
        }
    };

    socket.on("driver:updateLocation", handleDriverUpdateLocation);
    socket.on("driver.location.update", handleDriverUpdateLocation);
    socket.on("driver.updateLocation", handleDriverUpdateLocation);

    socket.on("disconnecting", (reason) => {
        const rooms = Array.from(socket.rooms);
        console.log(`[Socket:Disconnecting] socketId=${socket.id} userId=${userId} role=${userRole} activeRooms=[${rooms.join(", ")}] reason="${reason}"`);
    });

    socket.on("disconnect", (reason) => {
        socket.data.nearbyDriversSubscription = null;
        if (socket.data.visibleDrivers) {
            socket.data.visibleDrivers.clear();
        }
        if (socket.data.typingBookingId) {
            const typingRoom = buildBookingRoom(socket.data.typingBookingId, socket.data.merchantId);
            socket.to(typingRoom).emit("booking.chat:typing", {
                bookingId: socket.data.typingBookingId,
                senderId: userId,
                senderRole: userRole,
                isTyping: false,
            });
            socket.data.typingBookingId = null;
        }

        // Clean up any active WebRTC calls if this participant abruptly disconnected
        handleSocketDisconnect(socket, io);
        console.log(`[Socket:Disconnected] socketId=${socket.id} userId=${userId} role=${userRole} reason="${reason}"`);
    });

    socket.on("error", (error) => {
        console.error(`[Socket:Error] socketId=${socket.id} userId=${userId} role=${userRole} error="${error?.message || error}"`);
    });
};

export const initializeSocketServer = (httpServer) => {
    if (io) return io;

    io = new Server(httpServer, {
        cors: {
            origin: (origin, callback) => {
                if (!origin || origin === "null") return callback(null, true);
                const lowerOrigin = origin.toLowerCase();
                if (
                    lowerOrigin.includes("ngrok") ||
                    lowerOrigin.includes("localhost") ||
                    lowerOrigin.includes("127.0.0.1") ||
                    lowerOrigin.includes("10.0.2.2")
                ) {
                    return callback(null, true);
                }
                return corsOriginValidator(origin, callback);
            },
            credentials: true,
        },
        transports: ["websocket", "polling"],
        allowEIO3: true,
        pingTimeout: 35000,
        pingInterval: 25000,
    });

    io.engine.on("connection_error", (err) => {
        console.warn(`[Socket:Engine:ConnectionError] code=${err.code} message="${err.message}" reqUrl="${err.req?.url}"`);
    });

    io.use(async (socket, next) => {
        const clientIp = socket.handshake?.address || "unknown";
        const transport = socket.conn?.transport?.name || "unknown";
        console.log(`[Socket:Handshake:Incoming] socketId=${socket.id} ip=${clientIp} transport=${transport}`);

        try {
            const token = getTokenFromHandshake(socket);

            if (!token) {
                console.warn(`[Socket:Handshake:Rejected] socketId=${socket.id} ip=${clientIp} reason="Authentication token missing"`);
                return next(new Error("Authentication token missing"));
            }

            const user = await resolveSocketUser(token, socket.id);
            socket.data.userId = user.userId;
            socket.data.userRole = user.userRole;
            socket.data.merchantId = user.merchantId || null;
            socket.data.sessionId = user.sessionId;

            console.log(`[Socket:Handshake:Accepted] socketId=${socket.id} userId=${user.userId} role=${user.userRole}`);
            return next();
        } catch (error) {
            console.error(`[Socket:Handshake:Error] socketId=${socket.id} error="${error.message}"`);
            return next(new Error(error.message || "Socket authentication failed"));
        }
    });

    io.on("connection", (socket) => {
        console.log(`[Socket:Connection:Established] socketId=${socket.id} userId=${socket.data.userId} role=${socket.data.userRole} merchantId=${socket.data.merchantId || "null"}`);
        registerSocketHandlers(socket);

        socket.emit("socket.ready", {
            userId: socket.data.userId,
            userRole: socket.data.userRole,
            merchantId: socket.data.merchantId || null,
            sessionId: socket.data.sessionId,
        });
        console.log(`[Socket:Emit:Self] socketId=${socket.id} event="socket.ready"`);

        emitActiveBookingSnapshot(socket);
    });

    console.log("[Socket] server initialized and listening for connections");
    return io;
};

export const getSocketServer = () => io;

export const notifySessionsReplaced = (sessionIds = []) => {
    if (!io || !sessionIds.length) return;

    for (const sessionId of sessionIds) {
        const room = buildSessionRoom(sessionId);
        const clientCount = io.sockets.adapter.rooms.get(room)?.size || 0;
        console.log(`[Socket:Session:Replaced] Invalidating sessionId=${sessionId} targetRoom="${room}" connectedClients=${clientCount}`);

        io.to(room).emit("auth.session.replaced", {
            message: "Logged out because your account was logged in on another device.",
            emittedAt: new Date().toISOString(),
        });

        io.in(room).disconnectSockets(true);
        console.log(`[Socket:Session:Replaced] Disconnected all sockets in room="${room}"`);
    }
};

export const socketRoomHelpers = {
    buildDriverRoom,
    buildPassengerRoom,
    buildBookingRoom,
    buildSessionRoom,
    buildNearbyDriversRoom,
};

export { terminateActiveCallsForBooking };

export default {
    initializeSocketServer,
    getSocketServer,
    socketRoomHelpers,
    terminateActiveCallsForBooking,
};
