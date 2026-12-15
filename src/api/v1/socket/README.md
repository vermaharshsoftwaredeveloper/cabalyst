# Socket Realtime README

This file explains the Socket.IO based realtime layer added for RideSwift booking dispatch and booking lifecycle updates.

## Purpose

Socket.IO is now the primary realtime transport for:

- driver incoming ride requests
- request accepted or removed events
- active booking snapshot on connect
- driver live location updates for active trips
- passenger booking searching updates
- passenger driver assigned updates
- no driver found updates
- booking scoped events for subscribed clients

Business event emission is handled through the shared realtime service and delivered through Socket.IO rooms.

## Main Files

- `src/api/v1/socket/socket.server.js`
- `src/api/v1/services/realtime.service.js`
- `src/api/v1/helper/common/dispatch/bookingDispatch.helper.js`
- `src/api/v1/services/bookingRequestWorker.service.js`

## Server Bootstrap

Socket.IO is initialized from `index.js` using the existing HTTP server instance:

- `initializeSocketServer(server)`

This keeps Express REST APIs and socket transport on the same backend port.

## Authentication

Socket auth uses the same app JWT token already used by REST APIs.

Client must connect with:

```js
const socket = io("http://localhost:8000", {
  auth: {
    token: "<APP_JWT_TOKEN>",
  },
});
```

Handshake flow:

1. token is read from `socket.handshake.auth.token`
2. token is verified using `verifyAppToken`
3. backend loads the user from DB
4. socket stores:
   - `socket.data.userId`
   - `socket.data.userRole`

If token is invalid, socket connection is rejected.

## Default Rooms

On successful connection the socket automatically joins:

- driver room: `driver:<uid>` for driver users
- passenger room: `passenger:<uid>` for passenger users

These rooms are used by the shared realtime service for private event delivery.

## Booking Room Subscription

Clients can subscribe to a booking room after connection:

```js
socket.emit("booking.subscribe", { bookingId }, (response) => {
  console.log(response);
});
```

Booking room name:

- `booking:<bookingId>`

Authorization rule:

- passenger can subscribe only if they own the booking
- driver can subscribe only if they are the assigned driver

Unsubscribe:

```js
socket.emit("booking.unsubscribe", { bookingId }, (response) => {
  console.log(response);
});
```

## Core Socket Events

### Driver events

- `driver.active.snapshot`
- `driver.request.new`
- `driver.request.updated`
- `driver.request.removed`
- `driver.booking.updated`
- `driver.location.updated`

### Passenger events

- `booking.active.snapshot`
- `booking.searching`
- `booking.driver_assigned`
- `booking.driver_arrived`
- `booking.trip_started`
- `booking.trip_completed`
- `booking.driver_cancelled`
- `booking.driver_no_show`
- `booking.no_driver_found`
- `booking.cancelled`
- `nearby.drivers`
- `nearby.driver:updated`
- `nearby.driver:removed`

### Common ready event

- `socket.ready`
- `socket.snapshot_error`

## Snapshot Events

On successful connection the backend now sends one active snapshot event based on role.

For passenger users:

- event: `booking.active.snapshot`

Payload:

```js
{
  audience: "PASSENGER",
  hasActiveBooking: true,
  booking: {
    bookingId: "BK123",
    status: "ACCEPTED",
    bookingType: "NORMAL",
    driver: {},
    vehicleCategory: {}
  },
  emittedAt: "2026-04-09T00:00:00.000Z"
}
```

For driver users:

- event: `driver.active.snapshot`

Payload:

```js
{
  audience: "DRIVER",
  hasActiveBooking: true,
  booking: {
    bookingId: "BK123",
    status: "ARRIVED",
    allowedActions: ["VERIFY_OTP", "CANCEL", "NO_SHOW"]
  },
  emittedAt: "2026-04-09T00:00:00.000Z"
}
```

If snapshot loading fails:

```js
{
  message: "Failed to load active booking snapshot.",
  emittedAt: "2026-04-09T00:00:00.000Z"
}
```

Frontend recommendation:

- use snapshot event to restore the current booking screen after reconnect
- continue using normal booking events for live state transitions after that

## Driver Live Location

Driver app can push active trip location over socket:

```js
socket.emit(
  "driver:updateLocation",
  {
    bookingId: "BK123",
    lat: 28.6139,
    lng: 77.2090,
    heading: 180,
  },
  (response) => {
    console.log(response);
  },
);
```

