import fs from 'fs';
import path from 'path';

const collectionPath = path.resolve('docs/postman/merchant-admin.collection.json');

if (!fs.existsSync(collectionPath)) {
  console.error(`Collection file not found at: ${collectionPath}`);
  process.exit(1);
}

const raw = fs.readFileSync(collectionPath, 'utf8');
const collection = JSON.parse(raw);

const baseUrlVar = '{{baseUrl}}';

function buildUrl(rawPath, queryParams = [], pathVariables = []) {
  const [pathname, embeddedQuery = ''] = rawPath.split('?');
  const pathSegments = pathname.split('/').filter(Boolean).map(seg => {
    if (seg.startsWith(':')) {
      return `{{${seg.slice(1)}}}`;
    }
    return seg;
  });

  const query = [];
  if (embeddedQuery) {
    for (const pair of embeddedQuery.split('&')) {
      if (!pair) continue;
      const [key, ...rest] = pair.split('=');
      query.push({ key, value: decodeURIComponent(rest.join('=')) });
    }
  }

  for (const q of queryParams) {
    if (!query.some((item) => item.key === q.key)) {
      query.push(q);
    }
  }

  let finalRaw = `${baseUrlVar}${pathname}`;
  if (query.length) {
    finalRaw += `?${query.map((q) => `${q.key}=${encodeURIComponent(q.value)}`).join('&')}`;
  }

  const urlObj = {
    raw: finalRaw,
    host: [baseUrlVar],
    path: pathSegments,
  };

  if (query.length) {
    urlObj.query = query;
  }

  if (pathVariables.length) {
    urlObj.variable = pathVariables;
  }

  return urlObj;
}

function req({
  name,
  method,
  path: rawPath,
  description,
  headers = [],
  body = null,
  query = [],
  pathVariables = [],
  tests = [],
}) {
  const finalHeaders = [];

  if (body !== null) {
    finalHeaders.push({ key: 'Content-Type', value: 'application/json' });
  }

  for (const h of headers) {
    finalHeaders.push(h);
  }

  const item = {
    name,
    description: description.trim(),
    request: {
      method,
      header: finalHeaders,
      url: buildUrl(rawPath, query, pathVariables),
    },
  };

  if (body !== null) {
    item.request.body = {
      mode: 'raw',
      raw: JSON.stringify(body, null, 2),
      options: {
        raw: {
          language: 'json',
        },
      },
    };
  }

  if (tests && tests.length) {
    item.event = [
      {
        listen: 'test',
        script: {
          type: 'text/javascript',
          exec: tests,
        },
      },
    ];
  }

  return item;
}

const driverHeaders = [
  { key: 'Authorization', value: 'Bearer {{driverToken}}' },
  { key: 'x-merchant-id', value: '{{merchantId}}' },
];

const publicHeaders = [
  { key: 'x-merchant-id', value: '{{merchantId}}' },
];

const authOnlyHeaders = [
  { key: 'Authorization', value: 'Bearer {{driverToken}}' },
];

// Test Scripts
const saveDriverTokenTest = [
  'const payload = pm.response.json();',
  'const data = payload.items || payload.data || payload.item || payload;',
  'const token = data?.token || data?.accessToken || data?.appToken;',
  'if (token) pm.collectionVariables.set("driverToken", token);',
  'const user = data?.user || data;',
  'const uid = user?.uid || user?.driverId || user?.id;',
  'if (uid) pm.collectionVariables.set("driverId", uid);',
];

const saveDriverIdTest = [
  'const payload = pm.response.json();',
  'const data = payload.items || payload.data || payload.item || payload;',
  'const driver = data?.driver || data?.driverProfile || data;',
  'const driverId = driver?.driverId || driver?.uid || driver?.id;',
  'if (driverId) pm.collectionVariables.set("driverId", driverId);',
];

const saveResetSessionTest = [
  'const payload = pm.response.json();',
  'const data = payload.data || payload;',
  'if (data?.sessionToken) pm.collectionVariables.set("driverResetSessionToken", data.sessionToken);',
];

const saveResetTokenTest = [
  'const payload = pm.response.json();',
  'const data = payload.data || payload;',
  'if (data?.resetToken) pm.collectionVariables.set("driverPasswordResetToken", data.resetToken);',
];

const saveDriverVehicleIdTest = [
  'const payload = pm.response.json();',
  'const data = payload.items || payload.data || payload.item || payload;',
  'const vehicle = Array.isArray(data) ? data[0] : (data?.vehicle || data);',
  'const id = vehicle?.driverVehicleId || vehicle?.id;',
  'if (id) pm.collectionVariables.set("driverVehicleId", id);',
];

const saveBookingRequestIdTest = [
  'const payload = pm.response.json();',
  'const data = payload.items || payload.data || payload.item || payload;',
  'const reqItem = Array.isArray(data) ? data[0] : data;',
  'const id = reqItem?.id || reqItem?.bookingRequestId;',
  'if (id) pm.collectionVariables.set("bookingRequestId", id);',
  'const bookingId = reqItem?.bookingId;',
  'if (bookingId) pm.collectionVariables.set("driverActiveBookingId", bookingId);',
];

const saveActiveBookingIdTest = [
  'const payload = pm.response.json();',
  'const data = payload.items || payload.data || payload.item || payload;',
  'const bookingId = data?.bookingId || data?.id;',
  'if (bookingId) pm.collectionVariables.set("driverActiveBookingId", bookingId);',
];

const saveVehicleDocIdTest = [
  'const payload = pm.response.json();',
  'const data = payload.items || payload.data || payload.item || payload;',
  'const doc = Array.isArray(data) ? data[0] : data;',
  'const docId = doc?.documentId || doc?.driverVehicleDocumentId || doc?.id;',
  'if (docId) pm.collectionVariables.set("driverVehicleDocId", docId);',
];

const saveDriverDocIdTest = [
  'const payload = pm.response.json();',
  'const data = payload.items || payload.data || payload.item || payload;',
  'const doc = Array.isArray(data) ? data[0] : data;',
  'const docId = doc?.documentId || doc?.id;',
  'if (docId) pm.collectionVariables.set("driverDocId", docId);',
];

const saveSafetyContactIdTest = [
  'const payload = pm.response.json();',
  'const data = payload.items || payload.data || payload.item || payload;',
  'const contact = Array.isArray(data) ? data[0] : data;',
  'const id = contact?.id;',
  'if (id) pm.collectionVariables.set("driverContactId", id);',
];

const saveSafetyAlertIdTest = [
  'const payload = pm.response.json();',
  'const data = payload.items || payload.data || payload.item || payload;',
  'const alert = Array.isArray(data) ? data[0] : data;',
  'const id = alert?.id;',
  'if (id) pm.collectionVariables.set("driverAlertId", id);',
];

const saveSubscriptionPlanIdTest = [
  'const payload = pm.response.json();',
  'const data = payload.items || payload.data || payload.item || payload;',
  'const plan = Array.isArray(data) ? data[0] : data;',
  'const id = plan?.id;',
  'if (id) pm.collectionVariables.set("driverSubPlanId", id);',
];

