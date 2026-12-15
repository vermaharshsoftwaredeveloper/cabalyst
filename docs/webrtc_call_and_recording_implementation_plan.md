# WebRTC Voice Calling & Call Recording Implementation Plan
### Passenger-to-Driver & vice-versa In-App Audio Calling with Firebase Storage Archival
**Document Version:** 1.0.0  
**Target Audience:** Frontend/Mobile Engineering (Flutter/React Native), Backend Engineering, DevOps/Infra, Senior Management & Product Stakeholders  
**Status:** Saved & Frozen for Future Implementation  

---

## 1. Executive Summary & Business Objectives

In ride-hailing and on-demand mobility, voice communication between passengers and drivers is critical for pickup coordination, locating meeting spots, and safety updates.

### Core Value Drivers
1. **100% Privacy & Identity Protection (Number Masking):** Neither passenger nor driver ever sees the other party's phone number. All calls occur inside the Cabalyst mobile app over WebRTC data channels.
2. **Zero Telecom Trunking Costs:** Traditional PSTN telecom call-masking bridges (Twilio, Exotel, Plivo) charge ₹0.60–₹1.50 per minute. WebRTC in-app calls run entirely over peer-to-peer mobile internet data, costing ₹0 in telecom carrier fees.
3. **Safety, Quality Audit & Dispute Resolution:** Every call is automatically recorded, compressed into lightweight AAC/M4A audio, and uploaded to the dedicated **Firebase Storage Bucket**. Call recordings are linked to the `Booking` ID in the database and accessible to Merchant Administrators for dispute resolution.
4. **Native Lock-Screen Ringing:** Incoming calls ring natively on Android and iOS (via CallKit and ConnectionService) even when the app is completely closed or the phone is locked.

---

## 2. End-to-End System Architecture

```mermaid
sequenceDiagram
    autonumber
    actor P as Passenger App
    participant S as Socket.IO Signaling Server
    participant DB as PostgreSQL (Prisma)
    participant FCM as Firebase Cloud Messaging
    actor D as Driver App
    participant FS as Firebase Storage Bucket

    Note over P,D: Ride Status = ACCEPTED / ARRIVED / IN_PROGRESS
    
    P->>S: call:initiate { bookingId }
    S->>DB: Validate Ride Status & Participant Eligibility
    S->>DB: Create CallLog (status: RINGING, callSessionId)
    
    par Realtime Socket & Background Push
        S->>D: Socket emit: call:incoming { callSessionId, callerName, bookingId }
        S->>FCM: High-Priority FCM Push (category: INCOMING_CALL)
    end
    
    D->>D: Native Lock-Screen Ringing (CallKit / ConnectionService)
    D->>S: call:ringing { callSessionId }
    S->>P: call:ringing { callSessionId }
    
    D->>S: call:accept { callSessionId }
    S->>DB: Update CallLog (status: CONNECTED, connectedAt)
    S->>P: call:accept { callSessionId }
    
    Note over P,D: WebRTC P2P Signaling (via Socket.IO)
    P->>S: call:webrtc:offer { callSessionId, sdp }
    S->>D: call:webrtc:offer
    D->>S: call:webrtc:answer { callSessionId, sdp }
    S->>P: call:webrtc:answer
    P->>S: call:webrtc:ice-candidate
    S->>D: call:webrtc:ice-candidate
    
    Note over P,D: Audio Call Connected (P2P Media Stream via STUN/TURN)
    Note over P,D: Client Audio Recording starts (local mic + remote audio)
    
    D->>S: call:end { callSessionId, reason: "NORMAL_HANGUP" }
    S->>P: call:end { callSessionId, reason: "NORMAL_HANGUP" }
    S->>DB: Update CallLog (status: ENDED, endedAt, durationSeconds)
    
    Note over D,FS: Recording Upload Pipeline
    D->>S: POST /v1/webrtc/calls/:callSessionId/recording (Multipart .m4a)
    S->>FS: Stream buffer to Firebase Storage Bucket
    S->>DB: Update CallLog (recordingUrl, recordingStatus: UPLOADED)
```

---

## 3. Database Schema Changes (`prisma/schema.prisma`)

We introduce the `CallLog` model and associated status enums to track every call attempt, connection duration, and recording location.

