import prisma from '../config/db.js';
import { sendPushNotification } from './pushNotification.service.js';
import {
    formatDuration,
    resolveParticipantDetails,
} from '../helper/common/webrtc/webrtc.helper.js';
import {
    checkWebRtcCallEligibility,
    consumeWebRtcCallMinutes,
} from './tokenTracking.service.js';

/**
 * Valid booking statuses where in-app calling is permitted
 */
export const ELIGIBLE_CALL_BOOKING_STATUSES = [
    'ACCEPTED',
    'SCHEDULED_CONFIRMED',
    'ARRIVED',
    'IN_PROGRESS',
    'RETURN_IN_PROGRESS',
];

/**
 * Ringing timeout duration before call is marked as MISSED (35 seconds)
 */
export const RINGING_TIMEOUT_MS = 35000;

/**
 * In-memory state tracking for active calls
 * activeCallSessions: Map<callSessionId, sessionObject>
 * userActiveCallMap: Map<userId, callSessionId>
 * bookingActiveCallMap: Map<bookingId, Set<callSessionId>>
 */
const activeCallSessions = new Map();
const userActiveCallMap = new Map();
const bookingActiveCallMap = new Map();

const addBookingCall = (bookingId, callSessionId) => {
    if (!bookingActiveCallMap.has(bookingId)) {
        bookingActiveCallMap.set(bookingId, new Set());
    }
    bookingActiveCallMap.get(bookingId).add(callSessionId);
};

const removeBookingCall = (bookingId, callSessionId) => {
    if (bookingActiveCallMap.has(bookingId)) {
        const set = bookingActiveCallMap.get(bookingId);
        set.delete(callSessionId);
        if (set.size === 0) {
            bookingActiveCallMap.delete(bookingId);
        }
    }
};

/**
 * Builds user's socket room based on their role and merchantId
 */
const resolveUserRoom = (userId, userRole, merchantId = null) => {
    const activeMerchant = merchantId || 'default';
    if (userRole === 'DRIVER') {
        return `merchant:${activeMerchant}:driver:${userId}`;
    }
    return `merchant:${activeMerchant}:passenger:${userId}`;
};

/**
 * Emits an event to a user's private room
 */
const emitToUserRoom = (io, userId, userRole, merchantId, eventName, payload) => {
    if (!io) return;
    const room = resolveUserRoom(userId, userRole, merchantId);
    console.log(`[WebRTC:Emit] targetRoom="${room}" event="${eventName}" payloadSessionId="${payload?.callSessionId || ''}"`);
    io.to(room).emit(eventName, payload);
};

/**
 * Handles 35-second ringing timeout
 */
const handleRingingTimeout = async (callSessionId, io) => {
    const session = activeCallSessions.get(callSessionId);
    if (!session || session.status !== 'RINGING') return;

    console.log(`\n📞 [WebRTC:Call:Timeout] ==========================================`);
    console.log(`📞 [WebRTC:Call:Timeout] 35s ringing expired without answer | callSessionId=${callSessionId} | bookingId=${session.bookingId}`);

    // Clean up memory maps
    activeCallSessions.delete(callSessionId);
    userActiveCallMap.delete(session.callerId);
    userActiveCallMap.delete(session.receiverId);
    removeBookingCall(session.bookingId, callSessionId);

    // Update DB record
    try {
        await prisma.callLog.update({
            where: { callSessionId },
            data: {
                status: 'MISSED',
                endReason: 'RINGING_TIMEOUT',
                endedAt: new Date(),
                durationSeconds: 0,
            },
        });
    } catch (err) {
        console.error(`📞 [WebRTC:Call:Timeout:DBError] callSessionId=${callSessionId}:`, err);
    }

    if (io) {
        // Emit timeout to caller
        emitToUserRoom(io, session.callerId, session.callerRole, session.merchantId, 'call:timeout', {
            callSessionId,
            reason: 'NO_ANSWER',
            message: 'The recipient did not answer the call.',
        });

        // Emit timeout to receiver
        emitToUserRoom(io, session.receiverId, session.receiverRole, session.merchantId, 'call:timeout', {
            callSessionId,
            reason: 'MISSED',
            message: 'Missed call.',
        });
    }

    // Send high-priority cancellation push so Notifee cancels ringing on recipient's locked/closed device
    console.log(`📞 [WebRTC:Call:CancelPush:Dispatching] Sending CALL_CANCELLED push to receiverId=${session.receiverId} for timeout`);
    sendPushNotification(
        session.receiverId,
        session.receiverRole,
        'Missed Call',
        'Missed call',
        {
            type: 'CALL_CANCELLED',
            category: 'CALL_CANCELLED',
            callSessionId,
            bookingId: session.bookingId,
            reason: 'RINGING_TIMEOUT',
        }
    ).then((res) => {
            console.log(`📞 [WebRTC:Call:CancelPush:Success] CALL_CANCELLED push dispatched to receiverId=${session.receiverId}:`, JSON.stringify(res));
        }).catch((err) => {
            console.error(`📞 [WebRTC:Call:TimeoutPush:Error] receiverId=${session.receiverId}:`, err.message);
        });
};