// ==========================================
// 1. Driver Authentication & Onboarding (9 Endpoints)
// ==========================================
const authFolder = {
  name: '1. Authentication & Onboarding',
  item: [
    req({
      name: 'Driver Self-Registration',
      method: 'POST',
      path: '/v1/driver/register',
      description: `### Driver Self-Registration\nInitializes a new driver account and driver profile, capturing personal demographics, operating city, and referral attribution.\n\n- **Route:** \`POST /v1/driver/register\`\n- **Tenant Scoping:** Scoped via \`merchantId\` or \`merchantCode\`.\n- **Saves:** Automatically extracts and saves \`driverId\` in collection variables.`,
      headers: publicHeaders,
      body: {
        firstName: "Vikram",
        lastName: "Singh",
        profilePic: "https://assets.metrofleet.com/drivers/vikram_profile.jpg",
        dateOfBirth: "1991-08-15",
        gender: "MALE",
        phoneNo: "9876543210",
        countryCode: "+91",
        email: "vikram.singh@example.com",
        cityId: "{{cityId}}",
        merchantId: "{{merchantId}}",
        merchantCode: "METRODELHI",
        referredByCode: "DRV8812"
      },
      tests: saveDriverIdTest,
    }),
    req({
      name: 'Driver Sign-In (Email & Password)',
      method: 'POST',
      path: '/v1/auth/signin-email',
      description: `### Driver Email & Password Sign-In\nAuthenticates an existing driver using registered email address and credentials, issuing a scoped JWT session token.\n\n- **Route:** \`POST /v1/auth/signin-email\`\n- **Saves:** Automatically saves \`driverToken\` and \`driverId\` in collection variables.`,
      headers: publicHeaders,
      body: {
        email: "vikram.singh@example.com",
        password: "DriverSecret@123"
      },
      tests: saveDriverTokenTest,
    }),
    req({
      name: 'Driver Sign-In (Firebase Phone OTP)',
      method: 'POST',
      path: '/v1/auth/phone/firebase-signin',
      description: `### Firebase Phone OTP Sign-In\nAuthenticates a driver using a verified Firebase Phone Authentication ID token.\n\n- **Route:** \`POST /v1/auth/phone/firebase-signin\`\n- **Role:** Strictly scoped to \`DRIVER\`.\n- **Saves:** Automatically saves \`driverToken\` and \`driverId\`.`,
      headers: publicHeaders,
      body: {
        idToken: "eyJhbGciOiJSUzI1NiIsImtpZCI6Ij...",
        role: "DRIVER"
      },
      tests: saveDriverTokenTest,
    }),
    req({
      name: 'Driver Test Login (QA Bypass)',
      method: 'POST',
      path: '/v1/auth/phone/test-login',
      description: `### Development & QA Test Login\nBypasses third-party SMS OTP gateways in non-production environments for automated QA and development testing.\n\n- **Route:** \`POST /v1/auth/phone/test-login\`\n- **Saves:** Automatically saves \`driverToken\` and \`driverId\`.`,
      headers: publicHeaders,
      body: {
        phoneNo: "9876543210",
        role: "DRIVER"
      },
      tests: saveDriverTokenTest,
    }),
    req({
      name: 'Forgot Password - Step 1: Request OTP',
      method: 'POST',
      path: '/v1/auth/forgot-password',
      description: `### Forgot Password - Step 1 (Request OTP)\nDispatches a 6-digit one-time password to the driver's registered email address to initiate password recovery.\n\n- **Route:** \`POST /v1/auth/forgot-password\`\n- **Saves:** Automatically saves \`driverResetSessionToken\` for Step 2.`,
      headers: publicHeaders,
      body: {
        email: "vikram.singh@example.com"
      },
      tests: saveResetSessionTest,
    }),
    req({
      name: 'Forgot Password - Step 2: Verify OTP',
      method: 'POST',
      path: '/v1/auth/verify-otp',
      description: `### Forgot Password - Step 2 (Verify OTP)\nValidates the received 6-digit OTP code against the active reset session token.\n\n- **Route:** \`POST /v1/auth/verify-otp\`\n- **Saves:** Automatically saves \`driverPasswordResetToken\` for Step 3.`,
      headers: publicHeaders,
      body: {
        sessionToken: "{{driverResetSessionToken}}",
        otp: "482910"
      },
      tests: saveResetTokenTest,
    }),
    req({
      name: 'Forgot Password - Step 3: Reset Password',
      method: 'POST',
      path: '/v1/auth/reset-password',
      description: `### Forgot Password - Step 3 (Reset Password)\nApplies the new account password using the verified single-use reset token.\n\n- **Route:** \`POST /v1/auth/reset-password\``,
      headers: publicHeaders,
      body: {
        token: "{{driverPasswordResetToken}}",
        newPassword: "NewDriverPassword@789",
        confirmPassword: "NewDriverPassword@789"
      },
    }),
    req({
      name: 'Change Password (Authenticated)',
      method: 'POST',
      path: '/v1/auth/change-password',
      description: `### Authenticated Change Password\nAllows an active, logged-in driver to update their account credentials.\n\n- **Route:** \`POST /v1/auth/change-password\`\n- **Header:** \`Authorization: Bearer {{driverToken}}\``,
      headers: authOnlyHeaders,
      body: {
        currentPassword: "NewDriverPassword@789",
        newPassword: "SecureDriverSecret@999",
        confirmPassword: "SecureDriverSecret@999"
      },
    }),
    req({
      name: 'Driver Sign Out',
      method: 'POST',
      path: '/v1/auth/signout',
      description: `### Driver Sign Out\nInvalidates the active driver session token and revokes access across application gates.\n\n- **Route:** \`POST /v1/auth/signout\`\n- **Header:** \`Authorization: Bearer {{driverToken}}\``,
      headers: authOnlyHeaders,
    }),
  ],
};