```prisma
enum CallStatus {
  INITIATED
  RINGING
  CONNECTED
  REJECTED
  BUSY
  MISSED
  CANCELLED
  FAILED
  ENDED
}

enum RecordingStatus {
  NOT_RECORDED
  UPLOADING
  UPLOADED
  FAILED
}

model CallLog {
  id              String          @id @default(uuid())
  callSessionId   String          @unique @map("call_session_id")
  bookingId       String          @map("booking_id")
  callerId        String          @map("caller_id")
  callerRole      Role            @map("caller_role")
  receiverId      String          @map("receiver_id")
  receiverRole    Role            @map("receiver_role")
  status          CallStatus      @default(INITIATED)
  startedAt       DateTime        @default(now()) @map("started_at")
  connectedAt     DateTime?       @map("connected_at")
  endedAt         DateTime?       @map("ended_at")
  durationSeconds Int             @default(0) @map("duration_seconds")
  endReason       String?         @map("end_reason")
  recordingUrl    String?         @map("recording_url")
  recordingPath   String?         @map("recording_path")
  recordingSize   Int?            @map("recording_size")
  recordingStatus RecordingStatus @default(NOT_RECORDED) @map("recording_status")
  merchantId      String?         @map("merchant_id")
  createdAt       DateTime        @default(now()) @map("created_at")
  updatedAt       DateTime        @updatedAt @map("updated_at")

  booking  Booking   @relation(fields: [bookingId], references: [bookingId], onDelete: Cascade)
  caller   User      @relation("CallerCalls", fields: [callerId], references: [uid], onDelete: Cascade)
  receiver User      @relation("ReceiverCalls", fields: [receiverId], references: [uid], onDelete: Cascade)
  merchant Merchant? @relation(fields: [merchantId], references: [merchantId], onDelete: Cascade)

  @@index([bookingId])
  @@index([callerId])
  @@index([receiverId])
  @@index([merchantId])
  @@map("call_logs")
}
```

---

## 4. Backend Engineering Specifications

### 4.1 Business Rules & Safety Guardrails
1. **Ride Status Eligibility:** Calls are permitted **only** when `booking.status` is in:
   - `ACCEPTED`
   - `SCHEDULED_CONFIRMED`
   - `ARRIVED`
   - `IN_PROGRESS`
   - `RETURN_IN_PROGRESS`
2. **Participant Authorization:** The caller **must** be either the booking's `passengerId` or the assigned `driverId`.
3. **Single Active Call Rule:** If either the caller or receiver is already in an active `CONNECTED` or `RINGING` call, the attempt is immediately rejected with reason `BUSY`.
4. **Auto-Hangup on Ride Termination:** If the driver marks the ride `COMPLETED` or the passenger triggers a `CANCELLATION` during an active call, the server immediately emits `call:end` with `reason: "RIDE_TERMINATED"`.
5. **Ringing Timeout:** If the receiver does not answer within **35 seconds**, the server terminates ringing, emits `call:timeout`, and marks the `CallLog` as `MISSED`.

### 4.2 Realtime Signaling Events (Socket.IO)

All events are processed by the existing authenticated Socket.IO engine in `src/api/v1/socket/socket.server.js`.

| Event Name | Direction | Payload Example | Description |
|---|---|---|---|
| `call:initiate` | Client → Server | `{"bookingId": "RIDE_123"}` | Caller requests call. Server creates `CallLog`, emits `call:incoming`. |
| `call:incoming` | Server → Receiver | `{"callSessionId": "call_abc", "bookingId": "RIDE_123", "caller": {"name": "Aman", "role": "PASSENGER"}}` | Delivers incoming call to receiver's private room. |
| `call:ringing` | Receiver → Server → Caller | `{"callSessionId": "call_abc"}` | Receiver's device confirms ringtone is playing. |
| `call:accept` | Receiver → Server → Caller | `{"callSessionId": "call_abc"}` | Receiver answered. Call status changes to `CONNECTED`. |
| `call:reject` | Receiver → Server → Caller | `{"callSessionId": "call_abc", "reason": "DECLINED" \| "BUSY"}` | Receiver declines or is busy. Ringing ceases. |
| `call:end` | Either → Server → Peer | `{"callSessionId": "call_abc", "reason": "USER_HANGUP"}` | Ends call. Computes duration, saves `CallLog`. |
| `call:webrtc:offer` | Caller → Server → Receiver | `{"callSessionId": "call_abc", "sdp": "..."}` | WebRTC SDP offer negotiation. |
| `call:webrtc:answer` | Receiver → Server → Caller | `{"callSessionId": "call_abc", "sdp": "..."}` | WebRTC SDP answer negotiation. |
| `call:webrtc:ice-candidate` | Either → Server → Peer | `{"callSessionId": "call_abc", "candidate": {...}}` | ICE candidate network route exchange. |

### 4.3 REST API Endpoints

#### 1. Fetch ICE Servers (STUN/TURN)
- **Endpoint:** `GET /v1/webrtc/ice-servers`
- **Auth:** Bearer Token (Passenger or Driver)
- **Response:**
  ```json
  {
    "status": true,
    "message": "ICE servers fetched successfully.",
    "items": {
      "iceServers": [
        { "urls": "stun:stun.l.google.com:19302" },
        { "urls": "stun:stun1.l.google.com:19302" },
        {
          "urls": "turn:turn.cabalyst.com:3478",
          "username": "cabalyst_user",
          "credential": "secure_turn_password"
        }
      ]
    }
  }
  ```