/**
 * Automatically terminates any ongoing calls for a booking (e.g. when completed or cancelled)
 */
export const terminateActiveCallsForBooking = async (bookingId, reason = 'RIDE_TERMINATED', io = null) => {
    const sessionIds = bookingActiveCallMap.get(bookingId);
    if (!sessionIds || sessionIds.size === 0) return;

    console.log(`[WebRTC:TerminateBookingCalls] bookingId=${bookingId} reason="${reason}" activeCalls=${sessionIds.size}`);

    for (const callSessionId of Array.from(sessionIds)) {
        const session = activeCallSessions.get(callSessionId);
        if (!session) continue;

        if (session.ringingTimer) {
            clearTimeout(session.ringingTimer);
        }

        const durationSeconds = session.connectedAt
            ? Math.max(0, Math.round((Date.now() - session.connectedAt.getTime()) / 1000))
            : 0;

        activeCallSessions.delete(callSessionId);
        userActiveCallMap.delete(session.callerId);
        userActiveCallMap.delete(session.receiverId);

        try {
            await prisma.callLog.update({
                where: { callSessionId },
                data: {
                    status: session.connectedAt ? 'ENDED' : 'CANCELLED',
                    endedAt: new Date(),
                    durationSeconds,
                    endReason: reason,
                },
            });
        } catch (err) {
            console.error(`[WebRTC:TerminateRideCalls:DBError] callSessionId=${callSessionId}:`, err);
        }

        if (session.connectedAt && durationSeconds > 0 && session.merchantId) {
            consumeWebRtcCallMinutes(session.merchantId, durationSeconds, callSessionId).catch((err) => {
                console.error(`[WebRTC:TerminateRideCalls:BillingError] callSessionId=${callSessionId}:`, err);
            });
        }

        const endPayload = {
            callSessionId,
            durationSeconds,
            formattedDuration: formatDuration(durationSeconds),
            reason,
            message: 'Call terminated because ride has ended or been cancelled.',
        };

        if (io) {
            emitToUserRoom(io, session.callerId, session.callerRole, session.merchantId, 'call:end', endPayload);
            emitToUserRoom(io, session.receiverId, session.receiverRole, session.merchantId, 'call:end', endPayload);
        }
    }

    bookingActiveCallMap.delete(bookingId);
};

/**
 * Handles socket disconnection during an active call
 */