// ==========================================
// 2. Driver Profile & Shift Status (10 Endpoints)
// ==========================================
const profileFolder = {
  name: '2. Profile & Shift Status',
  item: [
    req({
      name: 'Get Authenticated Driver Profile',
      method: 'GET',
      path: '/v1/driver/me',
      description: `### Get Authenticated Driver Profile (/me)\nRetrieves the authenticated driver's full account profile, assigned active vehicle, city hub, KYC compliance state, and account verification indicators.\n\n- **Route:** \`GET /v1/driver/me\`\n- **Saves:** Updates \`driverId\`.`,
      headers: driverHeaders,
      tests: saveDriverIdTest,
    }),
    req({
      name: 'Update Driver Profile (/me)',
      method: 'PUT',
      path: '/v1/driver/me',
      description: `### Driver Self-Service Update Profile (/me)\nAllows an authenticated driver to update their personal demographic credentials (name, profile picture, gender, date of birth, city).\n\n- **Route:** \`PUT /v1/driver/me\``,
      headers: driverHeaders,
      body: {
        firstName: "Vikram",
        lastName: "Singh",
        profilePic: "https://assets.metrofleet.com/drivers/vikram_profile_updated.jpg",
        gender: "MALE",
        dateOfBirth: "1991-08-15",
        cityId: "{{cityId}}"
      },
    }),
    req({
      name: 'Update Driver Profile (Alias /profile/update)',
      method: 'PUT',
      path: '/v1/driver/profile/update',
      description: `### Update Driver Profile (Alias)\nBackward-compatible endpoint for updating driver profile credentials.\n\n- **Route:** \`PUT /v1/driver/profile/update\``,
      headers: driverHeaders,
      body: {
        firstName: "Vikram",
        lastName: "Singh",
        profilePic: "https://assets.metrofleet.com/drivers/vikram_profile_updated.jpg",
        gender: "MALE",
        dateOfBirth: "1991-08-15",
        cityId: "{{cityId}}"
      },
    }),
    req({
      name: 'Get Driver Performance Summary',
      method: 'GET',
      path: '/v1/driver/summary',
      description: `### Driver Performance Summary & Scorecard\nDelivers the driver's operational dashboard scorecard, aggregating total trip counts, completed trips, cancellations, live pending dispatch invitations, and the latest 5 completed journeys.\n\n- **Route:** \`GET /v1/driver/summary\``,
      headers: driverHeaders,
    }),
    req({
      name: 'Get Driver FAQs & Help Center',
      method: 'GET',
      path: '/v1/driver/faqs',
      description: `### Driver Help Center & FAQs\nFetches published driver help center topics, payment procedures, safety protocols, and operational FAQs.\n\n- **Route:** \`GET /v1/driver/faqs?category=ALL\``,
      headers: driverHeaders,
      query: [{ key: 'category', value: 'ALL' }],
    }),
    req({
      name: 'Request Driver Account Deletion',
      method: 'DELETE',
      path: '/v1/driver/account/delete',
      description: `### Request Driver Account Deletion\nMarks the driver's account for deletion, immediately ending any active shifts, revoking online availability, and commencing a mandatory 30-day recovery grace period.\n\n- **Route:** \`DELETE /v1/driver/account/delete\``,
      headers: driverHeaders,
    }),
    req({
      name: 'Request Driver Account Deletion (Alias /account)',
      method: 'DELETE',
      path: '/v1/driver/account',
      description: `### Request Driver Account Deletion (Alias)\nDirect functional alias for initiating 30-day driver account deletion grace period.\n\n- **Route:** \`DELETE /v1/driver/account\``,
      headers: driverHeaders,
    }),
    req({
      name: 'Recover Driver Account (Within 30 Days)',
      method: 'PUT',
      path: '/v1/driver/account/recover',
      description: `### Recover Driver Account Within 30 Days\nCancels a pending account deletion request if executed within the 30-day grace period, fully restoring driver access and account status.\n\n- **Route:** \`PUT /v1/driver/account/recover\``,
      headers: driverHeaders,
    }),
    req({
      name: 'Get Real-Time Driver Shift Status',
      method: 'GET',
      path: '/v1/driverStatus',
      description: `### Get Real-Time Driver Shift Status\nRetrieves the driver's current shift state (Online vs Offline), ride availability, assigned active vehicle ID, current GPS coordinates, and latest shift activity timestamp.\n\n- **Route:** \`GET /v1/driverStatus\``,
      headers: driverHeaders,
    }),
    req({
      name: 'Get Driver Shift Activity Log',
      method: 'GET',
      path: '/v1/driverStatus/activity',
      description: `### Driver Shift Activity Log\nDelivers the driver's historical duty shift sessions, online durations, and break intervals.\n\n- **Route:** \`GET /v1/driverStatus/activity?page=1&limit=10\``,
      headers: driverHeaders,
      query: [
        { key: 'page', value: '1' },
        { key: 'limit', value: '10' },
      ],
    }),
    req({
      name: 'Toggle Duty Shift Availability (Duty On / Off)',
      method: 'PATCH',
      path: '/v1/driverStatus/toggle',
      description: `### Toggle Driver Shift Availability (Duty On / Off & GPS Streaming)\nAllows the driver to go Online (ready to receive booking dispatches) or Offline (shift ended), simultaneously broadcasting current GPS coordinates.\n\n- **Route:** \`PATCH /v1/driverStatus/toggle\`\n- **Gates:** Requires active subscription, verified documents, and assigned vehicle.`,
      headers: driverHeaders,
      body: {
        isOnline: true,
        lat: 28.535512,
        lng: 77.391028
      },
    }),
  ],
};

// ==========================================
// 3. Incoming Ride Dispatch Offers (Radar) (4 Endpoints)
// ==========================================
const radarFolder = {
  name: '3. Incoming Dispatch Radar',
  item: [
    req({
      name: 'List Incoming Booking Offers (Radar)',
      method: 'GET',
      path: '/v1/bookingRequest',
      description: `### List Incoming Booking Requests (Radar Offers)\nRetrieves all active, unexpired ride dispatch invitations currently queued on the driver's screen.\n\n- **Route:** \`GET /v1/bookingRequest\`\n- **Saves:** Automatically extracts \`bookingRequestId\` and \`driverActiveBookingId\`.`,
      headers: driverHeaders,
      tests: saveBookingRequestIdTest,
    }),
    req({
      name: 'Get Booking Request by ID',
      method: 'GET',
      path: '/v1/bookingRequest/:id',
      description: `### Get Booking Request Details by ID\nRetrieves detailed route coordinates, fare breakdowns, and passenger notes for an individual dispatch offer.\n\n- **Route:** \`GET /v1/bookingRequest/:id\``,
      headers: driverHeaders,
      pathVariables: [{ key: 'id', value: '{{bookingRequestId}}' }],
    }),
    req({
      name: 'Accept Incoming Booking Request',
      method: 'POST',
      path: '/v1/bookingRequest/:id/accept',
      description: `### Accept Incoming Booking Request\nAccepts an incoming dispatch invitation. Immediately assigns the booking to the driver and initiates the pickup route.\n\n- **Route:** \`POST /v1/bookingRequest/:id/accept\`\n- **Saves:** Automatically updates \`driverActiveBookingId\`.`,
      headers: driverHeaders,
      pathVariables: [{ key: 'id', value: '{{bookingRequestId}}' }],
      body: {},
      tests: saveActiveBookingIdTest,
    }),
    req({
      name: 'Reject Incoming Booking Request',
      method: 'POST',
      path: '/v1/bookingRequest/:id/reject',
      description: `### Reject Incoming Booking Request\nDeclines an incoming dispatch invitation. Triggers immediate re-dispatch to the next closest online driver.\n\n- **Route:** \`POST /v1/bookingRequest/:id/reject\``,
      headers: driverHeaders,
      pathVariables: [{ key: 'id', value: '{{bookingRequestId}}' }],
      body: {},
    }),
  ],
};