Accepted input aliases:

- `lat` or `latitude`
- `lng`, `longitude`, or `long`
- optional `heading`
- optional `bookingId`

Ack success payload:

```js
{
  ok: true,
  driverId: "DRV123",
  bookingId: "BK123",
  latitude: 28.6139,
  longitude: 77.2090,
  heading: 180,
  emittedAt: "2026-04-09T00:00:00.000Z"
}
```

Passenger tracking event in subscribed booking room:

- `driver.location.updated`

Booking room payload:

```js
{
  audience: "BOOKING",
  driverId: "DRV123",
  bookingId: "BK123",
  latitude: 28.6139,
  longitude: 77.2090,
  heading: 180,
  emittedAt: "2026-04-09T00:00:00.000Z"
}
```

Driver self-confirmation event:

- `driver.location.updated`

Driver room payload:

```js
{
  audience: "DRIVER",
  driverId: "DRV123",
  bookingId: "BK123",
  latitude: 28.6139,
  longitude: 77.2090,
  heading: 180,
  emittedAt: "2026-04-09T00:00:00.000Z"
}
```

Location events are forwarded to booking rooms only when:

- `bookingId` is present
- booking belongs to the same driver
- booking status is one of:
  - `ACCEPTED`
  - `SCHEDULED_CONFIRMED`
  - `ARRIVED`
  - `IN_PROGRESS`

## Nearby Drivers Realtime Layer (Home Screen)

Passengers can stream moving and standing drivers in real time on their home screen map:

### 1. Subscribe to Nearby Drivers
Client Emit Event: `nearby.drivers:subscribe` (alias `nearby:drivers:subscribe`)
```js
socket.emit("nearby.drivers:subscribe", {
  latitude: 28.6139,
  longitude: 77.2090,
  searchRadiusKm: 2.0,
  vehicleCategoryId: "optional-uuid"
}, (response) => {
  console.log("Subscribed:", response);
});
```

### 2. Initial Snapshot Event
Server Emits: `nearby.drivers`
```json
{
  "audience": "PASSENGER",
  "latitude": 28.6139,
  "longitude": 77.2090,
  "searchRadiusKm": 2.0,
  "driversCount": 2,
  "drivers": [
    {
      "driverId": "DRV123",
      "latitude": 28.6145,
      "longitude": 77.2095,
      "heading": 180,
      "speed": 0,
      "movementStatus": "STANDING",
      "vehicleCategoryType": "CAR",
      "vehicleCategoryName": "Sedan Prime",
      "trackingIcon": "https://cdn-icons-png.flaticon.com/512/3202/3202926.png",
      "distanceKm": 0.08,
      "updatedAt": "2026-10-23T05:00:00.000Z"
    }
  ],
  "emittedAt": "2026-10-23T05:00:01.000Z"
}
```

### 3. Real-Time Movement Stream
Server Emits: `nearby.driver:updated`
Triggered whenever an available, active driver emits `driver:updateLocation` within the passenger's search radius:
```json
{
  "audience": "PASSENGER",
  "driverId": "DRV123",
  "latitude": 28.6150,
  "longitude": 77.2100,
  "heading": 120,
  "speed": 22.5,
  "movementStatus": "MOVING",
  "vehicleCategoryType": "CAR",
  "vehicleCategoryName": "Sedan Prime",
  "trackingIcon": "https://cdn-icons-png.flaticon.com/512/3202/3202926.png",
  "distanceKm": 0.15,
  "emittedAt": "2026-10-23T05:00:05.000Z"
}
```

### 4. Driver Out of Range or Offline
Server Emits: `nearby.driver:removed`
```json
{
  "audience": "PASSENGER",
  "driverId": "DRV123",
  "reason": "OUT_OF_RANGE",
  "emittedAt": "2026-10-23T05:00:10.000Z"
}
```

### 5. Unsubscribe (Leaving Home Screen)
Client Emit Event: `nearby.drivers:unsubscribe` (alias `nearby:drivers:unsubscribe`)
```js
socket.emit("nearby.drivers:unsubscribe", {}, (response) => {
  console.log("Unsubscribed:", response);
});
```

## How Events Are Emitted

Business logic does not directly call Socket.IO in helpers.

Instead it calls the shared realtime service:

- `emitToDriver(driverId, eventName, payload)`
- `emitToPassenger(passengerId, eventName, payload)`
- `emitToBooking(bookingId, eventName, payload)`