export const handleSocketDisconnect = async (socket, io) => {
    const userId = socket.data?.userId;
    if (!userId) return;

    const callSessionId = userActiveCallMap.get(userId);
    if (!callSessionId) return;

    const session = activeCallSessions.get(callSessionId);
    if (!session) {
        userActiveCallMap.delete(userId);
        return;
    }

    console.log(`\n📞 [WebRTC:Call:Disconnect] ==========================================`);
    console.log(`📞 [WebRTC:Call:Disconnect] userId=${userId} disconnected while in callSessionId=${callSessionId} (status=${session.status})`);

    if (session.ringingTimer) {
        clearTimeout(session.ringingTimer);
    }

    activeCallSessions.delete(callSessionId);
    userActiveCallMap.delete(session.callerId);
    userActiveCallMap.delete(session.receiverId);
    removeBookingCall(session.bookingId, callSessionId);

    const isCaller = session.callerId === userId;
    const peerId = isCaller ? session.receiverId : session.callerId;
    const peerRole = isCaller ? session.receiverRole : session.callerRole;

    const durationSeconds = session.connectedAt
        ? Math.max(0, Math.round((Date.now() - session.connectedAt.getTime()) / 1000))
        : 0;

    const finalStatus = session.connectedAt ? 'ENDED' : (isCaller ? 'CANCELLED' : 'MISSED');
    const endReason = 'NETWORK_DISCONNECT';

    try {
        await prisma.callLog.update({
            where: { callSessionId },
            data: {
                status: finalStatus,
                endedAt: new Date(),
                durationSeconds,
                endReason,
            },
        });
    } catch (err) {
        console.error(`📞 [WebRTC:Call:Disconnect:DBError] callSessionId=${callSessionId}:`, err);
    }

    if (session.connectedAt && durationSeconds > 0 && session.merchantId) {
        consumeWebRtcCallMinutes(session.merchantId, durationSeconds, callSessionId).catch((err) => {
            console.error(`📞 [WebRTC:Call:Disconnect:BillingError] callSessionId=${callSessionId}:`, err);
        });
    }

    if (io) {
        emitToUserRoom(io, peerId, peerRole, session.merchantId, 'call:end', {
            callSessionId,
            durationSeconds,
            formattedDuration: formatDuration(durationSeconds),
            reason: endReason,
            message: 'Call ended due to network disconnection.',
        });
    }

    // If caller dropped connection while ringing, cancel incoming call UI on recipient's locked/closed device
    if (!session.connectedAt && isCaller) {
        console.log(`📞 [WebRTC:Call:DisconnectPush:Dispatching] Sending CALL_CANCELLED push to receiverId=${session.receiverId} because caller disconnected`);
        sendPushNotification(
            session.receiverId,
            session.receiverRole,
            'Call Cancelled',
            'The caller disconnected.',
            {
                type: 'CALL_CANCELLED',
                category: 'CALL_CANCELLED',
                callSessionId,
                bookingId: session.bookingId,
                reason: 'CALLER_DISCONNECTED',
            }
        ).then((res) => {
                console.log(`📞 [WebRTC:Call:DisconnectPush:Success] Dispatched CALL_CANCELLED push:`, JSON.stringify(res));
            }).catch((err) => {
                console.error(`📞 [WebRTC:Call:DisconnectPush:Error] receiverId=${session.receiverId}:`, err.message);
            });
    }
};

/**
 * Registers all WebRTC Realtime Signaling event listeners on an authenticated socket
 */