// ==========================================
// 4. Active Trip Execution & Lifecycle (13 Endpoints)
// ==========================================
const tripLifecycleFolder = {
  name: '4. Active Trip Execution & Lifecycle',
  item: [
    req({
      name: 'Get Active In-Progress Booking',
      method: 'GET',
      path: '/v1/driverBooking/active',
      description: `### Get Driver Active In-Progress Booking\nRetrieves the driver's currently assigned active trip (ACCEPTED, ARRIVED, IN_PROGRESS, or RETURN_IN_PROGRESS).\n\n- **Route:** \`GET /v1/driverBooking/active\`\n- **Saves:** Updates \`driverActiveBookingId\`.`,
      headers: driverHeaders,
      tests: saveActiveBookingIdTest,
    }),
    req({
      name: 'Mark Arrived at Pickup Location',
      method: 'POST',
      path: '/v1/driverBooking/:bookingId/arrived',
      description: `### Mark Driver Arrived at Pickup Location\nNotifies the platform and passenger that the driver has arrived at the pickup pin.\n\n- **Route:** \`POST /v1/driverBooking/:bookingId/arrived\``,
      headers: driverHeaders,
      pathVariables: [{ key: 'bookingId', value: '{{driverActiveBookingId}}' }],
      body: {},
    }),
    req({
      name: 'Start Trip with Passenger OTP (verify-otp)',
      method: 'POST',
      path: '/v1/driverBooking/:bookingId/verify-otp',
      description: `### Start Trip with Passenger OTP Verification\nValidates the passenger's 4-digit ride start OTP, transitions booking to IN_PROGRESS, and starts ride metering.\n\n- **Route:** \`POST /v1/driverBooking/:bookingId/verify-otp\``,
      headers: driverHeaders,
      pathVariables: [{ key: 'bookingId', value: '{{driverActiveBookingId}}' }],
      body: {
        rideOtp: "4812"
      },
    }),
    req({
      name: 'Start Trip (Alias /start)',
      method: 'POST',
      path: '/v1/driverBooking/:bookingId/start',
      description: `### Start Trip (Backward Compatible Alias)\nBackward compatible alias of verify-otp to transition booking to IN_PROGRESS.\n\n- **Route:** \`POST /v1/driverBooking/:bookingId/start\``,
      headers: driverHeaders,
      pathVariables: [{ key: 'bookingId', value: '{{driverActiveBookingId}}' }],
      body: {
        rideOtp: "4812"
      },
    }),
    req({
      name: 'Start Return Leg (Round-Trip Outstation)',
      method: 'POST',
      path: '/v1/driverBooking/:bookingId/start-return',
      description: `### Start Return Leg (Round-Trip Outstation Bookings)\nFor round-trip outstation journeys, transitions the ride into the return transit leg (RETURN_IN_PROGRESS).\n\n- **Route:** \`POST /v1/driverBooking/:bookingId/start-return\``,
      headers: driverHeaders,
      pathVariables: [{ key: 'bookingId', value: '{{driverActiveBookingId}}' }],
      body: {},
    }),
    req({
      name: 'Mark Passenger No-Show',
      method: 'POST',
      path: '/v1/driverBooking/:bookingId/no-show',
      description: `### Mark Passenger No-Show\nCancels a ride if the passenger fails to board within the mandated waiting window after driver arrival.\n\n- **Route:** \`POST /v1/driverBooking/:bookingId/no-show\``,
      headers: driverHeaders,
      pathVariables: [{ key: 'bookingId', value: '{{driverActiveBookingId}}' }],
      body: {},
    }),
    req({
      name: 'Complete Trip & Calculate Fare',
      method: 'POST',
      path: '/v1/driverBooking/:bookingId/complete',
      description: `### Complete Trip & Calculate Final Fare\nCompletes the trip upon reaching the destination, finalizes fare metering, releases the driver back into available fleet radar, and evaluates referral milestones.\n\n- **Route:** \`POST /v1/driverBooking/:bookingId/complete\``,
      headers: driverHeaders,
      pathVariables: [{ key: 'bookingId', value: '{{driverActiveBookingId}}' }],
      body: {},
    }),
    req({
      name: 'Confirm Cash Payment Collection',
      method: 'POST',
      path: '/v1/driverBooking/:bookingId/cash-collect',
      description: `### Confirm Cash Payment Collection\nConfirms physical cash collection from the passenger for completed cash trips, settling commission deductions.\n\n- **Route:** \`POST /v1/driverBooking/:bookingId/cash-collect\``,
      headers: driverHeaders,
      pathVariables: [{ key: 'bookingId', value: '{{driverActiveBookingId}}' }],
      body: {
        paymentTransactionId: "CASH-REC-991823"
      },
    }),
    req({
      name: 'Cancel Accepted Booking',
      method: 'POST',
      path: '/v1/driverBooking/:bookingId/cancel',
      description: `### Cancel Accepted Booking\nCancels an accepted booking with an official reason code. Immediately triggers automated redispatch to keep the customer unstranded.\n\n- **Route:** \`POST /v1/driverBooking/:bookingId/cancel\`\n- **Allowed Reasons:** \`vehicle_breakdown\`, \`emergency\`, \`passenger_denied_fare\`, \`traffic_heavy\`, \`other\``,
      headers: driverHeaders,
      pathVariables: [{ key: 'bookingId', value: '{{driverActiveBookingId}}' }],
      body: {
        reason: "vehicle_breakdown",
        note: "Flat tyre on highway."
      },
    }),
    req({
      name: 'Get Driver Trip History',
      method: 'GET',
      path: '/v1/driverBooking/history',
      description: `### Get Driver Trip History\nRetrieves a paginated list of all rides completed or cancelled by the driver.\n\n- **Route:** \`GET /v1/driverBooking/history?page=1&limit=20&status=COMPLETED\``,
      headers: driverHeaders,
      query: [
        { key: 'page', value: '1' },
        { key: 'limit', value: '20' },
        { key: 'status', value: 'COMPLETED' },
      ],
    }),
    req({
      name: 'Get Scheduled Future Trips',
      method: 'GET',
      path: '/v1/driverBooking/scheduled',
      description: `### Get Scheduled Future Trips\nRetrieves future pre-booked rides assigned to the driver.\n\n- **Route:** \`GET /v1/driverBooking/scheduled\``,
      headers: driverHeaders,
    }),
    req({
      name: 'Get Cancellation Reasons Catalog',
      method: 'GET',
      path: '/v1/driverBooking/cancellation-reasons',
      description: `### Get Driver Cancellation Reasons Catalog\nRetrieves the official merchant-configured list of allowed cancellation reasons for the driver app dropdown.\n\n- **Route:** \`GET /v1/driverBooking/cancellation-reasons\``,
      headers: driverHeaders,
    }),
    req({
      name: 'Get Driver Booking Details by ID',
      method: 'GET',
      path: '/v1/driverBooking/:bookingId',
      description: `### Get Driver Booking Details by ID\nRetrieves full booking specifications, navigation coordinates, passenger phone, and fare itemization for an assigned ride.\n\n- **Route:** \`GET /v1/driverBooking/:bookingId\``,
      headers: driverHeaders,
      pathVariables: [{ key: 'bookingId', value: '{{driverActiveBookingId}}' }],
    }),
  ],
};

