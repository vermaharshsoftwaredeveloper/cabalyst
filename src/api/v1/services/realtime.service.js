import { EventEmitter } from "events";
import { getSocketServer, socketRoomHelpers } from "../socket/socket.server.js";
import prisma from "../config/db.js";

const realtimeEmitter = new EventEmitter();

const emit = (eventName, payload) => {
    realtimeEmitter.emit(eventName, payload);
    const keys = payload && typeof payload === "object" ? Object.keys(payload).join(", ") : typeof payload;
    console.log(`[Realtime:InProcess] event="${eventName}" payloadKeys=[${keys}]`);
};

const emitSocketEvent = (room, eventName, payload) => {
    const io = getSocketServer();
    if (!io) {
        console.warn(`[Realtime:Socket:Warning] Cannot emit event="${eventName}" to room="${room}" - Socket server not initialized yet.`);
        return;
    }

    const clientCount = io.sockets.adapter.rooms.get(room)?.size || 0;
    console.log(`[Realtime:Socket:Emit] targetRoom="${room}" event="${eventName}" recipientsCount=${clientCount}`);
    io.to(room).emit(eventName, payload);
};

export const emitToDriver = (driverId, eventName, payload = {}) => {
    const keys = payload && typeof payload === "object" ? Object.keys(payload).join(", ") : "";
    console.log(`[Realtime:Trigger:Driver] driverId=${driverId} event="${eventName}" payloadKeys=[${keys}]`);

    const finalPayload = {
        audience: "DRIVER",
        driverId,
        eventName,
        ...payload,
    };

    emit(`driver:${driverId}:${eventName}`, finalPayload);

    const resolveAndEmit = async () => {
        try {
            let merchantId = payload.merchantId || payload.booking?.merchantId;
            if (!merchantId) {
                const user = await prisma.user.findUnique({
                    where: { uid: driverId },
                    select: { merchantId: true }
                });
                merchantId = user?.merchantId;
            }
            const room = socketRoomHelpers.buildDriverRoom(driverId, merchantId);
            emitSocketEvent(room, eventName, finalPayload);
        } catch (error) {
            console.error(`[Realtime:Error:Driver] Failed to emit to driverId=${driverId}:`, error);
            // fallback to unscoped room to prevent breaking changes if lookup fails
            const fallbackRoom = socketRoomHelpers.buildDriverRoom(driverId);
            emitSocketEvent(fallbackRoom, eventName, finalPayload);
        }
    };
    resolveAndEmit();
};

export const emitToPassenger = (passengerId, eventName, payload = {}) => {
    const keys = payload && typeof payload === "object" ? Object.keys(payload).join(", ") : "";
    console.log(`[Realtime:Trigger:Passenger] passengerId=${passengerId} event="${eventName}" payloadKeys=[${keys}]`);

    const finalPayload = {
        audience: "PASSENGER",
        passengerId,
        eventName,
        ...payload,
    };

    emit(`passenger:${passengerId}:${eventName}`, finalPayload);

    const resolveAndEmit = async () => {
        try {
            let merchantId = payload.merchantId || payload.booking?.merchantId;
            if (!merchantId) {
                const user = await prisma.user.findUnique({
                    where: { uid: passengerId },
                    select: { merchantId: true }
                });
                merchantId = user?.merchantId;
            }
            const room = socketRoomHelpers.buildPassengerRoom(passengerId, merchantId);
            emitSocketEvent(room, eventName, finalPayload);
        } catch (error) {
            console.error(`[Realtime:Error:Passenger] Failed to emit to passengerId=${passengerId}:`, error);
            const fallbackRoom = socketRoomHelpers.buildPassengerRoom(passengerId);
            emitSocketEvent(fallbackRoom, eventName, finalPayload);
        }
    };
    resolveAndEmit();
};

export const emitToBooking = (bookingId, eventName, payload = {}) => {
    const keys = payload && typeof payload === "object" ? Object.keys(payload).join(", ") : "";
    console.log(`[Realtime:Trigger:Booking] bookingId=${bookingId} event="${eventName}" payloadKeys=[${keys}]`);

    const finalPayload = {
        audience: "BOOKING",
        bookingId,
        eventName,
        ...payload,
    };

    emit(`booking:${bookingId}:${eventName}`, finalPayload);

    // Auto-hangup active WebRTC calls if ride is completed or cancelled
    if (
        payload?.status === 'COMPLETED' ||
        payload?.status === 'CANCELLED' ||
        String(eventName).toLowerCase().includes('completed') ||
        String(eventName).toLowerCase().includes('cancel')
    ) {
        import('./webrtcSignaling.service.js')
            .then(({ terminateActiveCallsForBooking }) => {
                const io = getSocketServer();
                terminateActiveCallsForBooking(bookingId, 'RIDE_TERMINATED', io).catch(() => {});
            })
            .catch(() => {});
    }

    const resolveAndEmit = async () => {
        try {
            let merchantId = payload.merchantId || payload.booking?.merchantId;
            if (!merchantId) {
                const booking = await prisma.booking.findUnique({
                    where: { bookingId },
                    select: { merchantId: true }
                });
                merchantId = booking?.merchantId;
            }
            const room = socketRoomHelpers.buildBookingRoom(bookingId, merchantId);
            emitSocketEvent(room, eventName, finalPayload);
        } catch (error) {
            console.error(`[Realtime:Error:Booking] Failed to emit to bookingId=${bookingId}:`, error);
            const fallbackRoom = socketRoomHelpers.buildBookingRoom(bookingId);
            emitSocketEvent(fallbackRoom, eventName, finalPayload);
        }
    };
    resolveAndEmit();
};

export const onRealtimeEvent = (eventName, listener) => {
    realtimeEmitter.on(eventName, listener);
    return () => realtimeEmitter.off(eventName, listener);
};

export default {
    emitToDriver,
    emitToPassenger,
    emitToBooking,
    onRealtimeEvent,
};