export const registerWebRTCSocketHandlers = (socket, io) => {
    const userId = socket.data.userId;
    const userRole = socket.data.userRole;

    // -------------------------------------------------------------
    // 1. CALL:INITIATE (Caller requests call)
    // -------------------------------------------------------------
    socket.on('call:initiate', async (payload = {}, callback = () => { }) => {
        const bookingId = payload.bookingId;
        console.log(`\n📞 [WebRTC:Call:Initiate:Attempt] ==========================================`);
        console.log(`📞 [WebRTC:Call:Initiate:Attempt] socketId=${socket.id} | callerId=${userId} (${userRole}) | bookingId=${bookingId}`);
        console.log(`📞 [WebRTC:Call:Initiate:Attempt] Received Payload:`, JSON.stringify(payload, null, 2));

        try {
            if (!bookingId) {
                console.warn(`📞 [WebRTC:Call:Initiate:Rejected] bookingId is required`);
                callback({ ok: false, message: 'bookingId is required.', code: 'INVALID_PAYLOAD' });
                return;
            }

            if (!['PASSENGER', 'DRIVER'].includes(userRole)) {
                console.warn(`📞 [WebRTC:Call:Initiate:Rejected] Unauthorized role: ${userRole}`);
                callback({ ok: false, message: 'Only passengers and drivers can initiate calls.', code: 'UNAUTHORIZED_ROLE' });
                return;
            }

            // 1. Check if caller is already in an active call
            if (userActiveCallMap.has(userId)) {
                const currentSessionId = userActiveCallMap.get(userId);
                const currentSession = activeCallSessions.get(currentSessionId);
                if (currentSession) {
                    console.warn(`📞 [WebRTC:Call:Initiate:Rejected] Caller is already in callSessionId=${currentSessionId}`);
                    callback({
                        ok: false,
                        message: 'You are already in an active call.',
                        code: 'CALLER_BUSY',
                        callSessionId: currentSessionId,
                    });
                    return;
                } else {
                    userActiveCallMap.delete(userId);
                }
            }

            // 2. Fetch booking details
            const booking = await prisma.booking.findUnique({
                where: { bookingId },
                select: {
                    bookingId: true,
                    displayId: true,
                    passengerId: true,
                    driverId: true,
                    merchantId: true,
                    status: true,
                },
            });

            if (!booking) {
                console.warn(`📞 [WebRTC:Call:Initiate:Rejected] Booking not found in database: bookingId=${bookingId}`);
                callback({ ok: false, message: 'Booking not found.', code: 'BOOKING_NOT_FOUND' });
                return;
            }

            // 3. Verify booking status
            if (!ELIGIBLE_CALL_BOOKING_STATUSES.includes(booking.status)) {
                console.warn(`📞 [WebRTC:Call:Initiate:Rejected] Booking is in ${booking.status} status (not eligible for calling)`);
                callback({
                    ok: false,
                    message: `Calls are not allowed while ride is in ${booking.status} status.`,
                    code: 'INVALID_RIDE_STATUS',
                    currentStatus: booking.status,
                });
                return;
            }

            // 4. Verify participant authorization
            const isPassenger = booking.passengerId === userId && userRole === 'PASSENGER';
            const isDriver = booking.driverId === userId && userRole === 'DRIVER';

            if (!isPassenger && !isDriver) {
                console.warn(`📞 [WebRTC:Call:Initiate:Rejected] User ${userId} is neither passenger nor driver for bookingId=${bookingId}`);
                callback({ ok: false, message: 'Unauthorized: You are not an assigned participant in this ride.', code: 'UNAUTHORIZED' });
                return;
            }

            const receiverId = isPassenger ? booking.driverId : booking.passengerId;
            const receiverRole = isPassenger ? 'DRIVER' : 'PASSENGER';

            if (!receiverId) {
                console.warn(`📞 [WebRTC:Call:Initiate:Rejected] No driver has been assigned yet to bookingId=${bookingId}`);
                callback({ ok: false, message: 'No driver has been assigned to this ride yet.', code: 'NO_RECEIVER' });
                return;
            }

            // 5. Verify Merchant WebRTC Call Minutes Quota & Eligibility
            const eligibility = await checkWebRtcCallEligibility(booking.merchantId, 1);
            if (!eligibility.allowed) {
                console.warn(`📞 [WebRTC:Call:Initiate:QuotaExhausted] merchantId=${booking.merchantId} bookingId=${bookingId} - Call rejected due to insufficient minutes`);
                callback({
                    ok: false,
                    code: 'INSUFFICIENT_CALL_MINUTES',
                    message: eligibility.reason || 'Merchant has exhausted voice calling minutes. Please recharge your wallet.',
                });
                return;
            }

            // 6. Check if receiver is busy
            if (userActiveCallMap.has(receiverId)) {
                const busySessionId = userActiveCallMap.get(receiverId);
                if (activeCallSessions.has(busySessionId)) {
                    console.warn(`📞 [WebRTC:Call:Initiate:ReceiverBusy] receiverId=${receiverId} is already in callSessionId=${busySessionId}`);
                    // Log busy attempt in DB
                    const busyCallSessionId = `call_${Date.now()}_busy_${Math.random().toString(36).substring(2, 7)}`;
                    await prisma.callLog.create({
                        data: {
                            callSessionId: busyCallSessionId,
                            bookingId,
                            callerId: userId,
                            callerRole: userRole,
                            receiverId,
                            receiverRole,
                            status: 'BUSY',
                            endReason: 'RECEIVER_BUSY',
                            merchantId: booking.merchantId || null,
                        },
                    }).catch(() => { });

                    callback({
                        ok: false,
                        message: 'The other party is currently on another call.',
                        code: 'BUSY',
                    });
                    return;
                } else {
                    userActiveCallMap.delete(receiverId);
                }
            }

            // 6. Resolve caller profile
            const callerUser = await prisma.user.findUnique({
                where: { uid: userId },
                select: {
                    uid: true,
                    fullName: true,
                    profileImage: true,
                    passengerProfile: { select: { firstName: true, lastName: true, profilePic: true } },
                    driverProfile: { select: { firstName: true, lastName: true, profilePic: true } },
                },
            });
            const callerDetails = resolveParticipantDetails(callerUser, userRole);

            // 7. Generate session ID and create CallLog in DB
            const callSessionId = `call_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
            const callLog = await prisma.callLog.create({
                data: {
                    callSessionId,
                    bookingId,
                    callerId: userId,
                    callerRole: userRole,
                    receiverId,
                    receiverRole,
                    status: 'RINGING',
                    startedAt: new Date(),
                    merchantId: booking.merchantId || null,
                },
            });

            // 8. Start 35s ringing timeout
            const ringingTimer = setTimeout(() => {
                handleRingingTimeout(callSessionId, io);
            }, RINGING_TIMEOUT_MS);

            // 9. Store in active sessions map
            const sessionData = {
                callSessionId,
                bookingId,
                callerId: userId,
                callerRole: userRole,
                receiverId,
                receiverRole,
                merchantId: booking.merchantId || null,
                status: 'RINGING',
                startedAt: callLog.startedAt,
                connectedAt: null,
                ringingTimer,
            };

            activeCallSessions.set(callSessionId, sessionData);
            userActiveCallMap.set(userId, callSessionId);
            userActiveCallMap.set(receiverId, callSessionId);
            addBookingCall(bookingId, callSessionId);

            console.log(`📞 [WebRTC:Call:Initiate:Success] Call session registered: ${callSessionId}`);
            console.log(`📞 [WebRTC:Call:Initiate:Success] Caller: ${userId} (${userRole}, "${callerDetails.name}") -> Receiver: ${receiverId} (${receiverRole})`);

            // 10. Emit call:incoming to receiver socket room
            const incomingPayload = {
                callSessionId,
                bookingId,
                caller: {
                    uid: userId,
                    role: userRole,
                    name: callerDetails.name,
                    profilePic: callerDetails.profilePic,
                },
                startedAt: callLog.startedAt.toISOString(),
            };

            console.log(`📞 [WebRTC:Call:IncomingSocket] Emitting call:incoming to room of ${receiverId}:`, JSON.stringify(incomingPayload, null, 2));
            emitToUserRoom(io, receiverId, receiverRole, booking.merchantId, 'call:incoming', incomingPayload);

            // 11. Send high-priority data-only VoIP push notification (wakes up Notifee on locked/closed screen)
            const pushDataPayload = {
                type: 'INCOMING_CALL',
                category: 'INCOMING_CALL',
                callSessionId,
                bookingId,
                bookingDisplayId: booking.displayId || bookingId,
                callerId: userId,
                callerRole: userRole,
                callerName: callerDetails.name,
                callerAvatar: callerDetails.profilePic || '',
                callerProfilePic: callerDetails.profilePic || '',
                hasVideo: 'false',
            };

            console.log(`📞 [WebRTC:Call:Push:Dispatching] Dispatching INCOMING_CALL push to receiverId=${receiverId}:`, JSON.stringify(pushDataPayload, null, 2));

            sendPushNotification(
                receiverId,
                receiverRole,
                `Incoming Call from ${callerDetails.name}`,
                `Tap to answer call for ride ${booking.displayId || bookingId}`,
                pushDataPayload
            ).then((res) => {
                    console.log(`📞 [WebRTC:Call:Push:Dispatched] Push result for receiverId=${receiverId}:`, JSON.stringify(res));
                }).catch((err) => {
                    console.error(`📞 [WebRTC:Call:Push:Error] Failed to send push to receiverId=${receiverId}:`, err.message);
                });

            // 12. Acknowledge caller
            callback({
                ok: true,
                callSessionId,
                status: 'RINGING',
                message: 'Call initiated. Ringing recipient...',
            });
            console.log(`📞 [WebRTC:Call:Initiate:End] ==========================================\n`);
        } catch (error) {
            console.error(`📞 [WebRTC:Call:Initiate:Error] socketId=${socket.id} error:`, error);
            callback({ ok: false, message: 'Failed to initiate call.', error: error.message });
        }
    });

    // -------------------------------------------------------------
    // 2. CALL:RINGING (Receiver confirms device ringtone is playing)
    // -------------------------------------------------------------
    socket.on('call:ringing', async ({ callSessionId } = {}, callback = () => { }) => {
        const session = activeCallSessions.get(callSessionId);
        if (!session) {
            console.warn(`📞 [WebRTC:Call:Ringing:Failed] Call session not found or expired: callSessionId=${callSessionId}`);
            callback({ ok: false, message: 'Call session not found or expired.' });
            return;
        }

        if (session.receiverId !== userId) {
            console.warn(`📞 [WebRTC:Call:Ringing:Unauthorized] userId=${userId} is not receiver=${session.receiverId}`);
            callback({ ok: false, message: 'Unauthorized: Only the recipient can send ringing confirmation.' });
            return;
        }

        console.log(`📞 [WebRTC:Call:Ringing] ✅ Recipient device confirmed ringing: callSessionId=${callSessionId} | receiverId=${userId}`);

        // Forward to caller so they hear outgoing ringback tone
        emitToUserRoom(io, session.callerId, session.callerRole, session.merchantId, 'call:ringing', {
            callSessionId,
        });

        callback({ ok: true });
    });

    // -------------------------------------------------------------
    // 3. CALL:ACCEPT (Receiver answers incoming call)
    // -------------------------------------------------------------
    socket.on('call:accept', async ({ callSessionId } = {}, callback = () => { }) => {
        const session = activeCallSessions.get(callSessionId);
        if (!session) {
            console.warn(`📞 [WebRTC:Call:Accept:Failed] Call session not found or expired: callSessionId=${callSessionId}`);
            callback({ ok: false, message: 'Call session not found or expired.' });
            return;
        }

        if (session.receiverId !== userId) {
            console.warn(`📞 [WebRTC:Call:Accept:Unauthorized] userId=${userId} is not receiver=${session.receiverId}`);
            callback({ ok: false, message: 'Unauthorized: Only the recipient can accept this call.' });
            return;
        }

        // Clear 35s ringing timer
        if (session.ringingTimer) {
            clearTimeout(session.ringingTimer);
            session.ringingTimer = null;
        }

        const connectedAt = new Date();
        session.status = 'CONNECTED';
        session.connectedAt = connectedAt;

        console.log(`\n📞 [WebRTC:Call:Accept] ==========================================`);
        console.log(`📞 [WebRTC:Call:Accept] ✅ Recipient answered call: callSessionId=${callSessionId} | receiverId=${userId} | connectedAt=${connectedAt.toISOString()}`);

        // Update DB CallLog
        try {
            await prisma.callLog.update({
                where: { callSessionId },
                data: {
                    status: 'CONNECTED',
                    connectedAt,
                },
            });
        } catch (err) {
            console.error(`📞 [WebRTC:Call:Accept:DBError] callSessionId=${callSessionId}:`, err);
        }

        const acceptPayload = {
            callSessionId,
            connectedAt: connectedAt.toISOString(),
            status: 'CONNECTED',
        };

        // Notify caller
        console.log(`📞 [WebRTC:Call:Accept:Emitting] Emitting call:accept to callerId=${session.callerId}:`, JSON.stringify(acceptPayload));
        emitToUserRoom(io, session.callerId, session.callerRole, session.merchantId, 'call:accept', acceptPayload);

        // Acknowledge receiver
        callback({
            ok: true,
            callSessionId,
            status: 'CONNECTED',
            connectedAt: connectedAt.toISOString(),
        });
        console.log(`📞 [WebRTC:Call:Accept:End] ==========================================\n`);
    });

    // -------------------------------------------------------------
    // 4. CALL:REJECT (Receiver declines or rejects call)
    // -------------------------------------------------------------
    socket.on('call:reject', async ({ callSessionId, reason = 'DECLINED' } = {}, callback = () => { }) => {
        const session = activeCallSessions.get(callSessionId);
        if (!session) {
            console.warn(`📞 [WebRTC:Call:Reject:Failed] Call session not found: callSessionId=${callSessionId}`);
            callback({ ok: false, message: 'Call session not found.' });
            return;
        }

        if (session.receiverId !== userId) {
            console.warn(`📞 [WebRTC:Call:Reject:Unauthorized] userId=${userId} is not receiver=${session.receiverId}`);
            callback({ ok: false, message: 'Unauthorized: Only recipient can reject this call.' });
            return;
        }

        if (session.ringingTimer) {
            clearTimeout(session.ringingTimer);
        }

        activeCallSessions.delete(callSessionId);
        userActiveCallMap.delete(session.callerId);
        userActiveCallMap.delete(session.receiverId);
        removeBookingCall(session.bookingId, callSessionId);

        console.log(`\n📞 [WebRTC:Call:Reject] ==========================================`);
        console.log(`📞 [WebRTC:Call:Reject] ❌ Recipient rejected call: callSessionId=${callSessionId} | receiverId=${userId} | reason="${reason}"`);

        // Update DB CallLog
        try {
            await prisma.callLog.update({
                where: { callSessionId },
                data: {
                    status: 'REJECTED',
                    endReason: reason,
                    endedAt: new Date(),
                },
            });
        } catch (err) {
            console.error(`📞 [WebRTC:Call:Reject:DBError] callSessionId=${callSessionId}:`, err);
        }

        // Notify caller
            const rejectPayload = {
                callSessionId,
                reason,
                message: reason === 'BUSY' ? 'The user is busy on another call.' : 'The call was declined.',
    };
    console.log(`📞 [WebRTC:Call:Reject:Emitting] Emitting call:reject to callerId=${session.callerId}:`, JSON.stringify(rejectPayload));
    emitToUserRoom(io, session.callerId, session.callerRole, session.merchantId, 'call:reject', rejectPayload);

    callback({ ok: true });
    console.log(`📞 [WebRTC:Call:Reject:End] ==========================================\n`);
});

// -------------------------------------------------------------
// 5. CALL:END (Either caller or receiver hangs up)
// -------------------------------------------------------------
socket.on('call:end', async ({ callSessionId, reason = 'USER_HANGUP' } = {}, callback = () => { }) => {
    const session = activeCallSessions.get(callSessionId);
    if (!session) {
        console.warn(`📞 [WebRTC:Call:End:Failed] Call session not found or already ended: callSessionId=${callSessionId}`);
        callback({ ok: false, message: 'Call session not found or already ended.' });
        return;
    }

    const isCaller = session.callerId === userId;
    const isReceiver = session.receiverId === userId;

    if (!isCaller && !isReceiver) {
        console.warn(`📞 [WebRTC:Call:End:Unauthorized] userId=${userId} is not a participant in callSessionId=${callSessionId}`);
        callback({ ok: false, message: 'Unauthorized: You are not a participant in this call.' });
        return;
    }

    if (session.ringingTimer) {
        clearTimeout(session.ringingTimer);
    }

    const endedAt = new Date();
    const durationSeconds = session.connectedAt
        ? Math.max(0, Math.round((endedAt.getTime() - session.connectedAt.getTime()) / 1000))
        : 0;

    activeCallSessions.delete(callSessionId);
    userActiveCallMap.delete(session.callerId);
    userActiveCallMap.delete(session.receiverId);
    removeBookingCall(session.bookingId, callSessionId);

    const finalStatus = session.connectedAt ? 'ENDED' : 'CANCELLED';

    console.log(`\n📞 [WebRTC:Call:End] ==========================================`);
    console.log(`📞 [WebRTC:Call:End] Call ended by userId=${userId} (${isCaller ? 'CALLER' : 'RECEIVER'}) | callSessionId=${callSessionId} | duration=${durationSeconds}s | reason="${reason}" | finalStatus=${finalStatus}`);

    // Update DB CallLog
    try {
        await prisma.callLog.update({
            where: { callSessionId },
            data: {
                status: finalStatus,
                endedAt,
                durationSeconds,
                endReason: reason,
            },
        });
    } catch (err) {
        console.error(`📞 [WebRTC:Call:End:DBError] callSessionId=${callSessionId}:`, err);
    }

    if (session.connectedAt && durationSeconds > 0 && session.merchantId) {
        consumeWebRtcCallMinutes(session.merchantId, durationSeconds, callSessionId).catch((err) => {
            console.error(`📞 [WebRTC:Call:End:BillingError] callSessionId=${callSessionId}:`, err);
        });
    }

    const peerId = isCaller ? session.receiverId : session.callerId;
    const peerRole = isCaller ? session.receiverRole : session.callerRole;

    const endPayload = {
        callSessionId,
        durationSeconds,
        formattedDuration: formatDuration(durationSeconds),
        reason,
    };

    // Notify peer via socket
    console.log(`📞 [WebRTC:Call:End:Emitting] Emitting call:end to peerId=${peerId} (${peerRole}):`, JSON.stringify(endPayload));
    emitToUserRoom(io, peerId, peerRole, session.merchantId, 'call:end', endPayload);

    // If caller cancelled before answer, send high-priority push so Notifee cancels ringing on recipient's device
    if (!session.connectedAt && isCaller) {
        const cancelPushPayload = {
            type: 'CALL_CANCELLED',
            category: 'CALL_CANCELLED',
            callSessionId,
            bookingId: session.bookingId,
            reason: reason || 'CALLER_HUNG_UP',
        };
        console.log(`📞 [WebRTC:Call:CancelPush:Dispatching] Sending CALL_CANCELLED push to receiverId=${session.receiverId}:`, JSON.stringify(cancelPushPayload));
        sendPushNotification(
            session.receiverId,
            session.receiverRole,
            'Call Cancelled',
            'The caller hung up.',
            cancelPushPayload
            ).then((res) => {
                console.log(`📞 [WebRTC:Call:CancelPush:Dispatched] Push result for receiverId=${session.receiverId}:`, JSON.stringify(res));
            }).catch((err) => {
                console.error(`📞 [WebRTC:Call:CancelPush:Error] receiverId=${session.receiverId}:`, err.message);
            });
    }

    // Acknowledge caller
    callback({
        ok: true,
        callSessionId,
        durationSeconds,
        formattedDuration: formatDuration(durationSeconds),
    });
    console.log(`📞 [WebRTC:Call:End:Finished] ==========================================\n`);
});

// -------------------------------------------------------------
// 6. WEBRTC P2P SIGNALING: OFFER (Caller -> Receiver)
// -------------------------------------------------------------
socket.on('call:webrtc:offer', async ({ callSessionId, sdp } = {}, callback = () => { }) => {
    const session = activeCallSessions.get(callSessionId);
    if (!session) {
        console.warn(`📞 [WebRTC:Call:Offer:Failed] Call session not found: callSessionId=${callSessionId}`);
        callback({ ok: false, message: 'Call session not found.' });
        return;
    }

    if (session.callerId !== userId) {
        console.warn(`📞 [WebRTC:Call:Offer:Unauthorized] Only caller ${session.callerId} can send offer, got ${userId}`);
        callback({ ok: false, message: 'Unauthorized: Only caller can send WebRTC offer.' });
        return;
    }

    console.log(`📞 [WebRTC:Call:SDP:Offer] Forwarding offer for callSessionId=${callSessionId} from caller=${userId} to receiver=${session.receiverId}`);

    emitToUserRoom(io, session.receiverId, session.receiverRole, session.merchantId, 'call:webrtc:offer', {
        callSessionId,
        sdp,
    });

    callback({ ok: true });
});

// -------------------------------------------------------------
// 7. WEBRTC P2P SIGNALING: ANSWER (Receiver -> Caller)
// -------------------------------------------------------------
socket.on('call:webrtc:answer', async ({ callSessionId, sdp } = {}, callback = () => { }) => {
    const session = activeCallSessions.get(callSessionId);
    if (!session) {
        console.warn(`📞 [WebRTC:Call:Answer:Failed] Call session not found: callSessionId=${callSessionId}`);
        callback({ ok: false, message: 'Call session not found.' });
        return;
    }

    if (session.receiverId !== userId) {
        console.warn(`📞 [WebRTC:Call:Answer:Unauthorized] Only receiver ${session.receiverId} can send answer, got ${userId}`);
        callback({ ok: false, message: 'Unauthorized: Only receiver can send WebRTC answer.' });
        return;
    }

    console.log(`📞 [WebRTC:Call:SDP:Answer] Forwarding answer for callSessionId=${callSessionId} from receiver=${userId} to caller=${session.callerId}`);

    emitToUserRoom(io, session.callerId, session.callerRole, session.merchantId, 'call:webrtc:answer', {
        callSessionId,
        sdp,
    });

    callback({ ok: true });
});

// -------------------------------------------------------------
// 8. WEBRTC P2P SIGNALING: ICE CANDIDATE (Either -> Peer)
// -------------------------------------------------------------
socket.on('call:webrtc:ice-candidate', async ({ callSessionId, candidate } = {}, callback = () => { }) => {
    const session = activeCallSessions.get(callSessionId);
    if (!session) {
        callback({ ok: false, message: 'Call session not found.' });
        return;
    }

    const isCaller = session.callerId === userId;
    const isReceiver = session.receiverId === userId;

    if (!isCaller && !isReceiver) {
        callback({ ok: false, message: 'Unauthorized: Not a participant in this call.' });
        return;
    }

    const peerId = isCaller ? session.receiverId : session.callerId;
    const peerRole = isCaller ? session.receiverRole : session.callerRole;

    console.log(`📞 [WebRTC:Call:ICE] Forwarding ICE candidate for callSessionId=${callSessionId} from ${userId} (${isCaller ? 'CALLER' : 'RECEIVER'}) to peer=${peerId}`);

    emitToUserRoom(io, peerId, peerRole, session.merchantId, 'call:webrtc:ice-candidate', {
        callSessionId,
        candidate,
    });

    callback({ ok: true });
});
};

export default {
    registerWebRTCSocketHandlers,
    terminateActiveCallsForBooking,
    handleSocketDisconnect,
    ELIGIBLE_CALL_BOOKING_STATUSES,
};