This service:

1. emits local in-process events
2. emits the same payload into Socket.IO rooms

This keeps dispatch logic transport-agnostic and easier to test.

## Dispatch Flow

1. booking is created
2. `dispatchBookingToDrivers(bookingId)` runs
3. eligible drivers are selected
4. booking requests are created
5. `driver.request.new` is emitted to each driver room
6. push notification is also sent

If no drivers are found:

- passenger gets `booking.no_driver_found`

Payload note:

- `terminal: false` means dispatch attempt me abhi koi eligible driver nahi mila, but booking abhi live hai
- `terminal: true` means booking worker ne final `NO_DRIVER_FOUND` state close kar diya

## Accept Flow

When driver accepts:

1. booking request becomes `ACCEPTED`
2. booking is assigned to the driver
3. other pending requests become `MISSED`
4. accepting driver gets `driver.request.updated`
5. other drivers get `driver.request.removed`
6. passenger gets `booking.driver_assigned`

## Expiry And Redispatch

Worker file:

- `src/api/v1/services/bookingRequestWorker.service.js`

Worker responsibilities:

- expire stale `SENT` or `PENDING` booking requests
- emit `driver.request.removed` with reason `EXPIRED` or `SCHEDULED_EXPIRED`
- redispatch to new eligible drivers
- dispatch scheduled rides when they enter the configured lead window

## Scheduled Ride Dispatch

Configured by:

- `SCHEDULED_DISPATCH_LEAD_MINUTES`
- `SCHEDULED_REQUEST_EXPIRY_BUFFER_MINUTES`

Default:

- `30`

Meaning:

- scheduled rides are not immediately pushed to drivers
- they are dispatched when trip time is within the configured lead window
- scheduled requests stay visible in the scheduled offers list until accepted, rejected, cancelled, or the expiry buffer before trip start is reached

## Driver Request API Modes

Driver request inbox uses the same API family for both request types:

- `GET /api/v1/bookingRequest?mode=instant`
- `GET /api/v1/bookingRequest?mode=scheduled`
- `GET /api/v1/bookingRequest/:id`
- `POST /api/v1/bookingRequest/:id/accept`
- `POST /api/v1/bookingRequest/:id/reject`

Mode behavior:

- `mode=instant` returns only immediate requests and keeps the short request TTL behavior
- `mode=scheduled` returns only scheduled ride offers and does not apply the same short TTL rule

Scheduled request cards now include compact list fields:

- `scheduledDisplay`
- `serviceBadge`
- `routeText`
- `fareText`
- `shortServiceMeta`
- `timingType`
- `isScheduled`

## Driver Booking Lifecycle APIs

Driver lifecycle now uses the existing driver booking routes:

- `GET /api/v1/driverBooking/active`
- `GET /api/v1/driverBooking/:bookingId`
- `GET /api/v1/driverBooking/cancellation-reasons`
- `POST /api/v1/driverBooking/:bookingId/arrived`
- `POST /api/v1/driverBooking/:bookingId/verify-otp`
- `POST /api/v1/driverBooking/:bookingId/start`
- `POST /api/v1/driverBooking/:bookingId/no-show`
- `POST /api/v1/driverBooking/:bookingId/complete`
- `POST /api/v1/driverBooking/:bookingId/cancel`

Lifecycle behavior:

- `ACCEPTED` and `SCHEDULED_CONFIRMED` allow `ARRIVED` and `CANCEL`
- scheduled rides can mark `ARRIVED` only after the configured driver action window starts
- `ARRIVED` allows `VERIFY_OTP`, `CANCEL`, and `NO_SHOW`
- `VERIFY_OTP` uses request body field `rideOtp`
- `POST /start` is kept as a backward-compatible alias of `POST /verify-otp`
- `IN_PROGRESS` allows `COMPLETE`
- pre-start driver cancel requires a reason and re-dispatches the booking

## Recommended Frontend Usage

### Driver app

Listen:

- `driver.active.snapshot`
- `driver.request.new`
- `driver.request.updated`
- `driver.request.removed`
- `driver.booking.updated`
- `driver.location.updated`

Action:

- use `driver.active.snapshot` immediately after socket connect to restore current trip UI
- if `timingType` is `NOW`, show the incoming request bottom sheet
- if `timingType` is `SCHEDULED`, add or update the scheduled requests list card
- remove request cards when `driver.request.removed` arrives