// ==========================================
// 5. Driver Fleet Vehicles & Management (10 Endpoints)
// ==========================================
const vehicleFolder = {
  name: '5. Fleet Vehicles & Management',
  item: [
    req({
      name: 'Register Fleet Vehicle',
      method: 'POST',
      path: '/v1/driverVehicle/create',
      description: `### Register Fleet Vehicle\nRegisters a new motor vehicle under the driver's profile, validating vehicle category compatibility, manufacturing year limits, and unique license plate numbers.\n\n- **Route:** \`POST /v1/driverVehicle/create\`\n- **Saves:** Automatically extracts and sets \`driverVehicleId\`.`,
      headers: driverHeaders,
      body: {
        driverId: "{{driverId}}",
        vehicleCategoryId: "{{vehicleCategoryId}}",
        brandName: "Maruti Suzuki",
        modelName: "Dzire",
        vehicleNumber: "DL01AB1234",
        manufacturingYear: 2022,
        color: "White",
        isDefault: true,
        isAdsEnabled: false
      },
      tests: saveDriverVehicleIdTest,
    }),
    req({
      name: 'List All Registered Vehicles',
      method: 'GET',
      path: '/v1/driverVehicle',
      description: `### List All Registered Vehicles\nRetrieves all vehicles registered under the authenticated driver along with compliance document health summaries.\n\n- **Route:** \`GET /v1/driverVehicle\`\n- **Saves:** Sets \`driverVehicleId\` from the first vehicle in the list.`,
      headers: driverHeaders,
      tests: saveDriverVehicleIdTest,
    }),
    req({
      name: 'List Approved Vehicles',
      method: 'GET',
      path: '/v1/driverVehicle/approved',
      description: `### List Approved Vehicles\nFetches only those driver vehicles whose physical inspections and statutory documents have been approved by back-office administrators.\n\n- **Route:** \`GET /v1/driverVehicle/approved\``,
      headers: driverHeaders,
    }),
    req({
      name: 'List Pending Approval Vehicles',
      method: 'GET',
      path: '/v1/driverVehicle/pending',
      description: `### List Pending Approval Vehicles\nRetrieves driver vehicles currently awaiting admin review or statutory document verification.\n\n- **Route:** \`GET /v1/driverVehicle/pending\``,
      headers: driverHeaders,
    }),
    req({
      name: 'Get Currently Active Ride Vehicle',
      method: 'GET',
      path: '/v1/driverVehicle/active',
      description: `### Get Currently Active Ride Vehicle\nRetrieves the driver's currently selected vehicle bound to active dispatches.\n\n- **Route:** \`GET /v1/driverVehicle/active\``,
      headers: driverHeaders,
    }),
    req({
      name: 'Get Vehicle Details by ID',
      method: 'GET',
      path: '/v1/driverVehicle/:id',
      description: `### Get Vehicle Details by ID\nRetrieves detailed specifications, category parameters, and compliance status for a specific vehicle.\n\n- **Route:** \`GET /v1/driverVehicle/:id\``,
      headers: driverHeaders,
      pathVariables: [{ key: 'id', value: '{{driverVehicleId}}' }],
    }),
    req({
      name: 'Update Vehicle Details',
      method: 'PUT',
      path: '/v1/driverVehicle/:id',
      description: `### Update Vehicle Details\nModifies vehicle metadata such as model name, paint color, or advertising wrap participation.\n\n- **Route:** \`PUT /v1/driverVehicle/:id\``,
      headers: driverHeaders,
      pathVariables: [{ key: 'id', value: '{{driverVehicleId}}' }],
      body: {
        color: "Silver Metallic",
        isAdsEnabled: false
      },
    }),
    req({
      name: 'Delete Registered Vehicle',
      method: 'DELETE',
      path: '/v1/driverVehicle/:id/delete',
      description: `### Delete Registered Vehicle\nRemoves an unassigned vehicle from the driver's registered fleet.\n\n- **Route:** \`DELETE /v1/driverVehicle/:id/delete\``,
      headers: driverHeaders,
      pathVariables: [{ key: 'id', value: '{{driverVehicleId}}' }],
    }),
    req({
      name: 'Set Vehicle as Default Preference',
      method: 'PATCH',
      path: '/v1/driverVehicle/:id/default',
      description: `### Set Default Vehicle\nSwitches the driver's default vehicle preference.\n\n- **Route:** \`PATCH /v1/driverVehicle/:id/default\``,
      headers: driverHeaders,
      pathVariables: [{ key: 'id', value: '{{driverVehicleId}}' }],
    }),
    req({
      name: 'Set Active Vehicle for Ride Dispatches',
      method: 'PATCH',
      path: '/v1/driverVehicle/:id/active',
      description: `### Set Active Vehicle for Ride Dispatches\nSwitches the driver's operational active vehicle used for accepting passenger booking dispatches. Enforces statutory document compliance check.\n\n- **Route:** \`PATCH /v1/driverVehicle/:id/active\``,
      headers: driverHeaders,
      pathVariables: [{ key: 'id', value: '{{driverVehicleId}}' }],
    }),
  ],
};

// ==========================================
// 6. Vehicle Statutory Compliance Documents (7 Endpoints)
// ==========================================
const vehicleDocsFolder = {
  name: '6. Vehicle Compliance Documents',
  item: [
    req({
      name: 'Get Vehicle Document Configurations',
      method: 'GET',
      path: '/v1/driverVehicleDocument/configs',
      description: `### Get Required Vehicle Document Configs\nRetrieves the list of statutory vehicle documents mandated by tenant regulations (RC, Commercial Vehicle Insurance, Route Permit, Fitness Certificate, PUC).\n\n- **Route:** \`GET /v1/driverVehicleDocument/configs\``,
      headers: driverHeaders,
    }),
    req({
      name: 'List Vehicle Compliance Documents',
      method: 'GET',
      path: '/v1/driverVehicleDocument',
      description: `### List Vehicle Compliance Documents\nRetrieves all statutory compliance documents submitted for a specific vehicle.\n\n- **Route:** \`GET /v1/driverVehicleDocument?driverVehicleId={{driverVehicleId}}\`\n- **Saves:** Updates \`driverVehicleDocId\`.`,
      headers: driverHeaders,
      query: [{ key: 'driverVehicleId', value: '{{driverVehicleId}}' }],
      tests: saveVehicleDocIdTest,
    }),
    req({
      name: 'Get Vehicle Document Approval Summary',
      method: 'GET',
      path: '/v1/driverVehicleDocument/summary',
      description: `### Get Vehicle Document Approval Summary\nAggregates the approval health of a vehicle's compliance documents (totalRequired, approvedCount, allRequiredApproved).\n\n- **Route:** \`GET /v1/driverVehicleDocument/summary?driverVehicleId={{driverVehicleId}}\``,
      headers: driverHeaders,
      query: [{ key: 'driverVehicleId', value: '{{driverVehicleId}}' }],
    }),
    req({
      name: 'Get Vehicle Document by ID',
      method: 'GET',
      path: '/v1/driverVehicleDocument/:documentId',
      description: `### Get Vehicle Document Details by ID\nRetrieves an individual statutory document record, including administrative reviewer logs.\n\n- **Route:** \`GET /v1/driverVehicleDocument/:documentId\``,
      headers: driverHeaders,
      pathVariables: [{ key: 'documentId', value: '{{driverVehicleDocId}}' }],
    }),
    req({
      name: 'Upload / Update Vehicle Compliance Document',
      method: 'POST',
      path: '/v1/driverVehicleDocument/upsert',
      description: `### Upload or Update Vehicle Compliance Document\nUploads or edits a statutory vehicle document, triggering back-office review workflows.\n\n- **Route:** \`POST /v1/driverVehicleDocument/upsert\`\n- **Saves:** Automatically extracts \`driverVehicleDocId\`.`,
      headers: driverHeaders,
      body: {
        driverVehicleId: "{{driverVehicleId}}",
        documentConfigId: "cfg_veh_ins_02",
        documentNumber: "POL-ICICI-LOMBARD-99182",
        frontImageUrl: "https://assets.metrofleet.com/docs/insurance_policy.jpg",
        backImageUrl: null,
        expiryDate: "2027-03-20T23:59:59.000Z"
      },
      tests: saveVehicleDocIdTest,
    }),
    req({
      name: 'Get Vehicle Document Review Logs',
      method: 'GET',
      path: '/v1/driverVehicleDocument/:documentId/logs',
      description: `### Get Vehicle Document Review Logs\nRetrieves audit history of all reviewer status transitions and driver resubmissions.\n\n- **Route:** \`GET /v1/driverVehicleDocument/:documentId/logs\``,
      headers: driverHeaders,
      pathVariables: [{ key: 'documentId', value: '{{driverVehicleDocId}}' }],
    }),
    req({
      name: 'Resubmit Rejected Vehicle Document',
      method: 'POST',
      path: '/v1/driverVehicleDocument/:documentId/resubmit',
      description: `### Resubmit Rejected Vehicle Document\nRe-uploads a statutory document that was previously marked as REJECTED by administrators.\n\n- **Route:** \`POST /v1/driverVehicleDocument/:documentId/resubmit\``,
      headers: driverHeaders,
      pathVariables: [{ key: 'documentId', value: '{{driverVehicleDocId}}' }],
      body: {
        documentNumber: "RC-DL-2024-998811",
        frontImageUrl: "https://assets.metrofleet.com/docs/rc_front_new.jpg",
        backImageUrl: "https://assets.metrofleet.com/docs/rc_back_new.jpg",
        expiryDate: "2034-03-21T00:00:00.000Z"
      },
    }),
  ],
};