#### 2. Upload Call Recording to Firebase Storage
- **Endpoint:** `POST /v1/webrtc/calls/:callSessionId/recording`
- **Auth:** Bearer Token (Participant)
- **Request:** `multipart/form-data` with `recording` file (`.m4a`, `.aac`, `.webm`, or `.mp3`).
- **Processing:**
  1. Validates that `callSessionId` belongs to caller.
  2. Uploads stream into `admin.storage().bucket()` at path:
     `call-recordings/{merchantId}/{bookingId}/{callSessionId}.m4a`
  3. Generates signed/public URL.
  4. Updates `CallLog` with `recordingUrl`, `recordingPath`, `recordingSize`, `recordingStatus: "UPLOADED"`.
- **Response (200 OK):**
  ```json
  {
    "status": true,
    "message": "Call recording uploaded and stored in Firebase Storage successfully.",
    "items": {
      "callSessionId": "call_a8f9c2d1",
      "bookingId": "OUTSTATION_1794998912998_399e6c9f",
      "durationSeconds": 84,
      "recordingStatus": "UPLOADED",
      "recordingUrl": "https://storage.googleapis.com/cabalyst-prod.firebasestorage.app/call-recordings/merchant_1/OUT_123/call_a8f9c2d1.m4a",
      "recordingSize": 245800
    }
  }
  ```

#### 3. List Booking Call History (For User & Merchant Admin)
- **Endpoint:** `GET /v1/booking/:bookingId/calls`
- **Auth:** Bearer Token (Passenger, Driver, or Merchant Admin)
- **Response:** List of call logs with timestamps, caller, duration, and playable recording URLs.

---

## 5. Frontend & Mobile Development Guide (Flutter & React Native)

### 5.1 Recommended Mobile Libraries
- **WebRTC Core:** `flutter_webrtc` (Flutter) or `react-native-webrtc` (React Native)
- **Native Lock-Screen Ringing (CallKit):** `flutter_callkeep` (iOS CallKit & Android ConnectionService)
- **Audio Capture/Recording:** `record` or `flutter_sound`
- **Audio Tone Feedback:** `audioplayers` (for outgoing ringback tone & legal recording announcement beep)

### 5.2 Mobile State Machine

```mermaid
stateDiagram-v2
    [*] --> Idle
    Idle --> OutgoingCalling : User clicks "Call Driver/Passenger"
    Idle --> IncomingRinging : Socket "call:incoming" OR FCM VoIP Push
    
    OutgoingCalling --> Connected : "call:accept" received
    OutgoingCalling --> Idle : "call:reject" or Timeout (35s)
    
    IncomingRinging --> Connected : User swipes "Accept" on CallKit
    IncomingRinging --> Idle : User swipes "Decline"
    
    state Connected {
        [*] --> SetupPeerConnection
        SetupPeerConnection --> StreamingAudio : Local & Remote Audio Added
        StreamingAudio --> RecordingCall : AudioRecorder captures mixed stream
    }
    
    Connected --> Hangup : Either party clicks "End Call" or Ride Finishes
    Hangup --> UploadingRecording : Background multipart upload to /v1/webrtc/calls/:id/recording
    UploadingRecording --> Idle : Upload completed
```

### 5.3 Step-by-Step Mobile Implementation

#### Step 1: Handling Incoming Call When App is in Background / Phone Locked
When the driver or passenger's app is backgrounded, the backend sends a high-priority FCM Data notification:
```json
{
  "to": "<DEVICE_FCM_TOKEN>",
  "priority": "high",
  "data": {
    "type": "INCOMING_CALL",
    "callSessionId": "call_abc123",
    "bookingId": "RIDE_999",
    "callerName": "Ramesh Kumar (Driver)",
    "callerRole": "DRIVER"
  }
}
```
The mobile background FCM handler receives this and immediately invokes `CallKeep.displayIncomingCall`:
- **Android:** Activates Android `ConnectionService` (full-screen native incoming call UI).
- **iOS:** Activates Apple `CallKit` (native iOS call screen with speaker, mute, and accept/decline buttons).

#### Step 2: PeerConnection Audio Setup
```dart
// 1. Fetch ICE servers from backend
final iceResponse = await http.get(Uri.parse('$baseUrl/v1/webrtc/ice-servers'), headers: authHeader);
final configuration = {
  'iceServers': jsonDecode(iceResponse.body)['items']['iceServers'],
};

// 2. Initialize PeerConnection
RTCPeerConnection pc = await createPeerConnection(configuration);

// 3. Capture Microphone
MediaStream localStream = await navigator.mediaDevices.getUserMedia({
  'audio': true,
  'video': false,
});
localStream.getTracks().forEach((track) => pc.addTrack(track, localStream));

// 4. Play Remote Audio
pc.onTrack = (RTCTrackEvent event) {
  if (event.track.kind == 'audio') {
    // Audio automatically routes to speaker/earpiece
  }
};
```