### Passenger app

Listen:

- `booking.active.snapshot`
- `booking.searching`
- `booking.driver_assigned`
- `booking.driver_arrived`
- `booking.trip_started`
- `booking.trip_completed`
- `booking.driver_cancelled`
- `booking.driver_no_show`
- `booking.no_driver_found`
- `booking.cancelled`
- `driver.location.updated`

Action:

- use `booking.active.snapshot` to restore booking UI after reconnect
- update booking state banner or screen in real time
- if tracking is enabled and booking room is subscribed, update driver marker from `driver.location.updated`

## Important Note

REST APIs are still required.

Socket.IO is used for instant event delivery, but REST remains the source for:

- fetching current request list
- booking details
- history
- retry-safe reads after reconnect

## Socket & Realtime Lifecycle Logging Reference

The socket layer and realtime service output structured, tag-based logs to monitor connections, authentication, room joins, snapshots, disconnections, and real-time triggers:

| Tag | Level | Purpose |
| :--- | :--- | :--- |
| `[Socket:Handshake:Incoming]` | Info | Incoming connection attempt with `socketId`, client IP, and transport |
| `[Socket:Auth:Attempt]` | Info | Token verification initiated |
| `[Socket:Auth:Success]` | Info | Successful JWT auth with `uid`, `role`, `merchantId`, `sessionId` |
| `[Socket:Auth:Failed]` | Warn | Handshake rejected (revoked token, user not found, invalid session) |
| `[Socket:Connection:Established]` | Info | Socket connection established and ready |
| `[Socket:Room:Join]` | Info | Socket joined passenger room, driver room, or session room |
| `[Socket:Snapshot:Fetch]` | Info | Querying active booking snapshot on connect |
| `[Socket:Snapshot:Found]` | Info | Found active booking and emitted snapshot to socket |
| `[Socket:Snapshot:Empty]` | Info | User has no active bookings |
| `[Socket:Subscribe:Booking:Attempt]` | Info | Client requested subscription to a booking room |
| `[Socket:Subscribe:Booking:Success]` | Info | Subscribed to booking room (`merchant:<id>:booking:<id>`) |
| `[Socket:Subscribe:Booking:Rejected]` | Warn | Subscription rejected (unauthorized or not found) |
| `[Socket:Unsubscribe:Booking:Success]` | Info | Client left booking room |
| `[Socket:Driver:LocationUpdate:Received]`| Info | Incoming driver location payload (`coords`, `heading`, `speed`, `bookingId`) |
| `[Socket:Driver:LocationUpdate:DBUpdated]`| Info | Driver profile location successfully updated in PostgreSQL |
| `[Socket:Driver:LocationUpdate:BroadcastBooking]`| Info | Broadcasted live driver location to active booking room with recipients count |
| `[Socket:Disconnecting]` | Info | Socket beginning disconnect, listing active rooms left |
| `[Socket:Disconnected]` | Info | Socket disconnected with reason (`transport close`, `client disconnect`, etc.) |
| `[Socket:Session:Replaced]` | Warn | Single-session enforcement eviction of stale sockets |
| `[Realtime:Trigger:Driver]` | Info | Outgoing business event triggered for a driver |
| `[Realtime:Trigger:Passenger]` | Info | Outgoing business event triggered for a passenger |
| `[Realtime:Trigger:Booking]` | Info | Outgoing business event triggered for a booking |
| `[Realtime:Socket:Emit]` | Info | Socket.IO room broadcast with event name and recipient client count |
| `[Realtime:InProcess]` | Info | Local Node.js EventEmitter broadcast |
| `[Socket:Chat:Send:Attempt]` | Info | Chat message send request received |
| `[Socket:Chat:Send:Success]` | Info | Chat message saved to DB and broadcasted to booking room |
| `[Socket:Chat:Send:Rejected]` | Warn | Chat message rejected (inactive ride status, unauthorized participant, empty) |
| `[Socket:Chat:Typing]` | Info | Transient typing status update relayed |
| `[Socket:Chat:Read]` | Info | Unread messages marked as read and receipt broadcasted |
| `[Socket:Chat:History:Attempt]` | Info | Request to fetch chat history over socket received |
| `[Socket:Chat:History:Success]` | Info | Chat history fetched successfully and returned over socket |
| `[Socket:Chat:History:Rejected]` | Warn | Socket chat history request rejected (unauthorized or not found) |

