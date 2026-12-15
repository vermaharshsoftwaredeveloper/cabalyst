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

const userHeaders = [
  { key: 'Authorization', value: 'Bearer {{userToken}}' },
  { key: 'x-merchant-id', value: '{{merchantId}}' },
];

const publicHeaders = [
  { key: 'x-merchant-id', value: '{{merchantId}}' },
];

const saveBookingIdTest = [
  'const payload = pm.response.json();',
  'const data = payload.items || payload.data || payload.item || payload;',
  'const bookingId = data?.bookingId || data?.item?.bookingId || data?.id;',
  'if (bookingId) pm.collectionVariables.set("userBookingId", bookingId);',
];

const saveUserTokenTest = [
  'const payload = pm.response.json();',
  'const data = payload.items || payload.data || payload.item || payload;',
  'const token = data?.token || data?.accessToken || data?.appToken;',
  'if (token) pm.collectionVariables.set("userToken", token);',
  'const user = data?.user || data?.account || null;',
  'if (user?.uid || user?.id) pm.collectionVariables.set("userId", user.uid || user.id);',
];

// Rebuild User Folder according to Storybook Specs
const userFolder = {
  name: 'User',
  item: [
    // ==========================================
    // 1. USER AUTH (Source: doc/storybook/module-wise/user/auth.mdx)
    // ==========================================
    {
      name: 'User Auth',
      item: [
        req({
          name: 'Firebase Phone Sign In & Registration',
          method: 'POST',
          path: '/v1/auth/phone/firebase-signin',
          headers: publicHeaders,
          body: {
            idToken: 'eyJhbGciOiJSUzI1NiIsImtpZCI6IjFhMmIzY...firebase_id_token',
            role: 'PASSENGER',
            merchantId: '{{merchantId}}',
            deviceToken: 'fcm_token_c89a0b1c2d3e4f5',
            deviceType: 'ANDROID',
            appVersion: '1.4.2',
          },
          tests: saveUserTokenTest,
          description: `
### Purpose (Storybook 1.1)
Authenticates a mobile passenger using a verified Firebase Phone OTP ID token. Automatically provisions a new passenger record if the phone number does not exist, binds the tenant context, and issues an active app session.

### Headers
- \`Content-Type: application/json\`
- \`x-merchant-id: {{merchantId}}\`

### Field Breakdown Table
| Field | Type | Required | Description |
|---|---|---|---|
| \`idToken\` | String | Yes | Valid Firebase JWT received after verifying SMS OTP |
| \`role\` | String | Yes | Must be \`PASSENGER\` |
| \`merchantId\` | String | No | Merchant UUID |
| \`deviceToken\` | String | No | FCM Token for push notifications |
| \`deviceType\` | String | No | \`ANDROID\`, \`IOS\`, \`WEB\` |
| \`appVersion\` | String | No | Client application build version |

### Response Preview (200 OK)
\`\`\`json
{
  "status": true,
  "message": "Authentication successful",
  "data": {
    "user": {
      "uid": "usr_c89123aabbcc",
      "displayId": "USR-100452",
      "phoneNo": "+919876543210",
      "userRole": "PASSENGER",
      "merchantId": "mer_491823aabbcc",
      "status": "ACTIVE"
    },
    "token": "JWT_AUTH_TOKEN"
  }
}
\`\`\`
`,
        }),
        req({
          name: 'Developer & QA Test Login (Passenger)',
          method: 'POST',
          path: '/v1/auth/phone/test-login',
          headers: publicHeaders,
          body: {
            phoneNo: '9876543210',
            role: 'PASSENGER',
            merchantId: '{{merchantId}}',
            deviceToken: 'fcm_test_device_token_001',
            deviceType: 'ANDROID',
          },
          tests: saveUserTokenTest,
          description: `
### Purpose (Storybook 1.2)
Simulates authentication for non-production environments and automated mobile app testing without invoking third-party SMS gateways.
`,
        }),
        req({
          name: 'Developer & QA Test Login (Driver)',
          method: 'POST',
          path: '/v1/auth/phone/test-login',
          headers: publicHeaders,
          body: {
            phoneNo: '9876543211',
            role: 'DRIVER',
            merchantId: '{{merchantId}}',
            deviceToken: 'fcm_test_driver_token_002',
            deviceType: 'ANDROID',
          },
          tests: [
            'const payload = pm.response.json();',
            'const data = payload.items || payload.data || payload.item || payload;',
            'const token = data?.token || data?.accessToken || data?.appToken;',
            'if (token) pm.collectionVariables.set("driverToken", token);',
          ],
          description: `
### Purpose (Storybook 1.2)
Test login for Driver role.
`,
        }),
        req({
          name: 'Email & Password Registration',
          method: 'POST',
          path: '/v1/auth/signup-email',
          headers: publicHeaders,
          body: {
            email: 'priya.sharma@example.com',
            password: 'SecurePassword@123',
            role: 'PASSENGER',
            phoneNo: '9811223344',
            fullName: 'Priya Sharma',
            firstName: 'Priya',
            lastName: 'Sharma',
            gender: 'FEMALE',
            dateOfBirth: '1996-08-15',
            referralCode: 'RAVI4821',
            merchantId: '{{merchantId}}',
            deviceToken: 'fcm_device_token_sample',
            deviceType: 'ANDROID',
            appVersion: '1.4.2',
          },
          tests: saveUserTokenTest,
          description: `
### Purpose (Storybook 2.1 & auth.helper.js)
Registers a new passenger using email address and password credentials. Automatically creates User and PassengerProfile records.

### Request Body (Complete Field Specification)
\`\`\`json
{
  "email": "priya.sharma@example.com",
  "password": "SecurePassword@123",
  "role": "PASSENGER",
  "phoneNo": "9811223344",
  "fullName": "Priya Sharma",
  "firstName": "Priya",
  "lastName": "Sharma",
  "gender": "FEMALE",
  "dateOfBirth": "1996-08-15",
  "referralCode": "RAVI4821",
  "merchantId": "{{merchantId}}",
  "deviceToken": "fcm_device_token_sample",
  "deviceType": "ANDROID",
  "appVersion": "1.4.2"
}
\`\`\`
`,
        }),
        req({
          name: 'Email & Password Sign In',
          method: 'POST',
          path: '/v1/auth/signin-email',
          headers: publicHeaders,
          body: {
            email: 'priya.sharma@example.com',
            password: 'SecurePassword@123',
            role: 'PASSENGER',
            merchantId: '{{merchantId}}',
            deviceToken: 'fcm_device_token_sample',
            deviceType: 'ANDROID',
            appVersion: '1.4.2',
          },
          tests: saveUserTokenTest,
          description: `
### Purpose (Storybook 2.3 & auth.helper.js)
Authenticates an existing passenger using email and password.

### Request Body
\`\`\`json
{
  "email": "priya.sharma@example.com",
  "password": "SecurePassword@123",
  "role": "PASSENGER",
  "merchantId": "{{merchantId}}",
  "deviceToken": "fcm_device_token_sample",
  "deviceType": "ANDROID",
  "appVersion": "1.4.2"
}
\`\`\`
`,
        }),
        req({
          name: 'Verify Email Registration OTP',
          method: 'POST',
          path: '/v1/auth/verify-email-otp',
          headers: publicHeaders,
          body: {
            email: 'priya.sharma@example.com',
            otp: '481920',
            password: 'SecurePassword@123',
            phoneNo: '9811223344',
            role: 'PASSENGER',
            referralCode: 'RAVI4821',
            merchantId: '{{merchantId}}',
            deviceToken: 'fcm_device_token_sample',
            deviceType: 'ANDROID',
            appVersion: '1.4.2',
          },
          tests: saveUserTokenTest,
          description: `
### Purpose (Storybook 2.2 & auth.helper.js)
Verifies the 6-digit email OTP pin to activate the passenger profile.

### Request Body
\`\`\`json
{
  "email": "priya.sharma@example.com",
  "otp": "481920",
  "password": "SecurePassword@123",
  "phoneNo": "9811223344",
  "role": "PASSENGER",
  "referralCode": "RAVI4821",
  "merchantId": "{{merchantId}}",
  "deviceToken": "fcm_device_token_sample",
  "deviceType": "ANDROID",
  "appVersion": "1.4.2"
}
\`\`\`
`,
        }),
        req({
          name: 'Social OAuth Login (Google/Apple)',
          method: 'POST',
          path: '/v1/auth/social',
          headers: publicHeaders,
          body: {
            idToken: 'FIREBASE_ID_TOKEN',
            provider: 'GOOGLE',
            role: 'PASSENGER',
            merchantId: '{{merchantId}}',
            deviceToken: 'fcm_device_token_sample',
            deviceType: 'ANDROID',
            appVersion: '1.4.2',
          },
          tests: saveUserTokenTest,
          description: `
### Purpose (Storybook 3.1 & auth.helper.js)
Exchanges a verified Google or Apple identity token for an application JWT session.
`,
        }),
        req({
          name: 'Request Password Reset Link',
          method: 'POST',
          path: '/v1/auth/forgot/password/link',
          headers: publicHeaders,
          body: {
            email: 'passenger@rideswift.com',
          },
          description: `
### Purpose (Storybook 4.1)
Dispatches a secure web magic link to the user's email for self-service password recovery.
`,
        }),
        req({
          name: 'Verify Password Reset Token',
          method: 'POST',
          path: '/v1/auth/forgot/password/verify-token',
          headers: publicHeaders,
          body: {
            token: 'RESET_TOKEN_HERE',
          },
          description: `
### Purpose (Storybook 4.2)
Validates that the password reset token is active and not expired.
`,
        }),
        req({
          name: 'Reset Password with Token',
          method: 'POST',
          path: '/v1/auth/forgot/password',
          headers: publicHeaders,
          body: {
            token: 'RESET_TOKEN_HERE',
            newPassword: 'RideSwift@123',
            confirmPassword: 'RideSwift@123',
          },
          description: `
### Purpose (Storybook 4.3)
Sets a new account password.
`,
        }),
        req({
          name: 'User Sign Out',
          method: 'POST',
          path: '/v1/auth/signout',
          headers: userHeaders,
          description: `
### Purpose (Storybook 5.1)
Invalidates active app session token.
`,
        }),
      ],
    },

    // ==========================================
    // 2. PASSENGER PROFILE, REWARDS & WALLET (Source: profile.mdx & wallet.mdx)
    // ==========================================
    {
      name: 'Passenger Profile & Account',
      item: [
        req({
          name: 'Passenger KYC Onboarding',
          method: 'POST',
          path: '/v1/passenger/onboard',
          headers: userHeaders,
          body: {
            firstName: 'Aditi',
            lastName: 'Rao',
            gender: 'FEMALE',
            email: 'aditi.rao@example.com',
            profilePic: 'https://assets.metrofleet.com/passengers/aditi.jpg',
            cityId: '{{cityId}}',
            referredByCode: 'SUMIT4812',
          },
          tests: [
            'const payload = pm.response.json();',
            'const data = payload.data || payload;',
            'if (data?.passengerId || data?.id) pm.collectionVariables.set("passengerId", data.passengerId || data.id);',
          ],
          description: `
### Purpose (Storybook 1.1)
Initializes passenger KYC identity immediately following initial phone or email authentication. Accepts personal information, city location, and optional referral attribution.

### Request Body (Exact Storybook Spec)
\`\`\`json
{
  "firstName": "Aditi",
  "lastName": "Rao",
  "gender": "FEMALE",
  "email": "aditi.rao@example.com",
  "profilePic": "https://assets.metrofleet.com/passengers/aditi.jpg",
  "cityId": "city_delhi_01",
  "referredByCode": "SUMIT4812"
}
\`\`\`
`,
        }),
        req({
          name: 'Get Passenger Full Profile',
          method: 'GET',
          path: '/v1/passenger/profile',
          headers: userHeaders,
          description: `
### Purpose (Storybook 1.2)
Delivers comprehensive passenger dashboard state, trip history metrics, ratings, wallet balances, and tenant access rules.
`,
        }),
        req({
          name: 'Update Passenger Profile',
          method: 'PUT',
          path: '/v1/passenger/profile/update',
          headers: userHeaders,
          body: {
            fullName: 'Aditi Sharma Rao',
            firstName: 'Aditi',
            lastName: 'Sharma Rao',
            email: 'aditi.sharma@example.com',
            phoneNo: '9876543210',
            countryCode: '+91',
            gender: 'FEMALE',
            dateOfBirth: '1996-08-15',
            profilePic: 'https://assets.metrofleet.com/passengers/aditi-new.jpg',
            cityId: '{{cityId}}',
            stateId: '{{stateId}}',
          },
          description: `
### Purpose (Storybook 1.3 & passenger.helper.js)
Updates passenger personal profile coordinates, contact details, and location preferences within an atomic transaction.

### Request Body (Complete Field Specification)
\`\`\`json
{
  "fullName": "Aditi Sharma Rao",
  "firstName": "Aditi",
  "lastName": "Sharma Rao",
  "email": "aditi.sharma@example.com",
  "phoneNo": "9876543210",
  "countryCode": "+91",
  "gender": "FEMALE",
  "dateOfBirth": "1996-08-15",
  "profilePic": "https://assets.metrofleet.com/passengers/aditi-new.jpg",
  "cityId": "{{cityId}}",
  "stateId": "{{stateId}}"
}
\`\`\`
`,
        }),
        req({
          name: 'Get Passenger Referral Summary',
          method: 'GET',
          path: '/v1/passenger/referral',
          headers: userHeaders,
          description: `
### Purpose (Storybook 1.4)
Fetches passenger referral metrics, tracking total invitees, bonus reward points earned, and the passenger's unique shareable code.
`,
        }),
        req({
          name: 'Register FCM Push Token',
          method: 'POST',
          path: '/v1/profile/fcm-token',
          headers: userHeaders,
          body: {
            fcmToken: 'eK3_token_819230a1b2c3d4e5f6g7h8i9j0k1l2m3n4',
          },
          description: `
### Purpose (Storybook 2.1)
Binds a Firebase Cloud Messaging device token to the passenger's active session for trip status push notifications and driver arrival alerts.

### Request Body (Exact Storybook Spec)
\`\`\`json
{
  "fcmToken": "eK3_token_819230a1b2c3d4e5f6g7h8i9j0k1l2m3n4"
}
\`\`\`
`,
        }),
        req({
          name: 'Get Wallet Balance',
          method: 'GET',
          path: '/v1/passenger/wallet',
          headers: userHeaders,
          description: `
### Purpose (Wallet Storybook 1)
Retrieves the current available digital wallet balance for the authenticated passenger.
`,
        }),
        req({
          name: 'Get Wallet Transaction History',
          method: 'GET',
          path: '/v1/passenger/wallet/history',
          headers: userHeaders,
          query: [
            { key: 'page', value: '1' },
            { key: 'limit', value: '10' },
            { key: 'type', value: 'DEBIT' },
            { key: 'status', value: 'COMPLETED' },
            { key: 'referenceType', value: 'BOOKING' },
            { key: 'fromDate', value: '2026-09-01' },
            { key: 'toDate', value: '2026-09-30' },
            { key: 'search', value: '' },
          ],
          description: `
### Purpose (Wallet Storybook 2)
Returns all chronological debits, top-ups, promotional credits, and ride fare payments associated with the passenger's wallet.
`,
        }),
        req({
          name: 'Passenger Rewards Dashboard',
          method: 'GET',
          path: '/v1/passenger/rewards',
          headers: userHeaders,
          description: `
### Purpose
Fetches passenger reward coins balance, current tier, and active promotional reward milestones.
`,
        }),
        req({
          name: 'Passenger Rewards History',
          method: 'GET',
          path: '/v1/passenger/rewards/history',
          headers: userHeaders,
          query: [
            { key: 'page', value: '1' },
            { key: 'limit', value: '10' },
          ],
          description: `
### Purpose
Returns coin credit and debit ledger with transaction references.
`,
        }),
        req({
          name: 'Get Passenger Settings',
          method: 'GET',
          path: '/v1/passenger/settings',
          headers: userHeaders,
          description: `
### Purpose (Storybook Profile 4.1)
Retrieves passenger settings preferences.
`,
        }),
        req({
          name: 'Update Passenger Settings',
          method: 'PUT',
          path: '/v1/passenger/settings',
          headers: userHeaders,
          body: {
            pushNotifications: true,
            rideStatusAlerts: true,
            promotionalNotifications: false,
            darkMode: true,
            language: 'ENGLISH',
          },
          description: `
### Purpose (Storybook Profile 4.2 & UserSetting model)
Updates user app preferences (push alerts, ride status, promotions, dark mode, language).

### Request Body
\`\`\`json
{
  "pushNotifications": true,
  "rideStatusAlerts": true,
  "promotionalNotifications": false,
  "darkMode": true,
  "language": "ENGLISH"
}
\`\`\`
`,
        }),
        req({
          name: 'Passenger FAQs',
          method: 'GET',
          path: '/v1/passenger/faqs',
          headers: userHeaders,
          description: `
### Purpose
Fetches published FAQs and help center categories configured by the merchant.
`,
        }),
        req({
          name: 'Request Account Deletion (30-day Grace Period)',
          method: 'DELETE',
          path: '/v1/passenger/account/delete',
          headers: userHeaders,
          description: `
### Purpose (Storybook 3.1)
Initiates self-service GDPR/DPDP account deletion. Marks user status as \`DELETED\` with a **30-day grace period**.

### Business Logic
- The account is immediately deactivated and logged out.
- The user has exactly 30 days to recover their account via \`PUT /v1/passenger/account/recover\`.
- After 30 days, personal data is permanently scrubbed while financial audit logs are archived.
`,
        }),
        req({
          name: 'Recover Account',
          method: 'PUT',
          path: '/v1/passenger/account/recover',
          headers: userHeaders,
          description: `
### Purpose (Storybook 3.2)
Restores an account that was requested for deletion within the 30-day grace window.
`,
        }),
      ],
    },

    // ==========================================
    // 3. UNIFIED BOOKING ENGINE (Source: doc/storybook/module-wise/user/booking.mdx)
    // ==========================================
    {
      name: 'Unified Booking',
      item: [
        // --- 01. Discovery, Cab Proximity & Fare Search APIs ---
        {
          name: '01. Discovery, Cab Proximity & Fare Search',
          item: [
            req({
              name: 'Available Services Discovery',
              method: 'POST',
              path: '/v1/booking/available-cabs',
              headers: publicHeaders,
              body: {
                latitude: 28.5355,
                longitude: 77.3910,
              },
              description: `
### Purpose (Storybook 1.1)
Performs geospatial reverse geocoding on passenger coordinates to detect city/state boundaries and returns active transportation services permitted in that region.

### Request Body (Exact Storybook Spec)
\`\`\`json
{
  "latitude": 28.5355,
  "longitude": 77.3910
}
\`\`\`
`,
            }),
            req({
              name: 'Nearby Drivers Proximity Radar',
              method: 'POST',
              path: '/v1/booking/nearby-drivers',
              headers: publicHeaders,
              body: {
                latitude: 28.5355,
                longitude: 77.3910,
                searchRadiusKm: 2,
              },
              description: `
### Purpose (Storybook 1.2)
Retrieves active, approved, and available driver locations within a radial proximity zone (default: 1 km, expandable) for rendering live car icons on the passenger's home map.

### Request Body (Exact Storybook Spec)
\`\`\`json
{
  "latitude": 28.5355,
  "longitude": 77.3910,
  "searchRadiusKm": 2
}
\`\`\`
`,
            }),
            req({
              name: 'Rental Packages Lookup',
              method: 'GET',
              path: '/v1/booking/rental-packages',
              headers: publicHeaders,
              query: [
                { key: 'cityId', value: '{{cityId}}' },
              ],
              tests: [
                'const payload = pm.response.json();',
                'const data = payload.items || payload.data || payload;',
                'const pkg = Array.isArray(data) ? data[0] : data?.packages?.[0];',
                'const packageId = pkg?.id || pkg?.packageId;',
                'if (packageId) pm.collectionVariables.set("packageId", packageId);',
              ],
              description: `
### Purpose (Storybook 1.3)
Fetches pre-configured hourly and kilometer rental packages defined by the merchant for flexible multi-stop hourly charters.
`,
            }),
            req({
              name: 'Promo Code Validation',
              method: 'POST',
              path: '/v1/booking/validate-promo',
              headers: userHeaders,
              body: {
                promoCode: 'WELCOME50',
                bookingType: 'LOCAL_RIDE',
                fare: 350.00,
                vehicleCategoryId: '{{vehicleCategoryId}}',
              },
              description: `
### Purpose (Storybook 1.4)
Validates coupon applicability against passenger ride parameters, verifying minimum fare thresholds, category restrictions, and usage limits before trip dispatch.

### Request Body (Exact Storybook Spec)
\`\`\`json
{
  "promoCode": "WELCOME50",
  "bookingType": "LOCAL_RIDE",
  "fare": 350.00,
  "vehicleCategoryId": "cat_sedan_01"
}
\`\`\`
`,
            }),
          ],
        },

        // --- 02. Search Ride & Fare Estimates (All 5 Variants) ---
        {
          name: '02. Search Ride & Fare Estimates (All 5 Variants)',
          item: [
            req({
              name: 'Variant 2.1: Local Taxi Fare Search (LOCAL_RIDE)',
              method: 'POST',
              path: '/v1/booking/search-ride',
              headers: publicHeaders,
              body: {
                common: {
                  bookingType: 'LOCAL_RIDE',
                  bookingMode: 'BOOK_NOW',
                  pickupLocation: {
                    latitude: 28.5355,
                    longitude: 77.3910,
                    address: 'Sector 62, Noida, Uttar Pradesh',
                  },
                  dropLocation: {
                    latitude: 28.6139,
                    longitude: 77.2090,
                    address: 'Connaught Place, New Delhi',
                  },
                  tripSource: 'APP',
                  promoCode: 'WELCOME50',
                },
                serviceDetails: {},
              },
              description: `
### Purpose (Storybook 2.1)
Calculates driving distance, road travel duration, and category-wise dynamic fare estimates for Local Taxi rides.

### Request Body (Exact Storybook Spec)
\`\`\`json
{
  "common": {
    "bookingType": "LOCAL_RIDE",
    "bookingMode": "BOOK_NOW",
    "pickupLocation": {
      "latitude": 28.5355,
      "longitude": 77.3910,
      "address": "Sector 62, Noida, Uttar Pradesh"
    },
    "dropLocation": {
      "latitude": 28.6139,
      "longitude": 77.2090,
      "address": "Connaught Place, New Delhi"
    },
    "tripSource": "APP",
    "promoCode": "WELCOME50"
  },
  "serviceDetails": {}
}
\`\`\`
`,
            }),
            req({
              name: 'Variant 2.2: Hourly Rental Fare Search (RENTAL)',
              method: 'POST',
              path: '/v1/booking/search-ride',
              headers: publicHeaders,
              body: {
                common: {
                  bookingType: 'RENTAL',
                  bookingMode: 'BOOK_NOW',
                  pickupLocation: {
                    latitude: 28.5355,
                    longitude: 77.3910,
                    address: 'Sector 62, Noida, Uttar Pradesh',
                  },
                  tripSource: 'APP',
                },
                serviceDetails: {
                  packageId: '{{packageId}}',
                  hours: 2,
                  kms: 20,
                },
              },
              description: `
### Purpose (Storybook 2.2)
Calculates hourly rental package fares.

### Request Body (Exact Storybook Spec)
\`\`\`json
{
  "common": {
    "bookingType": "RENTAL",
    "bookingMode": "BOOK_NOW",
    "pickupLocation": {
      "latitude": 28.5355,
      "longitude": 77.3910,
      "address": "Sector 62, Noida, Uttar Pradesh"
    },
    "tripSource": "APP"
  },
  "serviceDetails": {
    "packageId": "pkg_2hr_20km",
    "hours": 2,
    "kms": 20
  }
}
\`\`\`
`,
            }),
            req({
              name: 'Variant 2.3: Outstation Round-Trip Fare Search (OUTSTATION)',
              method: 'POST',
              path: '/v1/booking/search-ride',
              headers: publicHeaders,
              body: {
                common: {
                  bookingType: 'OUTSTATION',
                  bookingMode: 'SCHEDULE',
                  scheduledAt: '2026-03-25T06:00:00.000Z',
                  pickupLocation: {
                    latitude: 28.5355,
                    longitude: 77.3910,
                    address: 'Sector 62, Noida, UP',
                  },
                  dropLocation: {
                    latitude: 27.1767,
                    longitude: 78.0081,
                    address: 'Taj Mahal, Agra, UP',
                  },
                  tripSource: 'APP',
                },
                serviceDetails: {
                  tripMode: 'ROUND_TRIP',
                  daysCount: 2,
                },
              },
              description: `
### Purpose (Storybook 2.3)
Calculates intercity outstation fare estimates including driver daily allowance and night charges.

### Request Body (Exact Storybook Spec)
\`\`\`json
{
  "common": {
    "bookingType": "OUTSTATION",
    "bookingMode": "SCHEDULE",
    "scheduledAt": "2026-03-25T06:00:00.000Z",
    "pickupLocation": {
      "latitude": 28.5355,
      "longitude": 77.3910,
      "address": "Sector 62, Noida, UP"
    },
    "dropLocation": {
      "latitude": 27.1767,
      "longitude": 78.0081,
      "address": "Taj Mahal, Agra, UP"
    },
    "tripSource": "APP"
  },
  "serviceDetails": {
    "tripMode": "ROUND_TRIP",
    "daysCount": 2
  }
}
\`\`\`
`,
            }),
            req({
              name: 'Variant 2.4: Airport Terminal Transfer Fare Search (AIRPORT)',
              method: 'POST',
              path: '/v1/booking/search-ride',
              headers: publicHeaders,
              body: {
                common: {
                  bookingType: 'AIRPORT',
                  bookingMode: 'BOOK_NOW',
                  pickupLocation: {
                    latitude: 28.5355,
                    longitude: 77.3910,
                    address: 'Sector 62, Noida, UP',
                  },
                  dropLocation: {
                    latitude: 28.5562,
                    longitude: 77.1000,
                    address: 'IGI Airport Terminal 3, New Delhi',
                  },
                  tripSource: 'APP',
                },
                serviceDetails: {
                  tripType: 'DROP_TO_AIRPORT',
                },
              },
              description: `
### Purpose (Storybook 2.4)
Calculates airport fixed and distance pricing including airport toll & parking surcharge.

### Request Body (Exact Storybook Spec)
\`\`\`json
{
  "common": {
    "bookingType": "AIRPORT",
    "bookingMode": "BOOK_NOW",
    "pickupLocation": {
      "latitude": 28.5355,
      "longitude": 77.3910,
      "address": "Sector 62, Noida, UP"
    },
    "dropLocation": {
      "latitude": 28.5562,
      "longitude": 77.1000,
      "address": "IGI Airport Terminal 3, New Delhi"
    },
    "tripSource": "APP"
  },
  "serviceDetails": {
    "tripType": "DROP_TO_AIRPORT"
  }
}
\`\`\`
`,
            }),
            req({
              name: 'Variant 2.5: Parcel Courier Delivery Fare Search (PARCEL)',
              method: 'POST',
              path: '/v1/booking/search-ride',
              headers: publicHeaders,
              body: {
                common: {
                  bookingType: 'PARCEL',
                  bookingMode: 'BOOK_NOW',
                  pickupLocation: {
                    latitude: 28.5355,
                    longitude: 77.3910,
                    address: 'Sector 62, Noida, UP',
                  },
                  dropLocation: {
                    latitude: 28.5700,
                    longitude: 77.3200,
                    address: 'Sector 18, Noida, UP',
                  },
                  tripSource: 'APP',
                },
                serviceDetails: {
                  parcelType: 'DOCUMENTS',
                  weightKg: 2.5,
                },
              },
              description: `
### Purpose (Storybook 2.5)
Calculates courier & parcel delivery fare based on weight tier and distance.

### Request Body (Exact Storybook Spec)
\`\`\`json
{
  "common": {
    "bookingType": "PARCEL",
    "bookingMode": "BOOK_NOW",
    "pickupLocation": {
      "latitude": 28.5355,
      "longitude": 77.3910,
      "address": "Sector 62, Noida, UP"
    },
    "dropLocation": {
      "latitude": 28.5700,
      "longitude": 77.3200,
      "address": "Sector 18, Noida, UP"
    },
    "tripSource": "APP"
  },
  "serviceDetails": {
    "parcelType": "DOCUMENTS",
    "weightKg": 2.5
  }
}
\`\`\`
`,
            }),
          ],
        },

        // --- 03. Create Booking APIs (All 5 Variants Exhaustively Documented) ---
        {
          name: '03. Create Booking (All 5 Variants)',
          item: [
            req({
              name: 'Variant 3.1: Local Taxi Trip Booking (LOCAL_RIDE)',
              method: 'POST',
              path: '/v1/booking/create',
              headers: userHeaders,
              body: {
                common: {
                  bookingType: 'LOCAL_RIDE',
                  bookingMode: 'BOOK_NOW',
                  vehicleCategoryId: '{{vehicleCategoryId}}',
                  pickupLocation: {
                    latitude: 28.5355,
                    longitude: 77.3910,
                    address: 'Sector 62, Noida, Uttar Pradesh',
                  },
                  dropLocation: {
                    latitude: 28.6139,
                    longitude: 77.2090,
                    address: 'Connaught Place, New Delhi',
                  },
                  paymentMethod: 'CASH',
                  tripSource: 'APP',
                  fare: 370.00,
                  tipAmount: 20.00,
                  bookedFor: 'SELF',
                  promoCode: 'WELCOME50',
                },
                serviceDetails: {},
              },
              tests: saveBookingIdTest,
              description: `
### Purpose (Storybook 3.1)
Creates an on-demand Point-to-Point Local Cab Booking. Dispatches booking requests to closest eligible drivers.

### Request Body (Exact Storybook Spec)
\`\`\`json
{
  "common": {
    "bookingType": "LOCAL_RIDE",
    "bookingMode": "BOOK_NOW",
    "vehicleCategoryId": "cat_sedan_01",
    "pickupLocation": {
      "latitude": 28.5355,
      "longitude": 77.3910,
      "address": "Sector 62, Noida, Uttar Pradesh"
    },
    "dropLocation": {
      "latitude": 28.6139,
      "longitude": 77.2090,
      "address": "Connaught Place, New Delhi"
    },
    "paymentMethod": "CASH",
    "tripSource": "APP",
    "fare": 370.00,
    "tipAmount": 20.00,
    "bookedFor": "SELF",
    "promoCode": "WELCOME50"
  },
  "serviceDetails": {}
}
\`\`\`
`,
            }),
            req({
              name: 'Variant 3.2: Hourly Rental Trip Booking (RENTAL)',
              method: 'POST',
              path: '/v1/booking/create',
              headers: userHeaders,
              body: {
                common: {
                  bookingType: 'RENTAL',
                  bookingMode: 'BOOK_NOW',
                  vehicleCategoryId: '{{vehicleCategoryId}}',
                  pickupLocation: {
                    latitude: 28.5355,
                    longitude: 77.3910,
                    address: 'Sector 62, Noida, Uttar Pradesh',
                  },
                  paymentMethod: 'ONLINE',
                  advanceAmount: 200.00,
                  advancePaymentMethod: 'ONLINE',
                  advancePaymentStatus: 'PAID',
                  fare: 650.00,
                  tripSource: 'APP',
                },
                serviceDetails: {
                  packageId: '{{packageId}}',
                  packageHours: 2,
                  packageKms: 20,
                },
              },
              tests: saveBookingIdTest,
              description: `
### Purpose (Storybook 3.2)
Creates an Hourly Rental Cab Booking.

### Request Body (Exact Storybook Spec)
\`\`\`json
{
  "common": {
    "bookingType": "RENTAL",
    "bookingMode": "BOOK_NOW",
    "vehicleCategoryId": "cat_sedan_01",
    "pickupLocation": {
      "latitude": 28.5355,
      "longitude": 77.3910,
      "address": "Sector 62, Noida, Uttar Pradesh"
    },
    "paymentMethod": "ONLINE",
    "advanceAmount": 200.00,
    "advancePaymentMethod": "ONLINE",
    "advancePaymentStatus": "PAID",
    "fare": 650.00,
    "tripSource": "APP"
  },
  "serviceDetails": {
    "packageId": "pkg_2hr_20km",
    "packageHours": 2,
    "packageKms": 20
  }
}
\`\`\`
`,
            }),
            req({
              name: 'Variant 3.3: Outstation Round-Trip Booking (OUTSTATION)',
              method: 'POST',
              path: '/v1/booking/create',
              headers: userHeaders,
              body: {
                common: {
                  bookingType: 'OUTSTATION',
                  bookingMode: 'SCHEDULE',
                  scheduledAt: '2026-03-25T06:00:00.000Z',
                  vehicleCategoryId: '{{vehicleCategoryId}}',
                  pickupLocation: {
                    latitude: 28.5355,
                    longitude: 77.3910,
                    address: 'Sector 62, Noida, UP',
                  },
                  dropLocation: {
                    latitude: 27.1767,
                    longitude: 78.0081,
                    address: 'Taj Mahal, Agra, UP',
                  },
                  paymentMethod: 'ONLINE',
                  advanceAmount: 1500.00,
                  advancePaymentMethod: 'ONLINE',
                  advancePaymentStatus: 'PAID',
                  fare: 6800.00,
                  tripSource: 'APP',
                },
                serviceDetails: {
                  tripMode: 'ROUND_TRIP',
                  departureDate: '2026-03-25T06:00:00.000Z',
                  returnDate: '2026-03-26T20:00:00.000Z',
                  daysCount: 2,
                },
              },
              tests: saveBookingIdTest,
              description: `
### Purpose (Storybook 3.3)
Creates an Outstation intercity trip booking with scheduled departure and advance payment.

### Request Body (Exact Storybook Spec)
\`\`\`json
{
  "common": {
    "bookingType": "OUTSTATION",
    "bookingMode": "SCHEDULE",
    "scheduledAt": "2026-03-25T06:00:00.000Z",
    "vehicleCategoryId": "cat_suv_01",
    "pickupLocation": {
      "latitude": 28.5355,
      "longitude": 77.3910,
      "address": "Sector 62, Noida, UP"
    },
    "dropLocation": {
      "latitude": 27.1767,
      "longitude": 78.0081,
      "address": "Taj Mahal, Agra, UP"
    },
    "paymentMethod": "ONLINE",
    "advanceAmount": 1500.00,
    "advancePaymentMethod": "ONLINE",
    "advancePaymentStatus": "PAID",
    "fare": 6800.00,
    "tripSource": "APP"
  },
  "serviceDetails": {
    "tripMode": "ROUND_TRIP",
    "departureDate": "2026-03-25T06:00:00.000Z",
    "returnDate": "2026-03-26T20:00:00.000Z",
    "daysCount": 2
  }
}
\`\`\`
`,
            }),
            req({
              name: 'Variant 3.4: Airport Terminal Transfer Booking (AIRPORT)',
              method: 'POST',
              path: '/v1/booking/create',
              headers: userHeaders,
              body: {
                common: {
                  bookingType: 'AIRPORT',
                  bookingMode: 'BOOK_NOW',
                  vehicleCategoryId: '{{vehicleCategoryId}}',
                  pickupLocation: {
                    latitude: 28.5355,
                    longitude: 77.3910,
                    address: 'Sector 62, Noida, UP',
                  },
                  dropLocation: {
                    latitude: 28.5562,
                    longitude: 77.1000,
                    address: 'IGI Airport Terminal 3, New Delhi',
                  },
                  paymentMethod: 'ONLINE',
                  advanceAmount: 250.00,
                  advancePaymentMethod: 'ONLINE',
                  advancePaymentStatus: 'PAID',
                  fare: 850.00,
                  tripSource: 'APP',
                },
                serviceDetails: {
                  tripType: 'DROP_TO_AIRPORT',
                  flightNumber: '6E-204',
                  terminal: 'T3',
                },
              },
              tests: saveBookingIdTest,
              description: `
### Purpose (Storybook 3.4)
Creates an Airport transfer booking (Airport Drop or Airport Pickup).

### Request Body (Exact Storybook Spec)
\`\`\`json
{
  "common": {
    "bookingType": "AIRPORT",
    "bookingMode": "BOOK_NOW",
    "vehicleCategoryId": "cat_sedan_01",
    "pickupLocation": {
      "latitude": 28.5355,
      "longitude": 77.3910,
      "address": "Sector 62, Noida, UP"
    },
    "dropLocation": {
      "latitude": 28.5562,
      "longitude": 77.1000,
      "address": "IGI Airport Terminal 3, New Delhi"
    },
    "paymentMethod": "ONLINE",
    "advanceAmount": 250.00,
    "advancePaymentMethod": "ONLINE",
    "advancePaymentStatus": "PAID",
    "fare": 850.00,
    "tripSource": "APP"
  },
  "serviceDetails": {
    "tripType": "DROP_TO_AIRPORT",
    "flightNumber": "6E-204",
    "terminal": "T3"
  }
}
\`\`\`
`,
            }),
            req({
              name: 'Variant 3.5: Parcel Courier Delivery Booking (PARCEL)',
              method: 'POST',
              path: '/v1/booking/create',
              headers: userHeaders,
              body: {
                common: {
                  bookingType: 'PARCEL',
                  bookingMode: 'BOOK_NOW',
                  vehicleCategoryId: '{{vehicleCategoryId}}',
                  pickupLocation: {
                    latitude: 28.5355,
                    longitude: 77.3910,
                    address: 'Sector 62, Noida, UP',
                  },
                  dropLocation: {
                    latitude: 28.5700,
                    longitude: 77.3200,
                    address: 'Sector 18, Noida, UP',
                  },
                  paymentMethod: 'CASH',
                  fare: 95.00,
                  tripSource: 'APP',
                },
                serviceDetails: {
                  senderName: 'Aditi Rao',
                  senderPhone: '9876543210',
                  receiverName: 'Mohit Gupta',
                  receiverPhone: '9811445566',
                  parcelType: 'DOCUMENTS',
                  weightKg: 2.5,
                  instructions: 'Leave at front desk reception',
                },
              },
              tests: saveBookingIdTest,
              description: `
### Purpose (Storybook 3.5)
Creates a Courier / Package Delivery booking.

### Request Body (Exact Storybook Spec)
\`\`\`json
{
  "common": {
    "bookingType": "PARCEL",
    "bookingMode": "BOOK_NOW",
    "vehicleCategoryId": "cat_bike_01",
    "pickupLocation": {
      "latitude": 28.5355,
      "longitude": 77.3910,
      "address": "Sector 62, Noida, UP"
    },
    "dropLocation": {
      "latitude": 28.5700,
      "longitude": 77.3200,
      "address": "Sector 18, Noida, UP"
    },
    "paymentMethod": "CASH",
    "fare": 95.00,
    "tripSource": "APP"
  },
  "serviceDetails": {
    "senderName": "Aditi Rao",
    "senderPhone": "9876543210",
    "receiverName": "Mohit Gupta",
    "receiverPhone": "9811445566",
    "parcelType": "DOCUMENTS",
    "weightKg": 2.5,
    "instructions": "Leave at front desk reception"
  }
}
\`\`\`
`,
            }),
          ],
        },

        // --- 04. Web Booking & Direct Portal APIs ---
        {
          name: '04. Web Booking & Direct Portal',
          item: [
            req({
              name: 'Create Web Portal Booking',
              method: 'POST',
              path: '/v1/booking/web/create',
              headers: userHeaders,
              body: {
                common: {
                  bookingType: 'AIRPORT',
                  vehicleCategoryId: '{{vehicleCategoryId}}',
                  pickupLocation: {
                    latitude: 28.5355,
                    longitude: 77.3910,
                    address: 'Sector 62, Noida, UP',
                  },
                  dropLocation: {
                    latitude: 28.5562,
                    longitude: 77.1000,
                    address: 'IGI Airport Terminal 3, New Delhi',
                  },
                  paymentMethod: 'ONLINE',
                  tripSource: 'WEB',
                },
                contactDetails: {
                  fullName: 'Rajeev Sengupta',
                  phone: '9811224466',
                  email: 'rajeev.s@example.com',
                  completeAddress: 'Flat 402, Lotus Boulevard, Sector 100, Noida',
                },
                serviceDetails: {
                  tripType: 'DROP_TO_AIRPORT',
                  flightNumber: 'AI-102',
                },
              },
              tests: saveBookingIdTest,
              description: `
### Purpose (Storybook 4.1)
Dedicated web booking endpoint supporting direct booking creation for \`RENTAL\`, \`OUTSTATION\`, and \`AIRPORT\` services with complete booker contact coordinates.

### Request Body (Exact Storybook Spec)
\`\`\`json
{
  "common": {
    "bookingType": "AIRPORT",
    "vehicleCategoryId": "cat_sedan_01",
    "pickupLocation": {
      "latitude": 28.5355,
      "longitude": 77.3910,
      "address": "Sector 62, Noida, UP"
    },
    "dropLocation": {
      "latitude": 28.5562,
      "longitude": 77.1000,
      "address": "IGI Airport Terminal 3, New Delhi"
    },
    "paymentMethod": "ONLINE",
    "tripSource": "WEB"
  },
  "contactDetails": {
    "fullName": "Rajeev Sengupta",
    "phone": "9811224466",
    "email": "rajeev.s@example.com",
    "completeAddress": "Flat 402, Lotus Boulevard, Sector 100, Noida"
  },
  "serviceDetails": {
    "tripType": "DROP_TO_AIRPORT",
    "flightNumber": "AI-102"
  }
}
\`\`\`
`,
            }),
            req({
              name: 'Get Web Booker Contact Details',
              method: 'GET',
              path: '/v1/booking/web/contact-details',
              headers: userHeaders,
              description: `
### Purpose (Storybook 4.2)
Retrieves saved default contact coordinates for returning web bookers.
`,
            }),
            req({
              name: 'Update Web Booker Contact Details',
              method: 'PUT',
              path: '/v1/booking/web/contact-details',
              headers: userHeaders,
              body: {
                fullName: 'Rajeev Sengupta',
                phone: '9811224466',
                email: 'rajeev.new@example.com',
                completeAddress: 'Flat 504, Tower B, Lotus Boulevard, Sector 100, Noida',
              },
              description: `
### Purpose (Storybook 4.3)
Updates default web booker profile coordinates.

### Request Body (Exact Storybook Spec)
\`\`\`json
{
  "fullName": "Rajeev Sengupta",
  "phone": "9811224466",
  "email": "rajeev.new@example.com",
  "completeAddress": "Flat 504, Tower B, Lotus Boulevard, Sector 100, Noida"
}
\`\`\`
`,
            }),
          ],
        },

        // --- 05. Live Tracking, Ride Lifecycle & Cancellation APIs ---
        {
          name: '05. Live Tracking, Lifecycle & Cancellation',
          item: [
            req({
              name: 'Get Booking Details',
              method: 'GET',
              path: '/v1/booking/details/:bookingId',
              headers: userHeaders,
              pathVariables: [{ key: 'bookingId', value: '{{userBookingId}}' }],
              description: `
### Purpose (Storybook 5.1)
Retrieves the comprehensive runtime state of a booking, eager-loading assigned driver profile, vehicle details, live status, OTP, and fare receipt.
`,
            }),
            req({
              name: 'Live GPS Tracking',
              method: 'GET',
              path: '/v1/booking/track/:bookingId',
              headers: userHeaders,
              pathVariables: [{ key: 'bookingId', value: '{{userBookingId}}' }],
              description: `
### Purpose (Storybook 5.2)
Delivers high-frequency real-time driver coordinates, heading bearing, and updated estimated time of arrival for live passenger map tracking.
`,
            }),
            req({
              name: 'Passenger Ride History',
              method: 'GET',
              path: '/v1/booking/history',
              headers: userHeaders,
              query: [
                { key: 'page', value: '1' },
                { key: 'limit', value: '10' },
                { key: 'status', value: 'ALL' },
                { key: 'bookingType', value: 'ALL' },
              ],
              description: `
### Purpose (Storybook 5.3)
Retrieves paginated passenger booking ledger across all service categories.

### Query Parameters
- \`page\` (Default: 1)
- \`limit\` (Default: 10)
- \`status\` (\`COMPLETED\`, \`CANCELED\`, \`ALL\`)
- \`bookingType\` (\`NORMAL\`, \`RENTAL\`, \`OUTSTATION\`, \`AIRPORT\`, \`PARCEL\`, \`ALL\`)
`,
            }),
            req({
              name: 'Cancel Booking',
              method: 'POST',
              path: '/v1/booking/cancel',
              headers: userHeaders,
              body: {
                bookingId: '{{userBookingId}}',
                cancelReason: 'Expected wait time was too high',
                cancelNote: 'Driver was moving in opposite direction',
              },
              description: `
### Purpose (Storybook 5.4)
Cancels an ongoing dispatch or confirmed ride, records passenger cancellation reason, applies applicable cancellation fees, and notifies the assigned driver.

### Request Body (Exact Storybook Spec)
\`\`\`json
{
  "bookingId": "BK-100492",
  "cancelReason": "Expected wait time was too high",
  "cancelNote": "Driver was moving in opposite direction"
}
\`\`\`
`,
            }),
            req({
              name: 'Pause Ongoing Ride',
              method: 'POST',
              path: '/v1/booking/pause',
              headers: userHeaders,
              body: {
                bookingId: '{{userBookingId}}',
                pauseReason: 'Shopping errand stop',
              },
              description: `
### Purpose (Storybook 5.5)
Pauses an ongoing ride for shopping, ATM, or errand halts. Activates waiting fee timers.

### Request Body (Exact Storybook Spec)
\`\`\`json
{
  "bookingId": "BK-100492",
  "pauseReason": "Shopping errand stop"
}
\`\`\`
`,
            }),
            req({
              name: 'Resume Paused Ride',
              method: 'POST',
              path: '/v1/booking/resume',
              headers: userHeaders,
              body: {
                bookingId: '{{userBookingId}}',
              },
              description: `
### Purpose (Storybook 5.6)
Resumes a previously paused trip and concludes the waiting time charge accrual.

### Request Body (Exact Storybook Spec)
\`\`\`json
{
  "bookingId": "BK-100492"
}
\`\`\`
`,
            }),
          ],
        },
      ],
    },

    // ==========================================
    // 4. PASSENGER LOCATIONS & SAVED FAVORITES (Source: common-location.mdx)
    // ==========================================
    {
      name: 'Passenger Locations & Saved Favorites',
      item: [
        req({
          name: 'List Operating States',
          method: 'GET',
          path: '/v1/location/states',
          headers: publicHeaders,
          description: `
### Purpose (Locations Storybook 1.1)
Retrieves all active provinces and states currently enabled for tenant operations.
`,
        }),
        req({
          name: 'List Cities by State ID',
          method: 'GET',
          path: '/v1/location/states/:stateId/cities',
          headers: publicHeaders,
          pathVariables: [{ key: 'stateId', value: '{{stateId}}' }],
          description: `
### Purpose (Locations Storybook 1.2)
Retrieves active operating cities located within a specified state.
`,
        }),
        req({
          name: 'List All Active Cities',
          method: 'GET',
          path: '/v1/location/cities',
          headers: publicHeaders,
          description: `
### Purpose (Locations Storybook 1.3)
Returns a catalog of all operating platform cities across all states.
`,
        }),
        req({
          name: 'Get City Details by ID',
          method: 'GET',
          path: '/v1/location/cities/:cityId',
          headers: publicHeaders,
          pathVariables: [{ key: 'cityId', value: '{{cityId}}' }],
          description: `
### Purpose (Locations Storybook 1.4)
Fetches individual city coordinates, bounding metadata, and associated state profile.
`,
        }),
        req({
          name: 'Save Recent Destination Address',
          method: 'POST',
          path: '/v1/location/save-address',
          headers: userHeaders,
          body: {
            address: 'DLF Mall of India, Sector 18, Noida',
            latitude: 28.5677,
            longitude: 77.3211,
            type: 'RECENT_SEARCH',
          },
          description: `
### Purpose (Locations Storybook 2.1)
Caches a recently searched or booked location in the passenger's history to auto-suggest in subsequent ride searches.

### Request Body (Exact Storybook Spec)
\`\`\`json
{
  "address": "DLF Mall of India, Sector 18, Noida",
  "latitude": 28.5677,
  "longitude": 77.3211,
  "type": "RECENT_SEARCH"
}
\`\`\`
`,
        }),
        req({
          name: 'Get Recent Search Addresses',
          method: 'GET',
          path: '/v1/location/recent-addresses',
          headers: userHeaders,
          description: `
### Purpose (Locations Storybook 2.2)
Retrieves the passenger's most frequently and recently searched destination addresses.
`,
        }),
        req({
          name: 'List Saved Favorite Locations',
          method: 'GET',
          path: '/v1/profile/locations',
          headers: userHeaders,
          description: `
### Purpose (Locations Storybook 3.1)
Retrieves the passenger's bookmarked destinations (Home, Office/Work, Gym, Parents' House).
`,
        }),
        req({
          name: 'Add Saved Favorite Location',
          method: 'POST',
          path: '/v1/profile/locations',
          headers: userHeaders,
          body: {
            name: 'Home',
            address: 'Flat 402, Lotus Boulevard, Sector 100, Noida',
            latitude: 28.5355,
            longitude: 77.3910,
          },
          tests: [
            'const payload = pm.response.json();',
            'const data = payload.data || payload;',
            'if (data?.id) pm.collectionVariables.set("locationId", data.id);',
          ],
          description: `
### Purpose (Locations Storybook 3.2)
Saves a new favorite location.

### Request Body (Exact Storybook Spec)
\`\`\`json
{
  "name": "Home",
  "address": "Flat 402, Lotus Boulevard, Sector 100, Noida",
  "latitude": 28.5355,
  "longitude": 77.3910
}
\`\`\`
`,
        }),
        req({
          name: 'Update Favorite Location',
          method: 'PUT',
          path: '/v1/profile/locations/:locationId',
          headers: userHeaders,
          pathVariables: [{ key: 'locationId', value: '{{locationId}}' }],
          body: {
            name: 'Work',
            address: 'Cyber City, DLF Phase 2, Gurugram',
            latitude: 28.4900,
            longitude: 77.0900,
          },
          description: `
### Purpose (Locations Storybook 3.3)
Updates coordinates or label of an existing bookmarked destination.
`,
        }),
        req({
          name: 'Delete Favorite Location',
          method: 'DELETE',
          path: '/v1/profile/locations/:locationId',
          headers: userHeaders,
          pathVariables: [{ key: 'locationId', value: '{{locationId}}' }],
          description: `
### Purpose (Locations Storybook 3.4)
Removes a saved bookmark.
`,
        }),
      ],
    },

    // ==========================================
    // 5. EMERGENCY CONTACTS & SOS SAFETY (Source: emergency-contact.mdx)
    // ==========================================
    {
      name: 'Passenger SOS Emergency Contacts',
      item: [
        req({
          name: 'List Passenger Emergency Contacts',
          method: 'GET',
          path: '/v1/passenger/emergency-contacts',
          headers: userHeaders,
          description: `
### Purpose (Emergency Storybook 1.1)
Retrieves all registered trusted contacts for the authenticated passenger, indicating primary SOS contact designation and relationship metadata.
`,
        }),
        req({
          name: 'Get Emergency Contacts by User ID',
          method: 'GET',
          path: '/v1/passenger/emergency-contacts/:userId',
          headers: userHeaders,
          pathVariables: [{ key: 'userId', value: '{{userId}}' }],
          description: `
### Purpose (Emergency Storybook 1.2)
Enables authorized dispatch systems and the authenticated passenger to retrieve trusted contacts for a specified user identifier.
`,
        }),
        req({
          name: 'Add Emergency Contact',
          method: 'POST',
          path: '/v1/passenger/emergency-contacts',
          headers: userHeaders,
          body: {
            name: 'Rahul Rao',
            phoneNo: '9822334455',
            countryCode: '+91',
            relationship: 'Brother',
            email: 'rahul.rao@example.com',
            isPrimary: false,
          },
          tests: [
            'const payload = pm.response.json();',
            'const data = payload.data || payload;',
            'if (data?.id) pm.collectionVariables.set("contactId", data.id);',
          ],
          description: `
### Purpose (Emergency Storybook 1.3)
Registers a new trusted contact into the passenger's SOS emergency notification list. Automatically designates the first contact as \`isPrimary = true\`.

### Request Body (Exact Storybook Spec)
\`\`\`json
{
  "name": "Rahul Rao",
  "phoneNo": "9822334455",
  "countryCode": "+91",
  "relationship": "Brother",
  "email": "rahul.rao@example.com",
  "isPrimary": false
}
\`\`\`
`,
        }),
        req({
          name: 'Update Emergency Contact',
          method: 'PUT',
          path: '/v1/passenger/emergency-contacts/:contactId',
          headers: userHeaders,
          pathVariables: [{ key: 'contactId', value: '{{contactId}}' }],
          body: {
            name: 'Rahul Rao',
            phoneNo: '9822334455',
            countryCode: '+91',
            relationship: 'Brother',
            email: 'rahul.rao.new@example.com',
            isPrimary: true,
          },
          description: `
### Purpose (Emergency Storybook 1.4)
Updates existing contact credentials or promotes contact to primary SOS responder status.
`,
        }),
        req({
          name: 'Delete Emergency Contact',
          method: 'DELETE',
          path: '/v1/passenger/emergency-contacts/:contactId',
          headers: userHeaders,
          pathVariables: [{ key: 'contactId', value: '{{contactId}}' }],
          description: `
### Purpose (Emergency Storybook 1.5)
Removes a trusted contact from the passenger's safety network.
`,
        }),
        req({
          name: 'Trigger SOS Emergency Alarm',
          method: 'POST',
          path: '/v1/rideTimeline/emergency',
          headers: userHeaders,
          body: {
            bookingId: '{{userBookingId}}',
            latitude: 28.5840,
            longitude: 77.3120,
            reason: 'Passenger triggered in-app SOS button',
          },
          description: `
### Purpose (Reviews Storybook 3.3)
High-priority safety trigger for active rides. Dispatches emergency SOS SMS alerts with live GPS coordinates to all registered emergency contacts, triggers web alerts on the merchant monitoring console, and records an immutable safety event.

### Request Body (Exact Storybook Spec)
\`\`\`json
{
  "bookingId": "BK-100492",
  "latitude": 28.5840,
  "longitude": 77.3120,
  "reason": "Passenger triggered in-app SOS button"
}
\`\`\`
`,
        }),
        req({
          name: 'List Emergency Alerts History',
          method: 'GET',
          path: '/v1/rideTimeline/emergency',
          headers: userHeaders,
          description: `
### Purpose (Reviews Storybook 3.4)
Retrieves history of emergency alerts triggered by this passenger.
`,
        }),
      ],
    },

    // ==========================================
    // 6. REVIEWS, TIMELINE & SHARING (Source: reviews.mdx)
    // ==========================================
    {
      name: 'Passenger Reviews, Timeline & Sharing',
      item: [
        req({
          name: 'Submit Trip Review & Rating',
          method: 'POST',
          path: '/v1/review',
          headers: userHeaders,
          body: {
            bookingId: '{{userBookingId}}',
            targetType: 'DRIVER',
            rating: 5,
            reviewTags: [
              'CLEAN_CAR',
              'SAFE_DRIVING',
              'ON_TIME',
            ],
            feedback: 'Smooth driving and very polite behavior throughout the trip!',
            tipAmount: 20.00,
          },
          description: `
### Purpose (Reviews Storybook 1.1)
Submits star ratings (1 to 5), attribute tags (e.g. \`CLEAN_CAR\`, \`SAFE_DRIVING\`), and text feedback following a completed ride. Automatically recalibrates the driver's rolling average rating.

### Request Body (Exact Storybook Spec)
\`\`\`json
{
  "bookingId": "BK-100492",
  "targetType": "DRIVER",
  "rating": 5,
  "reviewTags": [
    "CLEAN_CAR",
    "SAFE_DRIVING",
    "ON_TIME"
  ],
  "feedback": "Smooth driving and very polite behavior throughout the trip!",
  "tipAmount": 20.00
}
\`\`\`
`,
        }),
        req({
          name: 'Skip Review',
          method: 'POST',
          path: '/v1/review/skip',
          headers: userHeaders,
          body: {
            bookingId: '{{userBookingId}}',
            targetType: 'DRIVER',
          },
          description: `
### Purpose (Reviews Storybook 1.2)
Allows the passenger to dismiss the post-ride rating modal without providing feedback.
`,
        }),
        req({
          name: 'Get Reviews for Target',
          method: 'GET',
          path: '/v1/review/:targetType/:targetId',
          headers: userHeaders,
          pathVariables: [
            { key: 'targetType', value: 'DRIVER' },
            { key: 'targetId', value: '{{driverUid}}' },
          ],
          description: `
### Purpose (Reviews Storybook 1.3)
Retrieves public ratings and aggregated star distribution for a driver or vehicle fleet category.
`,
        }),
        req({
          name: 'Get Booking Milestone Timeline',
          method: 'GET',
          path: '/v1/rideTimeline/timeline/:bookingId',
          headers: userHeaders,
          pathVariables: [{ key: 'bookingId', value: '{{userBookingId}}' }],
          description: `
### Purpose (Reviews Storybook 2.1)
Delivers chronological event checkpoints tracking ride status transitions from dispatch to drop-off.
`,
        }),
        req({
          name: 'Check Review Eligibility',
          method: 'GET',
          path: '/v1/rideTimeline/review-eligibility/:bookingId',
          headers: userHeaders,
          pathVariables: [{ key: 'bookingId', value: '{{userBookingId}}' }],
          description: `
### Purpose (Reviews Storybook 2.2)
Checks if the passenger is currently eligible to review this booking.
`,
        }),
        req({
          name: 'Share Live Ride with Trusted Contacts',
          method: 'POST',
          path: '/v1/rideTimeline/share',
          headers: userHeaders,
          body: {
            bookingId: '{{userBookingId}}',
            recipientName: 'Rahul Rao',
            recipientPhone: '9822334455',
          },
          description: `
### Purpose (Reviews Storybook 3.1)
Generates a secure public tracking web link and dispatches automated SMS alerts containing live vehicle coordinates to designated contacts.

### Request Body (Exact Storybook Spec)
\`\`\`json
{
  "bookingId": "BK-100492",
  "recipientName": "Rahul Rao",
  "recipientPhone": "9822334455"
}
\`\`\`
`,
        }),
        req({
          name: 'List Active Ride Share Links',
          method: 'GET',
          path: '/v1/rideTimeline/share/:bookingId',
          headers: userHeaders,
          pathVariables: [{ key: 'bookingId', value: '{{userBookingId}}' }],
          description: `
### Purpose (Reviews Storybook 3.2)
Retrieves all active contacts with whom this ride has been shared.
`,
        }),
      ],
    },

    // ==========================================
    // 7. PASSENGER PROMOCODES (Source: promo.mdx)
    // ==========================================
    {
      name: 'Passenger Promocodes & Coupons',
      item: [
        req({
          name: 'List Available Promocodes for Passenger',
          method: 'POST',
          path: '/v1/promo/available',
          headers: userHeaders,
          body: {
            serviceCode: 'LOCAL',
            orderAmount: 370.00,
            cityId: '{{cityId}}',
            stateId: '{{stateId}}',
          },
          description: `
### Purpose (Promo Storybook 1.1)
Fetches all active promotional discount codes configured by the merchant that match the passenger's current trip parameters.

### Request Body (Exact Storybook Spec)
\`\`\`json
{
  "serviceCode": "LOCAL",
  "orderAmount": 370.00,
  "cityId": "city_delhi_01",
  "stateId": "state_delhi_01"
}
\`\`\`
`,
        }),
      ],
    },

    // ==========================================
    // 8. LEGAL CMS & SUPPORT (Source: content.mdx)
    // ==========================================
    {
      name: 'Passenger Content & Support',
      item: [
        req({
          name: 'List Published Legal & Info Pages',
          method: 'GET',
          path: '/v1/content/pages',
          headers: publicHeaders,
          description: `
### Purpose (Content Storybook 1.1)
Retrieves a catalog of active, published compliance and informational pages configured by the merchant.
`,
        }),
        req({
          name: 'Get Content Page by Slug',
          method: 'GET',
          path: '/v1/content/pages/:slug',
          headers: publicHeaders,
          pathVariables: [{ key: 'slug', value: 'terms-and-conditions' }],
          description: `
### Purpose (Content Storybook 1.2)
Fetches the complete rich-text HTML or markdown body for an individual compliance page.
`,
        }),
        req({
          name: 'Get Merchant Customer Support Coordinates',
          method: 'GET',
          path: '/v1/content/support',
          headers: publicHeaders,
          description: `
### Purpose (Content Storybook 1.3)
Retrieves the tenant's official customer care telephone hotline, dedicated support email, headquarters address, branding logo, and active ride services entitled in their SaaS plan.
`,
        }),
        req({
          name: 'Submit Support Enquiry Ticket',
          method: 'POST',
          path: '/v1/enquiry',
          headers: userHeaders,
          body: {
            name: 'Aditi Rao',
            number: '9876543210',
            email: 'aditi.rao@example.com',
            message: 'I was overcharged for waiting fees on ride BK-100492. Please review and adjust the refund.',
          },
          description: `
### Purpose (Content Storybook 2.1)
Submits an in-app customer support inquiry or grievance to the merchant's dispatch and support operations desk.
`,
        }),
        req({
          name: 'List Customer Enquiries',
          method: 'GET',
          path: '/v1/enquiry',
          headers: userHeaders,
          description: `
### Purpose (Content Storybook 2.2)
Retrieves previous support enquiries submitted by the authenticated passenger.
`,
        }),
        req({
          name: 'List Published FAQs',
          method: 'GET',
          path: '/v1/cms/tenant-cms/faqs',
          headers: publicHeaders,
          description: `
### Purpose (Content Storybook 3.1)
Returns the merchant's published knowledgebase FAQs grouped by category for passenger self-service resolution.
`,
        }),
      ],
    },

    // ==========================================
    // 9. DYNAMIC PRICING & FLEET LOOKUP (Source: pricing.mdx)
    // ==========================================
    {
      name: 'Pricing Lookup & Fleet Estimation',
      item: [
        req({
          name: 'Get Applicable Pricing Rule',
          method: 'GET',
          path: '/v1/pricingLookup/applicable',
          headers: publicHeaders,
          query: [
            { key: 'countryId', value: '{{countryId}}' },
            { key: 'stateId', value: '{{stateId}}' },
            { key: 'cityId', value: '{{cityId}}' },
            { key: 'serviceTypeId', value: '{{serviceTypeId}}' },
            { key: 'vehicleCategoryId', value: '{{vehicleCategoryId}}' },
          ],
          description: `
### Purpose (Pricing Storybook 1.1)
Evaluates the merchant's hierarchical pricing rules to return active base fares, per-km rates, per-minute charges, and waiting fees.
`,
        }),
        req({
          name: 'Discover Available Cabs & Category ETAs',
          method: 'POST',
          path: '/v1/vehicle/available-cab',
          headers: publicHeaders,
          body: {
            pickupLat: 28.5355,
            pickupLng: 77.3910,
            dropLat: 28.6139,
            dropLng: 77.2090,
            serviceType: 'RIDE',
            bookingType: 'NORMAL',
          },
          description: `
### Purpose (Pricing Storybook 2.1)
Calculates driving distance and travel duration via Google Maps, evaluates active pricing rules for every fleet category, and retrieves the closest online driver's ETA in minutes.

### Request Body (Exact Storybook Spec)
\`\`\`json
{
  "pickupLat": 28.5355,
  "pickupLng": 77.3910,
  "dropLat": 28.6139,
  "dropLng": 77.2090,
  "serviceType": "RIDE",
  "bookingType": "NORMAL"
}
\`\`\`
`,
        }),
        req({
          name: 'Category Fare Estimate & Cost Breakdown',
          method: 'POST',
          path: '/v1/vehicle/fare-estimate',
          headers: publicHeaders,
          body: {
            pickupLat: 28.5355,
            pickupLng: 77.3910,
            dropLat: 28.6139,
            dropLng: 77.2090,
            vehicleCategoryId: '{{vehicleCategoryId}}',
            serviceType: 'RIDE',
            bookingType: 'NORMAL',
            promoDiscount: 50.00,
            tipAmount: 20.00,
          },
          description: `
### Purpose (Pricing Storybook 2.2)
Generates an itemized cost breakdown (base fare, distance charges, travel time fare, promo discounts, driver tip, total price) for a selected vehicle category.

### Request Body (Exact Storybook Spec)
\`\`\`json
{
  "pickupLat": 28.5355,
  "pickupLng": 77.3910,
  "dropLat": 28.6139,
  "dropLng": 77.2090,
  "vehicleCategoryId": "cat_sedan_01",
  "serviceType": "RIDE",
  "bookingType": "NORMAL",
  "promoDiscount": 50.00,
  "tipAmount": 20.00
}
\`\`\`
`,
        }),
      ],
    },
  ],
};

// Replace User folder inside collection
const userIndex = collection.item.findIndex((it) => it.name === 'User');
if (userIndex !== -1) {
  collection.item[userIndex] = userFolder;
  console.log(`Replaced existing User folder at index ${userIndex}`);
} else {
  collection.item.push(userFolder);
  console.log('Appended new User folder');
}

// Ensure key collection variables exist
const requiredVariables = [
  'userBookingId',
  'userToken',
  'driverToken',
  'userId',
  'driverUid',
  'passengerId',
  'packageId',
  'airportId',
  'vehicleCategoryId',
  'serviceTypeId',
  'cityId',
  'stateId',
  'countryId',
  'locationId',
  'contactId',
  'paymentMethodId',
  'notificationId',
];

for (const varName of requiredVariables) {
  if (!collection.variable.some((v) => v.key === varName)) {
    collection.variable.push({ key: varName, value: '' });
    console.log(`Added missing variable: ${varName}`);
  }
}

// Write back to collection file
fs.writeFileSync(collectionPath, JSON.stringify(collection, null, 2) + '\n');
console.log(`Successfully updated ${collectionPath} directly from Storybook specifications!`);