// ==========================================
// 7. Driver Personal KYC & Identity Documents (7 Endpoints)
// ==========================================
const kycDocsFolder = {
  name: '7. Personal KYC Documents',
  item: [
    req({
      name: 'Get Driver KYC Document Configurations',
      method: 'GET',
      path: '/v1/driverDocument/configs',
      description: `### Get Mandatory Driver KYC Document Configurations\nRetrieves the catalog of statutory personal identity documents mandated by the merchant tenant (Driving License Front/Back, Aadhaar Card, PAN Card, Police Clearance Certificate).\n\n- **Route:** \`GET /v1/driverDocument/configs\``,
      headers: driverHeaders,
    }),
    req({
      name: 'List Driver Submitted KYC Documents',
      method: 'GET',
      path: '/v1/driverDocument',
      description: `### List Driver Submitted KYC Documents\nRetrieves all statutory identity documents configured for the driver, detailing uploaded credentials, review statuses, and approval timestamps.\n\n- **Route:** \`GET /v1/driverDocument\`\n- **Saves:** Updates \`driverDocId\`.`,
      headers: driverHeaders,
      tests: saveDriverDocIdTest,
    }),
    req({
      name: 'Get Driver KYC Compliance Summary',
      method: 'GET',
      path: '/v1/driverDocument/summary',
      description: `### Get Driver KYC Compliance Summary\nDelivers the aggregate compliance status of the driver's identity verification, tracking whether the driver is legally entitled to go online.\n\n- **Route:** \`GET /v1/driverDocument/summary\``,
      headers: driverHeaders,
    }),
    req({
      name: 'Get Driver KYC Document by ID',
      method: 'GET',
      path: '/v1/driverDocument/:documentId',
      description: `### Get Driver Document Details by ID\nRetrieves the complete record of an individual identity document along with its chronological administrative review logs.\n\n- **Route:** \`GET /v1/driverDocument/:documentId\``,
      headers: driverHeaders,
      pathVariables: [{ key: 'documentId', value: '{{driverDocId}}' }],
    }),
    req({
      name: 'Upload / Update Driver KYC Document',
      method: 'POST',
      path: '/v1/driverDocument/upsert',
      description: `### Upload or Update Driver Identity Document\nUploads a new identity document or updates an existing pending/rejected document for administrative review.\n\n- **Route:** \`POST /v1/driverDocument/upsert\`\n- **Saves:** Automatically extracts \`driverDocId\`.`,
      headers: driverHeaders,
      body: {
        documentConfigId: "cfg_drv_dl_01",
        documentNumber: "DL-0420180012345",
        frontImageUrl: "https://assets.metrofleet.com/docs/dl_front.jpg",
        backImageUrl: "https://assets.metrofleet.com/docs/dl_back.jpg",
        expiryDate: "2032-08-14T00:00:00.000Z"
      },
      tests: saveDriverDocIdTest,
    }),
    req({
      name: 'Get Driver KYC Document Review Logs',
      method: 'GET',
      path: '/v1/driverDocument/:documentId/logs',
      description: `### Get Identity Document Review Logs\nRetrieves the complete chronological review history for an individual identity document.\n\n- **Route:** \`GET /v1/driverDocument/:documentId/logs\``,
      headers: driverHeaders,
      pathVariables: [{ key: 'documentId', value: '{{driverDocId}}' }],
    }),
    req({
      name: 'Resubmit Rejected KYC Document',
      method: 'POST',
      path: '/v1/driverDocument/:documentId/resubmit',
      description: `### Resubmit Rejected Identity Document\nAllows a driver to re-upload clear photographs or updated credentials for an identity document that was rejected during staff review.\n\n- **Route:** \`POST /v1/driverDocument/:documentId/resubmit\``,
      headers: driverHeaders,
      pathVariables: [{ key: 'documentId', value: '{{driverDocId}}' }],
      body: {
        documentNumber: "DL-0420180012345",
        frontImageUrl: "https://assets.metrofleet.com/docs/dl_front_clear.jpg",
        backImageUrl: "https://assets.metrofleet.com/docs/dl_back_clear.jpg",
        expiryDate: "2032-08-14T00:00:00.000Z"
      },
    }),
  ],
};

// ==========================================
// 8. Bank Details & Payout Accounts (3 Endpoints)
// ==========================================
const bankDetailsFolder = {
  name: '8. Bank Details & Payouts',
  item: [
    req({
      name: 'Get Driver Bank Details',
      method: 'GET',
      path: '/v1/driverBankDetails',
      description: `### Get Driver Bank Details\nRetrieves the authenticated driver's configured payout account credentials with automated number masking for security.\n\n- **Route:** \`GET /v1/driverBankDetails\``,
      headers: driverHeaders,
    }),
    req({
      name: 'Register / Update Bank Details & UPI',
      method: 'PUT',
      path: '/v1/driverBankDetails',
      description: `### Upsert Driver Bank Details\nCreates or updates the driver's bank account credentials and UPI payout handle for earnings settlements.\n\n- **Route:** \`PUT /v1/driverBankDetails\``,
      headers: driverHeaders,
      body: {
        accountHolderName: "Vikram Singh",
        bankName: "State Bank of India",
        accountNumber: "20489182741",
        ifsc: "SBIN0001234",
        associatedPhoneNumber: "9876543210",
        upiId: "vikram.singh@oksbi",
        isPrimary: true
      },
    }),
    req({
      name: 'Delete Driver Bank Details',
      method: 'DELETE',
      path: '/v1/driverBankDetails',
      description: `### Delete Driver Bank Details\nRemoves the driver's saved bank account and UPI details from the platform.\n\n- **Route:** \`DELETE /v1/driverBankDetails\``,
      headers: driverHeaders,
      body: {},
    }),
  ],
};