---

## In-Ride Booking Chat (Passenger & Driver)

During an active ride (when a driver is assigned and ride is active), the passenger and driver can chat in real time within the booking room.

### Chat Eligibility Rules (`canChat`)
- **`canChat === true`**: Allowed ONLY during active trip lifecycle statuses with an assigned driver:
  - `ACCEPTED`
  - `SCHEDULED_CONFIRMED`
  - `ARRIVED`
  - `IN_PROGRESS`
  - `RETURN_IN_PROGRESS`
- **`canChat === false`**: Disabled immediately upon ride termination or when searching:
  - `COMPLETED`
  - `CANCELED`
  - `MISSED`
  - `SEARCHING`
  - `WAITING`

---

### Socket Events Reference

#### 1. Send Message (`booking.chat:send`)
- **Direction**: Client (Passenger or Driver) → Server
- **Client Request**:
```js
socket.emit("booking.chat:send", {
  bookingId: "BK1792672142872",
  message: "I am waiting at the main entrance gate.",
  clientMessageId: "cl_msg_uuid_001" // optional client-generated tracking ID
}, (response) => {
  console.log(response);
  // { ok: true, message: { ... } }
});
```
- **Server Broadcast Event (`booking.chat:message`)**:
Emitted to all clients in `merchant:<merchantId>:booking:<bookingId>`:
```json
{
  "messageId": "msg_1792673000000_a1b2c3",
  "clientMessageId": "cl_msg_uuid_001",
  "bookingId": "BK1792672142872",
  "senderId": "49a553ac-45b6-483f-9b64-24e6c4bbfa6c",
  "senderRole": "PASSENGER",
  "senderName": "Deep Shripal",
  "message": "I am waiting at the main entrance gate.",
  "status": "SENT",
  "sentAt": "2026-10-23T11:00:00.000Z",
  "readAt": null
}
```

---

#### 2. Typing Indicator (`booking.chat:typing`)
- **Direction**: Client → Server → Recipient (transient relay, zero DB writes)
- **Client Request**:
```js
// When typing:
socket.emit("booking.chat:typing", {
  bookingId: "BK1792672142872",
  isTyping: true
});

// When stopped typing / input cleared / 2.5s debounce:
socket.emit("booking.chat:typing", {
  bookingId: "BK1792672142872",
  isTyping: false
});
```
- **Server Broadcast Event (`booking.chat:typing`)**:
Emitted to the other party in the booking room:
```json
{
  "bookingId": "BK1792672142872",
  "senderId": "49a553ac-45b6-483f-9b64-24e6c4bbfa6c",
  "senderRole": "PASSENGER",
  "isTyping": true
}
```

##### Inactivity & Disconnect Handling:
1. **Sender Debounce**: Frontend automatically emits `{ isTyping: false }` after 2.5 seconds of keystroke inactivity or when input text is deleted.
2. **Auto-Stop on Send**: When `booking.chat:send` is emitted, typing status is automatically cleared.
3. **Socket Disconnect**: If a user disconnects or app crashes while typing, the server automatically broadcasts `{ isTyping: false }`.
4. **Recipient Safety TTL (Fallback)**: When the recipient client receives `{ isTyping: true }`, it starts a 3.5s safety timer. If no new typing event arrives, the UI automatically hides the indicator.

---

#### 3. Read Receipts (`booking.chat:read`)
- **Direction**: Client → Server
- **Client Request**:
```js
socket.emit("booking.chat:read", {
  bookingId: "BK1792672142872"
}, (response) => {
  // { ok: true, bookingId: "BK1792672142872", readAt: "2026-10-23T11:00:15.000Z" }
});
```
- **Server Broadcast Event (`booking.chat:read`)**:
```json
{
  "bookingId": "BK1792672142872",
  "readBy": "1a276fc1-c4ad-4adf-b00e-b92bd7bebb31",
  "readRole": "DRIVER",
  "readAt": "2026-10-23T11:00:15.000Z"
}
```

---

#### 4. Fetch Chat History via Socket (`booking.chat:history`)
Allows the frontend to load conversation history directly over the already open WebSocket connection, eliminating HTTP REST latency and providing an automatic fallback if the REST API is unavailable.