#### Step 3: Legal Audio Disclaimer & Client Recording
1. When `call:accept` is received, play a brief sound/beep: *"This call is recorded for safety and quality purposes."*
2. Start the local audio recorder (`flutter_sound` or `record`) writing to a temporary file: `temp_call_<callSessionId>.m4a`.
3. When the call terminates (`call:end`), stop the recorder and fire the background upload:
```dart
Future<void> uploadCallRecording(String callSessionId, String filePath) async {
  var request = http.MultipartRequest(
    'POST',
    Uri.parse('$baseUrl/v1/webrtc/calls/$callSessionId/recording'),
  );
  request.headers['Authorization'] = 'Bearer $userToken';
  request.files.add(await http.MultipartFile.fromPath('recording', filePath));
  await request.send();
}
```

---

## 6. DevOps & Infrastructure Setup

### 6.1 TURN Server Provisioning (Mandatory for 4G/5G Carriers)
Direct peer-to-peer WebRTC connections fail in ~15% to 25% of cases on mobile cellular networks (Jio, Airtel, Vodafone) due to symmetric NAT and carrier-grade NAT (CGNAT).
- **Option A (Managed - Recommended for Launch):** Metered.ca WebRTC TURN API. Free tier provides **50 GB/month** of TURN relay bandwidth (equivalent to ~10,000 voice minutes).
- **Option B (Self-Hosted):** Open-source `coturn` server deployed on a small $5/month cloud VPS (Ubuntu, ports 3478 UDP/TCP and 5349 TLS).

### 6.2 Firebase Storage Bucket Configuration
The existing Firebase Admin configuration in `src/api/v1/config/firebase.js` connects to the storage bucket.
Ensure the bucket has proper lifecycle and security rules:
- Bucket Path: `call-recordings/{merchantId}/{bookingId}/{callSessionId}.m4a`
- Auto-archive lifecycle rule: Retain recordings for 90–180 days (or as required by local taxi regulatory mandates).

---

## 7. Phased Implementation Roadmap & RACI Matrix

```mermaid
gantt
    title WebRTC Calling & Recording Rollout Schedule
    dateFormat  YYYY-MM-DD
    section Backend
    Database Schema & Migration (CallLog)       :b1, 2026-11-19, 1d
    Signaling Engine in socket.server.js       :b2, after b1, 2d
    ICE & Recording REST APIs                  :b3, after b2, 1d
    FCM High-Priority Wakeup Notification      :b4, after b3, 1d
    section Mobile Frontend
    Audio Call UI & Controls                   :f1, 2026-11-20, 2d
    WebRTC Signaling & Stream Connection       :f2, after f1, 2d
    Native CallKit / ConnectionService         :f3, after f2, 2d
    Client-Side Audio Recording & Upload       :f4, after f3, 2d
    section QA & Launch
    End-to-End Test & Edge Case Audit          :q1, after f4, 2d
    Postman Collection & Storybook Sync        :q2, after q1, 1d
```

### Responsibility Assignment (RACI)

| Deliverable | Backend Team | Frontend (Mobile) | DevOps / Infra | Product / Senior Dept |
|---|---|---|---|---|
| Database Schema & CallLog Migration | **Accountable (A)** | Informed (I) | Consulted (C) | Informed (I) |
| WebRTC Signaling Engine & Events | **Responsible (R)** | Consulted (C) | Informed (I) | Informed (I) |
| STUN / TURN Server Setup | Consulted (C) | Informed (I) | **Responsible (R)** | Informed (I) |
| Native Lock-Screen CallKit (iOS/Android) | Consulted (C) | **Responsible (R)** | Informed (I) | Consulted (C) |
| Audio Call UI & WebRTC Stream | Informed (I) | **Responsible (R)** | Informed (I) | Consulted (C) |
| Call Recording & Firebase Upload | **Responsible (R)** | **Responsible (R)** | Consulted (C) | **Accountable (A)** |
| End-to-End QA (Cellular 4G/5G / WiFi) | **Responsible (R)** | **Responsible (R)** | Consulted (C) | **Accountable (A)** |

---

## 8. Summary & Next Steps (When Resuming)

When we pick up this task in the future, we will start directly with:
1. Generating the Prisma migration for `CallLog`.
2. Setting up the ICE servers helper and WebRTC Socket.IO signaling events.
3. Implementing the Firebase Storage recording upload endpoint.