// ==========================================
// 9. Driver Finance, Wallet & Cash Remittance (8 Endpoints)
// ==========================================
const financeFolder = {
  name: '9. Finance, Wallet & Cash Remittance',
  item: [
    req({
      name: 'Get Driver Wallet Balance',
      method: 'GET',
      path: '/v1/driverFinance/wallet',
      description: `### Get Driver Wallet Balance\nRetrieves the driver's current prepaid wallet balance, ledger currency, and wallet account status.\n\n- **Route:** \`GET /v1/driverFinance/wallet\``,
      headers: driverHeaders,
    }),
    req({
      name: 'Get Wallet Transaction History',
      method: 'GET',
      path: '/v1/driverFinance/wallet/history',
      description: `### Get Wallet Transaction History Ledger\nRetrieves a chronological audit ledger of all wallet transactions (trip fare credits, platform commission debits, reward coin redemptions, and manual topups).\n\n- **Route:** \`GET /v1/driverFinance/wallet/history?page=1&limit=10&type=CREDIT\``,
      headers: driverHeaders,
      query: [
        { key: 'page', value: '1' },
        { key: 'limit', value: '10' },
        { key: 'type', value: 'CREDIT' },
      ],
    }),
    req({
      name: 'Get Reward Coins Ledger & Balance',
      method: 'GET',
      path: '/v1/driverFinance/reward/history',
      description: `### Get Reward Coins Ledger & Balance\nRetrieves the driver's current reward coins balance and transaction history (coins accrued from completed trip milestones or referral bonuses).\n\n- **Route:** \`GET /v1/driverFinance/reward/history?page=1&limit=10\``,
      headers: driverHeaders,
      query: [
        { key: 'page', value: '1' },
        { key: 'limit', value: '10' },
      ],
    }),
    req({
      name: 'Redeem Reward Coins to Wallet Cash',
      method: 'POST',
      path: '/v1/driverFinance/wallet/redeem-reward-coins',
      description: `### Redeem Reward Coins to Wallet Cash\nConverts accumulated reward coins into digital wallet cash balance based on merchant conversion rates (e.g. 100 coins = ₹50).\n\n- **Route:** \`POST /v1/driverFinance/wallet/redeem-reward-coins\``,
      headers: driverHeaders,
      body: {
        coins: 200
      },
    }),
    req({
      name: 'Get Driver Earnings Summary & KPIs',
      method: 'GET',
      path: '/v1/driverFinance/earnings/summary',
      description: `### Get Driver Earnings Summary & KPIs\nDelivers a high-level KPI dashboard of total lifetime earnings, completed trip counts, wallet balances, and latest completed rides.\n\n- **Route:** \`GET /v1/driverFinance/earnings/summary\``,
      headers: driverHeaders,
    }),
    req({
      name: 'Get Recent Trip Earnings Statement',
      method: 'GET',
      path: '/v1/driverFinance/earnings/recent',
      description: `### Get Recent Trip Earnings (Paginated)\nRetrieves a detailed paginated statement of completed rides with individual gross fares and completion timestamps.\n\n- **Route:** \`GET /v1/driverFinance/earnings/recent?page=1&limit=10\``,
      headers: driverHeaders,
      query: [
        { key: 'page', value: '1' },
        { key: 'limit', value: '10' },
      ],
    }),
    req({
      name: 'Get Cash-in-Hand Collection Summary',
      method: 'GET',
      path: '/v1/driverFinance/cash-collection/summary',
      description: `### Get Driver Cash-in-Hand Collection Summary\nTracks cumulative cash fares physically collected from riders, total remittances deposited at the merchant depot, and pending unremitted cash limits.\n\n- **Route:** \`GET /v1/driverFinance/cash-collection/summary\``,
      headers: driverHeaders,
    }),
    req({
      name: 'Get Cash Remittance Submission History',
      method: 'GET',
      path: '/v1/driverFinance/cash-collection/history',
      description: `### Get Cash Submission History Ledger\nRetrieves a paginated statement of all cash remittance deposits submitted by the driver to merchant cashiers with verification statuses (VERIFIED, PENDING, REJECTED).\n\n- **Route:** \`GET /v1/driverFinance/cash-collection/history?page=1&limit=10&status=VERIFIED\``,
      headers: driverHeaders,
      query: [
        { key: 'page', value: '1' },
        { key: 'limit', value: '10' },
        { key: 'status', value: 'VERIFIED' },
      ],
    }),
  ],
};

// ==========================================
// 10. Driver Safety, Emergency Contacts & SOS (9 Endpoints)
// ==========================================
const safetyFolder = {
  name: '10. Safety, Contacts & SOS',
  item: [
    req({
      name: 'List Trusted Emergency Contacts',
      method: 'GET',
      path: '/v1/driverSafety/contacts',
      description: `### List Trusted Emergency Contacts\nRetrieves all emergency contacts registered by the driver. Orders primary contact to the top.\n\n- **Route:** \`GET /v1/driverSafety/contacts\`\n- **Saves:** Updates \`driverContactId\`.`,
      headers: driverHeaders,
      tests: saveSafetyContactIdTest,
    }),
    req({
      name: 'Add Emergency Contact',
      method: 'POST',
      path: '/v1/driverSafety/contacts',
      description: `### Add Emergency Contact\nRegisters a new emergency contact. Automatically designates the first contact as primary.\n\n- **Route:** \`POST /v1/driverSafety/contacts\`\n- **Saves:** Automatically extracts \`driverContactId\`.`,
      headers: driverHeaders,
      body: {
        name: "Karan Singh",
        relationship: "Friend",
        countryCode: "+91",
        phoneNo: "9876543213",
        email: "karan@example.com",
        isPrimary: false
      },
      tests: saveSafetyContactIdTest,
    }),
    req({
      name: 'Update Emergency Contact',
      method: 'PUT',
      path: '/v1/driverSafety/contacts/:contactId',
      description: `### Update Emergency Contact\nModifies emergency contact details or active status.\n\n- **Route:** \`PUT /v1/driverSafety/contacts/:contactId\``,
      headers: driverHeaders,
      pathVariables: [{ key: 'contactId', value: '{{driverContactId}}' }],
      body: {
        name: "Sunita V. Singh",
        phoneNo: "9876543211",
        relationship: "Wife"
      },
    }),
    req({
      name: 'Delete Emergency Contact',
      method: 'DELETE',
      path: '/v1/driverSafety/contacts/:contactId',
      description: `### Delete Emergency Contact\nRemoves an emergency contact. Automatically rebalances primary status if the deleted contact was primary.\n\n- **Route:** \`DELETE /v1/driverSafety/contacts/:contactId\``,
      headers: driverHeaders,
      pathVariables: [{ key: 'contactId', value: '{{driverContactId}}' }],
    }),
    req({
      name: 'Set Primary Emergency Contact',
      method: 'PATCH',
      path: '/v1/driverSafety/contacts/:contactId/primary',
      description: `### Set Primary Emergency Contact\nPromotes a specific contact to be the primary recipient for automated SOS alerts.\n\n- **Route:** \`PATCH /v1/driverSafety/contacts/:contactId/primary\``,
      headers: driverHeaders,
      pathVariables: [{ key: 'contactId', value: '{{driverContactId}}' }],
    }),
    req({
      name: 'Trigger Emergency SOS Panic Alert',
      method: 'POST',
      path: '/v1/driverSafety/sos',
      description: `### Trigger Emergency SOS Panic Alert\nDispatches a high-priority emergency panic alarm, capturing live GPS coordinates, linked booking context, and alerting emergency monitoring dashboards and primary family contacts.\n\n- **Route:** \`POST /v1/driverSafety/sos\`\n- **Saves:** Automatically extracts \`driverAlertId\`.`,
      headers: driverHeaders,
      body: {
        bookingId: "{{driverActiveBookingId}}",
        alertType: "SOS",
        latitude: 28.535512,
        longitude: 77.391028,
        note: "Urgent security concern during transit."
      },
      tests: saveSafetyAlertIdTest,
    }),
    req({
      name: 'Get Active Safety Alerts',
      method: 'GET',
      path: '/v1/driverSafety/alerts',
      description: `### Get Active Safety Alerts\nRetrieves currently active, unresolved emergency incidents for the driver.\n\n- **Route:** \`GET /v1/driverSafety/alerts\``,
      headers: driverHeaders,
    }),
    req({
      name: 'Get Safety Alerts Audit History',
      method: 'GET',
      path: '/v1/driverSafety/alerts/history',
      description: `### Get Safety Alerts Audit History\nRetrieves a paginated historical log of all past SOS alarms and safety incidents triggered by the driver.\n\n- **Route:** \`GET /v1/driverSafety/alerts/history?page=1&limit=10\``,
      headers: driverHeaders,
      query: [
        { key: 'page', value: '1' },
        { key: 'limit', value: '10' },
      ],
    }),
    req({
      name: 'Get Emergency Alert Details by ID',
      method: 'GET',
      path: '/v1/driverSafety/alerts/:alertId',
      description: `### Get Emergency Alert Details by ID\nRetrieves individual emergency incident coordinates, timestamps, and dispatch notes.\n\n- **Route:** \`GET /v1/driverSafety/alerts/:alertId\``,
      headers: driverHeaders,
      pathVariables: [{ key: 'alertId', value: '{{driverAlertId}}' }],
    }),
  ],
};