- **Direction**: Client (Passenger or Driver) → Server
- **Client Request**:
```js
// Option A: Using Acknowledgment Callback
socket.emit("booking.chat:history", {
  bookingId: "BK1792672142872"
}, (response) => {
  if (response.ok) {
    console.log("Chat history loaded:", response.data);
    setMessages(response.data.messages);
    setCanChat(response.data.canChat);
  }
});

// Option B: Using Dedicated Event Listener
socket.on("booking.chat:history", (chatData) => {
  setMessages(chatData.messages);
  setCanChat(chatData.canChat);
});
socket.emit("booking.chat:history", { bookingId: "BK1792672142872" });
```

- **Server Acknowledgment / Event Payload**:
```json
{
  "ok": true,
  "data": {
    "bookingId": "BK1792672142872",
    "displayId": "RS-428328",
    "status": "ACCEPTED",
    "canChat": true,
    "totalMessages": 2,
    "unreadCount": 0,
    "driver": {
      "driverId": "1a276fc1-c4ad-4adf-b00e-b92bd7bebb31",
      "name": "Harsh Verma",
      "profilePic": "https://storage.rideswift.com/drivers/harsh.jpg"
    },
    "passenger": {
      "passengerId": "49a553ac-45b6-483f-9b64-24e6c4bbfa6c",
      "name": "Deep Shripal",
      "profilePic": null
    },
    "messages": [
      {
        "messageId": "msg_1792673000000_a1b2c3",
        "clientMessageId": "cl_msg_uuid_001",
        "bookingId": "BK1792672142872",
        "senderId": "49a553ac-45b6-483f-9b64-24e6c4bbfa6c",
        "senderRole": "PASSENGER",
        "senderName": "Deep Shripal",
        "message": "I am waiting at the main entrance gate.",
        "status": "READ",
        "sentAt": "2026-10-23T11:00:00.000Z",
        "readAt": "2026-10-23T11:00:15.000Z"
      },
      {
        "messageId": "msg_1792673010000_d4e5f6",
        "clientMessageId": "cl_msg_uuid_002",
        "bookingId": "BK1792672142872",
        "senderId": "1a276fc1-c4ad-4adf-b00e-b92bd7bebb31",
        "senderRole": "DRIVER",
        "senderName": "Harsh Verma",
        "message": "Got it, I will be there in 2 minutes.",
        "status": "SENT",
        "sentAt": "2026-10-23T11:00:20.000Z",
        "readAt": null
      }
    ]
  }
}
```

---

### REST Sync API Reference

- **Passenger**: `GET /api/v1/user/booking/chat/:bookingId` (inside Unified Booking)
- **Driver**: `GET /api/v1/driver/booking/:bookingId/chat`
- **Response Preview**:
```json
{
  "status": true,
  "subCode": 200,
  "message": "Booking chat history fetched successfully.",
  "error": "",
  "items": {
    "bookingId": "BK1792672142872",
    "displayId": "RS-428328",
    "status": "ACCEPTED",
    "canChat": true,
    "totalMessages": 2,
    "unreadCount": 0,
    "driver": {
      "driverId": "1a276fc1-c4ad-4adf-b00e-b92bd7bebb31",
      "name": "Harsh Verma",
      "profilePic": "https://storage.rideswift.com/drivers/harsh.jpg"
    },
    "passenger": {
      "passengerId": "49a553ac-45b6-483f-9b64-24e6c4bbfa6c",
      "name": "Deep Shripal",
      "profilePic": null
    },
    "messages": [
      {
        "messageId": "msg_1792673000000_a1b2c3",
        "clientMessageId": "cl_msg_uuid_001",
        "bookingId": "BK1792672142872",
        "senderId": "49a553ac-45b6-483f-9b64-24e6c4bbfa6c",
        "senderRole": "PASSENGER",
        "senderName": "Deep Shripal",
        "message": "I am waiting at the main entrance gate.",
        "status": "READ",
        "sentAt": "2026-10-23T11:00:00.000Z",
        "readAt": "2026-10-23T11:00:15.000Z"
      },
      {
        "messageId": "msg_1792673010000_d4e5f6",
        "clientMessageId": "cl_msg_uuid_002",
        "bookingId": "BK1792672142872",
        "senderId": "1a276fc1-c4ad-4adf-b00e-b92bd7bebb31",
        "senderRole": "DRIVER",
        "senderName": "Harsh Verma",
        "message": "Got it, I will be there in 2 minutes.",
        "status": "SENT",
        "sentAt": "2026-10-23T11:00:20.000Z",
        "readAt": null
      }
    ]
  }
}
```