// ==========================================
// 11. Driver App Settings & Destination Mode (4 Endpoints)
// ==========================================
const settingsFolder = {
  name: '11. App Settings & Destination Mode',
  item: [
    req({
      name: 'Get Driver Application Settings',
      method: 'GET',
      path: '/v1/driverSettings',
      description: `### Get Driver Application Settings\nRetrieves the driver's current preferences, including language selection, destination mode filters, and auto-dispatch options.\n\n- **Route:** \`GET /v1/driverSettings\``,
      headers: driverHeaders,
    }),
    req({
      name: 'Update Driver Settings & Destination',
      method: 'PUT',
      path: '/v1/driverSettings',
      description: `### Update Driver Settings & Preferences\nUpdates the driver's UI language, destination mode target, audio sound alerts, or back-to-back trip chain preferences.\n\n- **Route:** \`PUT /v1/driverSettings\``,
      headers: driverHeaders,
      body: {
        languageId: "lang_en_01",
        endOfDayDestination: "Indirapuram, Ghaziabad, Uttar Pradesh",
        backToBackTrips: true,
        notificationSounds: true
      },
    }),
    req({
      name: 'Clear Towards-Home Destination Mode',
      method: 'DELETE',
      path: '/v1/driverSettings/end-of-day-destination',
      description: `### Clear End-of-Day Destination\nClears the configured towards-home destination address, returning the driver to open omnidirectional radar dispatch matching.\n\n- **Route:** \`DELETE /v1/driverSettings/end-of-day-destination\``,
      headers: driverHeaders,
      body: {},
    }),
    req({
      name: 'Reset Settings to Defaults',
      method: 'POST',
      path: '/v1/driverSettings/reset',
      description: `### Reset Driver Settings to Platform Defaults\nRestores all driver application settings to platform default configurations.\n\n- **Route:** \`POST /v1/driverSettings/reset\``,
      headers: driverHeaders,
      body: {},
    }),
  ],
};

// ==========================================
// 12. Driver SaaS Subscriptions (3 Endpoints)
// ==========================================
const subscriptionFolder = {
  name: '12. SaaS Subscriptions',
  item: [
    req({
      name: 'Discover Available Driver Subscription Plans',
      method: 'GET',
      path: '/v1/driverSubscription/available',
      description: `### Discover Available Driver Subscription Plans\nFetches active SaaS subscription plans configured by the merchant tenant that match the driver's operating city and vehicle category.\n\n- **Route:** \`GET /v1/driverSubscription/available\`\n- **Saves:** Automatically extracts \`driverSubPlanId\`.`,
      headers: driverHeaders,
      tests: saveSubscriptionPlanIdTest,
    }),
    req({
      name: 'Purchase / Renew Subscription Plan',
      method: 'POST',
      path: '/v1/driverSubscription/purchase',
      description: `### Purchase / Renew Driver Subscription Plan\nPurchases or extends a driver SaaS subscription pass with automatic wallet balance deduction and applicable GST tax calculation.\n\n- **Route:** \`POST /v1/driverSubscription/purchase\`\n- **Allowed Types:** \`DAILY\`, \`WEEKLY\`, \`MONTHLY\``,
      headers: driverHeaders,
      body: {
        planId: "{{driverSubPlanId}}",
        type: "WEEKLY"
      },
    }),
    req({
      name: 'Get Currently Active Subscription',
      method: 'GET',
      path: '/v1/driverSubscription/active',
      description: `### Get Currently Active Driver Subscription\nRetrieves the driver's currently running membership pass, remaining validity, and covered plan benefits.\n\n- **Route:** \`GET /v1/driverSubscription/active\``,
      headers: driverHeaders,
    }),
  ],
};

// ==========================================
// 13. Driver Referral Program (2 Endpoints)
// ==========================================
const referralFolder = {
  name: '13. Driver Referral Program',
  item: [
    req({
      name: 'Get Driver Referral Summary',
      method: 'GET',
      path: '/v1/driverReferral',
      description: `### Get Driver Referral Summary & Conversions\nRetrieves the driver's unique referral attribution code, shareable web link, promotional social share text, invitee registration counts, and reward coins earned.\n\n- **Route:** \`GET /v1/driverReferral\``,
      headers: driverHeaders,
    }),
    req({
      name: 'Get Driver Referral Summary (Alias /summary)',
      method: 'GET',
      path: '/v1/driverReferral/summary',
      description: `### Get Driver Referral Summary (Direct Alias)\nFunctional alias for retrieving driver referral stats, conversions, and shareable attribution links.\n\n- **Route:** \`GET /v1/driverReferral/summary\``,
      headers: driverHeaders,
    }),
  ],
};

// ==========================================
// Assemble Driver Root Folder
// ==========================================
const driverRootFolder = {
  name: 'Driver',
  item: [
    authFolder,
    profileFolder,
    radarFolder,
    tripLifecycleFolder,
    vehicleFolder,
    vehicleDocsFolder,
    kycDocsFolder,
    bankDetailsFolder,
    financeFolder,
    safetyFolder,
    settingsFolder,
    subscriptionFolder,
    referralFolder,
  ],
};

// Count endpoints
function countEndpoints(folder) {
  let count = 0;
  for (const item of folder.item || []) {
    if (item.request) count++;
    if (item.item) count += countEndpoints(item);
  }
  return count;
}

const totalDriverEndpoints = countEndpoints(driverRootFolder);
console.log(`Generated complete Driver module with ${totalDriverEndpoints} endpoints across ${driverRootFolder.item.length} subfolders.`);

// Replace or append Driver folder in collection
const existingDriverIndex = collection.item.findIndex(
  (it) => it.name && it.name.trim().toLowerCase() === 'driver'
);

if (existingDriverIndex !== -1) {
  console.log(`Replacing existing Driver folder at index ${existingDriverIndex}...`);
  collection.item[existingDriverIndex] = driverRootFolder;
} else {
  console.log('Driver folder not found; appending to collection root...');
  collection.item.push(driverRootFolder);
}

// Ensure all driver collection variables are registered
const requiredDriverVariables = [
  { key: 'driverId', value: '' },
  { key: 'driverActiveBookingId', value: '' },
  { key: 'bookingRequestId', value: '' },
  { key: 'driverDocId', value: '' },
  { key: 'driverVehicleDocId', value: '' },
  { key: 'driverContactId', value: '' },
  { key: 'driverAlertId', value: '' },
  { key: 'driverSubPlanId', value: '' },
  { key: 'driverResetSessionToken', value: '' },
  { key: 'driverPasswordResetToken', value: '' },
];

if (!Array.isArray(collection.variable)) {
  collection.variable = [];
}
for (const reqVar of requiredDriverVariables) {
  if (!collection.variable.some((v) => v.key === reqVar.key)) {
    collection.variable.push(reqVar);
  }
}

// Write back to file with proper formatting
fs.writeFileSync(collectionPath, JSON.stringify(collection, null, 2) + '\n', 'utf8');
console.log(`Successfully updated Driver module in ${collectionPath}!`);
