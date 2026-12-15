# RideSwift SaaS - Password Reset & Forgot Password Flow Specification

## 1. Executive Summary & Component Topology

This document provides a comprehensive technical specification of the **Forgot Password** and **Reset Password** workflows across all **8 RBAC User Roles** in the RideSwift SaaS backend platform.

### Source Code Component Directory
- **Core Shared Engine:** [`src/api/v1/helper/common/auth/forgotPasswordCore.helper.js`](file:///e:/NIS%20Projects/rideswift-saas/rideswift_saas_backend/src/api/v1/helper/common/auth/forgotPasswordCore.helper.js)
- **RBAC Status Enforcement:** [`src/api/v1/helper/rbac/rbac.helper.js`](file:///e:/NIS%20Projects/rideswift-saas/rideswift_saas_backend/src/api/v1/helper/rbac/rbac.helper.js) (`isActiveAccount`)
- **Admin Portal Implementation:**
  - Route: [`src/api/v1/routes/admin/auth/adminAuth.routes.js`](file:///e:/NIS%20Projects/rideswift-saas/rideswift_saas_backend/src/api/v1/routes/admin/auth/adminAuth.routes.js)
  - Controller: [`src/api/v1/controller/admin/auth/adminAuth.controller.js`](file:///e:/NIS%20Projects/rideswift-saas/rideswift_saas_backend/src/api/v1/controller/admin/auth/adminAuth.controller.js)
  - Helper: [`src/api/v1/helper/admin/auth/adminAuth.helper.js`](file:///e:/NIS%20Projects/rideswift-saas/rideswift_saas_backend/src/api/v1/helper/admin/auth/adminAuth.helper.js)
- **Merchant Portal Implementation:**
  - Route: [`src/api/v1/routes/merchant/auth/merchantAuth.routes.js`](file:///e:/NIS%20Projects/rideswift-saas/rideswift_saas_backend/src/api/v1/routes/merchant/auth/merchantAuth.routes.js)
  - Controller: [`src/api/v1/controller/merchant/auth/merchantAuth.controller.js`](file:///e:/NIS%20Projects/rideswift-saas/rideswift_saas_backend/src/api/v1/controller/merchant/auth/merchantAuth.controller.js)
  - Helper: [`src/api/v1/helper/merchant/auth/merchantAuth.helper.js`](file:///e:/NIS%20Projects/rideswift-saas/rideswift_saas_backend/src/api/v1/helper/merchant/auth/merchantAuth.helper.js)
- **User / Mobility Portal Implementation:**
  - Route: [`src/api/v1/routes/user/auth/auth.routes.js`](file:///e:/NIS%20Projects/rideswift-saas/rideswift_saas_backend/src/api/v1/routes/user/auth/auth.routes.js)
  - Controller: [`src/api/v1/controller/user/auth/auth.controller.js`](file:///e:/NIS%20Projects/rideswift-saas/rideswift_saas_backend/src/api/v1/controller/user/auth/auth.controller.js)
  - Helper: [`src/api/v1/helper/user/auth/auth.helper.js`](file:///e:/NIS%20Projects/rideswift-saas/rideswift_saas_backend/src/api/v1/helper/user/auth/auth.helper.js)
- **Notification & Mail Delivery:** [`src/api/v1/utills/mail.js`](file:///e:/NIS%20Projects/rideswift-saas/rideswift_saas_backend/src/api/v1/utills/mail.js) (`sendOtpEmail`, `sendResetPasswordLink`)
- **Database Schema Models:** [`prisma/schema.prisma`](file:///e:/NIS%20Projects/rideswift-saas/rideswift_saas_backend/prisma/schema.prisma) (`User`, `RestorePassword`, `UserSession`, `EmployeeProfile`, `Merchant`, `MerchantEmployeeProfile`, `DriverProfile`, `PassengerProfile`)

---

## 2. Exhaustive Role-by-Role Business Logic Matrix

Every account must pass the [`isActiveAccount(user)`](file:///e:/NIS%20Projects/rideswift-saas/rideswift_saas_backend/src/api/v1/helper/rbac/rbac.helper.js#L168-L204) evaluation before password recovery is initiated.

```
+---------------------------------------------------------------------------------------------------------------------------+
| UserRole         | Authorized Portal   | Activation Criteria (isActiveAccount)      | Error if Role Mismatched        | Audit Log |
+---------------------------------------------------------------------------------------------------------------------------+
| SUPER_ADMIN      | /v1/admin/auth/     | Bypassed (Always true unless isDeleted)    | "Email is not registered."      | AdminLog  |
| ADMIN            | /v1/admin/auth/     | employeeProfile.status === 'ACTIVE'        | "Email is not registered."      | AdminLog  |
| STAFF            | /v1/admin/auth/     | employeeProfile.status === 'ACTIVE'        | "Email is not registered."      | AdminLog  |
| MERCHANT_OWNER   | /v1/merchant/auth/  | merchant.status === 'ACTIVE'               | "Email is not registered as..." | MerchLog  |
| MERCHANT_ADMIN   | /v1/merchant/auth/  | merchant.status == 'ACTIVE' && profile ok  | "Email is not registered as..." | MerchLog  |
| MERCHANT_STAFF   | /v1/merchant/auth/  | merchant.status == 'ACTIVE' && profile ok  | "Email is not registered as..." | MerchLog  |
| DRIVER           | /v1/auth/           | driverProfile.status == 'ACTIVE' & unblock | "Email is not registered."      | None      |
| PASSENGER        | /v1/auth/           | passengerProfile.status == 'ACTIVE'        | "Email is not registered."      | None      |
+---------------------------------------------------------------------------------------------------------------------------+
```

### Detailed Role Specifications

#### 1. Variant: SUPER_ADMIN
- **Portal Endpoint Surface:** `POST /v1/admin/auth/forgot-password`
- **Activation Rule:** Bypassed via `rbacRoleBypass` ([`rbac.helper.js:L176`](file:///e:/NIS%20Projects/rideswift-saas/rideswift_saas_backend/src/api/v1/helper/rbac/rbac.helper.js#L176)). Never blocked by employee profile status as long as `user.isDeleted === false`.
- **Role Isolation:** If submitted to `/v1/merchant/auth/` or `/v1/auth/`, immediately rejected with `"Email is not registered."` or `"Email is not registered as a merchant."`.
- **Side Effects:** Writes to `AdminAuditLog` with `module: 'RBAC'`, `action: 'RESET_PASSWORD'`.

#### 2. Variant: ADMIN
- **Portal Endpoint Surface:** `POST /v1/admin/auth/forgot-password`
- **Activation Rule:** Requires `user.employeeProfile.status === 'ACTIVE'`. If employee status is `INACTIVE`, `SUSPENDED`, or `TERMINATED`, rejects with `"Account is inactive or blocked."`.
- **Side Effects:** Writes to `AdminAuditLog` (`module: 'RBAC'`, `action: 'RESET_PASSWORD'`).

#### 3. Variant: STAFF
- **Portal Endpoint Surface:** `POST /v1/admin/auth/forgot-password`
- **Activation Rule:** Requires `user.employeeProfile.status === 'ACTIVE'`.
- **Side Effects:** Writes to `AdminAuditLog` (`module: 'RBAC'`, `action: 'RESET_PASSWORD'`).

#### 4. Variant: MERCHANT_OWNER
- **Portal Endpoint Surface:** `POST /v1/merchant/auth/forgot-password`
- **Activation Rule:** Requires tenant company `user.merchant.status === 'ACTIVE'`. If merchant is `BLOCKED` or `INACTIVE`, rejects with `"Merchant account is inactive or blocked."`.
- **Side Effects:** Writes to `MerchantAuditLog` with `merchantId`, `action: 'RESET_PASSWORD'`.

#### 5. Variant: MERCHANT_ADMIN
- **Portal Endpoint Surface:** `POST /v1/merchant/auth/forgot-password`
- **Activation Rule:** Dual-condition check:
  1. Organization check: `user.merchant.status === 'ACTIVE'`
  2. Individual employee check: `user.merchantEmployeeProfile.status === 'ACTIVE'`
- **Side Effects:** Writes to `MerchantAuditLog` with `merchantId`, `action: 'RESET_PASSWORD'`.

#### 6. Variant: MERCHANT_STAFF
- **Portal Endpoint Surface:** `POST /v1/merchant/auth/forgot-password`
- **Activation Rule:** Dual-condition check:
  1. Organization check: `user.merchant.status === 'ACTIVE'`
  2. Individual employee check: `user.merchantEmployeeProfile.status === 'ACTIVE'`
- **Side Effects:** Writes to `MerchantAuditLog` with `merchantId`, `action: 'RESET_PASSWORD'`.

#### 7. Variant: DRIVER
- **Portal Endpoint Surface:** `POST /v1/auth/forgot-password` (or `/v1/user/auth/forgot-password`)
- **Activation Rule:** Dual-condition check:
  1. Status check: `user.driverProfile.status === 'ACTIVE'`
  2. Block flag: `user.driverProfile.isBlockedByAdmin === false`
- **Side Effects:** Password updated in DB; no audit log emitted.

#### 8. Variant: PASSENGER
- **Portal Endpoint Surface:** `POST /v1/auth/forgot-password` (or `/v1/user/auth/forgot-password`)
- **Activation Rule:**
  - If profile exists: `user.passengerProfile.status === 'ACTIVE' && user.passengerProfile.isBlockedByAdmin === false`.
  - If no profile created yet (new registration): Allowed by default.
- **Side Effects:** Password updated in DB; no audit log emitted.

---

## 3. Flow 1: Modern Stateless OTP Flow (Admin, Merchant & User Portals)

### Architecture Sequence

```text
[Client / Web / App]                    [Backend API Engine]                    [Database / Mailer]
         |                                       |                                       |
         |--- 1. POST /forgot-password --------->|                                       |
         |       { email }                       |--- Find user & verify role ----------->|
         |                                       |--- Check isActiveAccount(user) ------>|
         |                                       |--- Generate 6-digit numeric OTP       |
         |                                       |--- Sign JWT sessionToken (10 min)     |
         |                                       |--- Send OTP Email (HTML Template) --->| (Nodemailer)
         |<-- 200 OK { sessionToken } -----------|                                       |
         |                                       |                                       |
         |--- 2. POST /verify-otp -------------->|                                       |
         |       { sessionToken, otp }           |--- Verify JWT sessionToken signature  |
         |                                       |--- Compare decoded.otp === req.otp    |
         |                                       |--- Verify user exists & not deleted ->|
         |                                       |--- Sign JWT resetToken (5 min)        |
         |<-- 200 OK { resetToken } -------------|                                       |
         |                                       |                                       |
         |--- 3. POST /reset-password ---------->|                                       |
         |       { token, newPassword }          |--- Verify JWT resetToken signature    |
         |                                       |--- Validate length >= 6 (and confirm) |
         |                                       |--- Hash password (bcrypt 10 rounds)   |
         |                                       |--- UPDATE user SET password = hash -->|
         |                                       |--- Emit Audit Log (Admin/Merchant) -->|
         |<-- 200 OK "Password reset success" ---|                                       |
```

### Detailed Step-by-Step Logic

#### Step 1: Request OTP (`POST /forgot-password`)
1. **Input Validation:** Rejects empty email with `400 Bad Request: "Email is required."`.
2. **Database Lookup:** Fetches `prisma.user.findFirst` matching lowercase email where `isDeleted === false`, joining profiles.
3. **Role Validation:** Compares `user.userRole` against allowed portal roles. On failure, responds with generic error to prevent role harvesting.
4. **Account Liveness Check:** Calls `isActiveAccount(user)`. Returns `400 Bad Request` if inactive or blocked.
5. **OTP Generation:** `const otp = Math.floor(100000 + Math.random() * 900000).toString();`
6. **Session Token Issuance:** Signs JWT `sessionToken` with payload `{ otp, email: user.email, purpose: 'otp-session' }`, valid for **10 minutes**.
7. **Email Dispatch:** Sends HTML email via `sendOtpEmail(user.email, otp)`.
8. **Response:** Returns `200 OK` with `{ sessionToken }`.

#### Step 2: Verify OTP (`POST /verify-otp`)
1. **Input Validation:** Rejects if `sessionToken` or `otp` is missing.
2. **Signature & Expiry Check:** Runs `jwt.verify(sessionToken, process.env.JWT_SECRET)`. If expired, returns `400 Bad Request: "Session expired or invalid. Please request a new OTP."`.
3. **Purpose Claim Check:** Ensures `decoded.purpose === 'otp-session'`.
4. **OTP Matching:** Strict string comparison `String(decoded.otp) === String(otp)`. Returns `400 Bad Request: "Incorrect OTP. Please try again."` on mismatch.
5. **User Liveness:** Confirms user exists and `isDeleted === false`.
6. **Reset Token Issuance:** Signs JWT `resetToken` with payload `{ id: user.uid, email: user.email, purpose: 'password-reset' }`, valid for **5 minutes**.
7. **Response:** Returns `200 OK` with `{ resetToken }`.

#### Step 3: Reset Password (`POST /reset-password`)
1. **Input Validation:** Rejects if `token` or `newPassword` is missing.
2. **Length Validation:** Requires `newPassword.length >= 6`.
3. **Confirm Password Matching:** (User portal) If `confirmPassword` is passed, strictly enforces `newPassword === confirmPassword`.
4. **Signature & Expiry Check:** Runs `jwt.verify(token, process.env.JWT_SECRET)`. If expired, returns `400 Bad Request: "Reset token expired or invalid. Please start again."`.
5. **Purpose Claim Check:** Ensures `decoded.purpose === 'password-reset'`.
6. **Password Hashing:** `const hashedPassword = await bcrypt.hash(String(newPassword), 10);`
7. **Database Update:** `prisma.user.update({ where: { uid: decoded.id }, data: { password: hashedPassword } })`.
8. **Audit Trail:**
   - Admin portal: Triggers `writeAdminAuditLog` (`module: 'RBAC'`, `action: 'RESET_PASSWORD'`).
   - Merchant portal: Triggers `writeMerchantAuditLog` (`merchantId`, `action: 'RESET_PASSWORD'`).
9. **Response:** Returns `200 OK` with `"Password has been reset successfully."`.

---

## 4. Flow 2: Legacy State-Bound HMAC Link Flow (User Portal)

Available on `/v1/auth/forgot/password/link`, `/v1/auth/forgot/password/verify-token`, and `/v1/auth/forgot/password`.

### Architecture Sequence

```text
[User Browser]                           [Backend API Engine]                   [Database / Mailer]
      |                                           |                                       |
      |--- 1. POST /forgot/password/link -------->|                                       |
      |       { email, onboarding }               |--- Find User in DB                   |
      |                                           |--- Capture Client IP (x-forwarded)    |
      |                                           |--- Build Payload { email, role, ip }  |
      |                                           |--- HMAC-SHA256 Sign -> token          |
      |                                           |--- Hash token (bcrypt 10 rounds)      |
      |                                           |--- INSERT INTO restore_password ----->|
      |                                           |--- Send Link Email ------------------>| (10 min link)
      |<-- 200 OK { expiresAt } ------------------|                                       |
      |                                           |                                       |
      |--- 2. POST /forgot/password/verify-token ->|                                      |
      |       { token, onboarding }               |--- Split payloadB64 & signature       |
      |                                           |--- Verify HMAC-SHA256 Signature       |
      |                                           |--- Check IP match (if not onboarding) |
      |                                           |--- Find RestorePassword (used=0) ---->|
      |                                           |--- bcrypt.compare(token, dbHash)      |
      |                                           |--- Check expiresAt > now              |
      |<-- 200 OK { email } ----------------------|                                       |
      |                                           |                                       |
      |--- 3. POST /forgot/password ------------->|                                       |
      |       { token, newPassword, confirmPass } |--- Repeat HMAC & IP & DB checks       |
      |                                           |--- Validate newPassword === confirm   |
      |                                           |--- Hash newPassword (bcrypt)          |
      |                                           |--- UPDATE user SET password --------->|
      |                                           |--- Activate merchantEmployeeProfile ->| (if eid exists)
      |                                           |--- UPDATE restore_password used=1 --->|
      |<-- 200 OK "Password reset success" -------|                                       |
```

### Security & Operational Mechanics
1. **IP Binding Defense:** During link generation, client IP is extracted (`req.headers['x-forwarded-for'] || req.ip`) and sealed inside the base64 payload. During verification, if `reqIp !== tokenIp` and `onboarding !== true`, the engine returns `403 Forbidden: "IP mismatch"`.
2. **Database Tracking:** Hashed token is saved in `restore_password_table` with `expires_at = now + 10m` and `used = false`.
3. **Single-Use Replay Protection:** Upon completion, `used` is set to `true` in a database transaction.
4. **Onboarding Integration:** If the user has an associated `merchantEmployeeProfile`, setting the password automatically activates their profile (`status: 'ACTIVE'`).

---

## 5. Security & Architectural Findings (Codebase Audit Truth)

1. **Plaintext OTP in JWT Session Token:**
   - In [`forgotPasswordCore.helper.js:L47-L58`](file:///e:/NIS%20Projects/rideswift-saas/rideswift_saas_backend/src/api/v1/helper/common/auth/forgotPasswordCore.helper.js#L47-L58), `sessionToken` contains `{ otp, email, purpose: 'otp-session' }`.
   - Because standard JWTs are Base64URL-encoded, any client receiving the `sessionToken` in the HTTP response body can decode the payload and obtain the 6-digit OTP directly without checking the email inbox.
   - *Fix:* Store the OTP hashed with bcrypt, or store OTP server-side in Redis with 10m TTL.

2. **Active User Session Persistence:**
   - Neither `resetPasswordCore` nor `passwordResetHelper` revokes active session records in `user_session_table` (`UserSession`).
   - If a compromised account undergoes a password reset, active sessions on attacker devices remain valid until natural token expiration.
   - *Fix:* In `resetPasswordCore`, call:
     ```javascript
     await prisma.userSession.updateMany({
         where: { userId: decoded.id, status: 'ACTIVE' },
         data: { status: 'REVOKED', revokedAt: new Date() }
     });
     ```

3. **Replay Window for `resetToken`:**
   - `resetToken` is a 5-minute stateless JWT without database recording. Within that 5-minute window, it could be used multiple times before expiry.

---

## 6. Consolidated Single-Block API Specification

```text
====================================================================================================
RIDESWIFT SAAS - FORGOT PASSWORD & RESET PASSWORD API SUITE (ALL PORTALS & ROLES)
====================================================================================================

----------------------------------------------------------------------------------------------------
1. ADMIN PORTAL (SUPER_ADMIN, ADMIN, STAFF)
----------------------------------------------------------------------------------------------------

1.1 Request Admin OTP
Method: POST
URL: {{baseUrl}}/v1/admin/auth/forgot-password
Headers:
  Content-Type: application/json

Request Body:
{
  "email": "admin@rideswift.com"
}

Field Table:
| Field | Type   | Required | Description                             |
|:------|:-------|:---------|:----------------------------------------|
| email | string | Yes      | Registered SUPER_ADMIN, ADMIN, or STAFF |

Success Response (200 OK):
{
  "status": true,
  "subCode": 200,
  "message": "OTP sent to your registered email address.",
  "error": "",
  "items": {
    "sessionToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
  }
}

Error Responses:
- 400 Bad Request: "Email is required."
- 400 Bad Request: "Email is not registered."
- 400 Bad Request: "Account is inactive or blocked."


1.2 Verify Admin OTP
Method: POST
URL: {{baseUrl}}/v1/admin/auth/verify-otp
Headers:
  Content-Type: application/json

Request Body:
{
  "sessionToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "otp": "481920"
}

Field Table:
| Field        | Type   | Required | Description                              |
|:-------------|:-------|:---------|:-----------------------------------------|
| sessionToken | string | Yes      | JWT received in Step 1.1 (10 min expiry) |
| otp          | string | Yes      | 6-digit numeric OTP sent to email        |

Success Response (200 OK):
{
  "status": true,
  "subCode": 200,
  "message": "OTP verified successfully.",
  "error": "",
  "items": {
    "resetToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
  }
}

Error Responses:
- 400 Bad Request: "Session token and OTP are required."
- 400 Bad Request: "Session expired or invalid. Please request a new OTP."
- 400 Bad Request: "Incorrect OTP. Please try again."


1.3 Reset Admin Password
Method: POST
URL: {{baseUrl}}/v1/admin/auth/reset-password
Headers:
  Content-Type: application/json

Request Body:
{
  "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "newPassword": "AdminSecurePassword@2026"
}

Field Table:
| Field       | Type   | Required | Description                              |
|:------------|:-------|:---------|:-----------------------------------------|
| token       | string | Yes      | JWT resetToken from Step 1.2 (5 min)     |
| newPassword | string | Yes      | Minimum 6 characters                     |

Success Response (200 OK):
{
  "status": true,
  "subCode": 200,
  "message": "Password has been reset successfully.",
  "error": "",
  "items": null
}

Error Responses:
- 400 Bad Request: "Token and new password are required."
- 400 Bad Request: "New password must be at least 6 characters long."
- 400 Bad Request: "Reset token expired or invalid. Please start again."


----------------------------------------------------------------------------------------------------
2. MERCHANT PORTAL (MERCHANT_OWNER, MERCHANT_ADMIN, MERCHANT_STAFF)
----------------------------------------------------------------------------------------------------

2.1 Request Merchant OTP
Method: POST
URL: {{baseUrl}}/v1/merchant/auth/forgot-password
Headers:
  Content-Type: application/json

Request Body:
{
  "email": "owner@northwindcabs.com"
}

Field Table:
| Field | Type   | Required | Description                                            |
|:------|:-------|:---------|:-------------------------------------------------------|
| email | string | Yes      | Registered MERCHANT_OWNER, MERCHANT_ADMIN, or STAFF    |

Success Response (200 OK):
{
  "status": true,
  "subCode": 200,
  "message": "OTP sent to your registered email address.",
  "error": "",
  "items": {
    "sessionToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
  }
}

Error Responses:
- 400 Bad Request: "Email is required."
- 400 Bad Request: "Email is not registered as a merchant."
- 400 Bad Request: "Merchant account is inactive or blocked."


2.2 Verify Merchant OTP
Method: POST
URL: {{baseUrl}}/v1/merchant/auth/verify-otp
Headers:
  Content-Type: application/json

Request Body:
{
  "sessionToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "otp": "912403"
}

Field Table:
| Field        | Type   | Required | Description                              |
|:-------------|:-------|:---------|:-----------------------------------------|
| sessionToken | string | Yes      | JWT received in Step 2.1 (10 min expiry) |
| otp          | string | Yes      | 6-digit numeric OTP sent to email        |

Success Response (200 OK):
{
  "status": true,
  "subCode": 200,
  "message": "OTP verified successfully.",
  "error": "",
  "items": {
    "resetToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
  }
}

Error Responses:
- 400 Bad Request: "Session token and OTP are required."
- 400 Bad Request: "Session expired or invalid. Please request a new OTP."
- 400 Bad Request: "Incorrect OTP. Please try again."


2.3 Reset Merchant Password
Method: POST
URL: {{baseUrl}}/v1/merchant/auth/reset-password
Headers:
  Content-Type: application/json

Request Body:
{
  "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "newPassword": "MerchantSecretPassword@2026"
}

Field Table:
| Field       | Type   | Required | Description                          |
|:------------|:-------|:---------|:-------------------------------------|
| token       | string | Yes      | JWT resetToken from Step 2.2         |
| newPassword | string | Yes      | Minimum 6 characters                 |

Success Response (200 OK):
{
  "status": true,
  "subCode": 200,
  "message": "Password has been reset successfully.",
  "error": "",
  "items": null
}

Error Responses:
- 400 Bad Request: "Token and new password are required."
- 400 Bad Request: "New password must be at least 6 characters long."
- 400 Bad Request: "Reset token expired or invalid. Please start again."


----------------------------------------------------------------------------------------------------
3. USER / MOBILITY PORTAL (DRIVER, PASSENGER) - OTP FLOW
----------------------------------------------------------------------------------------------------

3.1 Request User / Driver OTP
Method: POST
URL: {{baseUrl}}/v1/auth/forgot-password (alias: {{baseUrl}}/v1/user/auth/forgot-password)
Headers:
  Content-Type: application/json

Request Body:
{
  "email": "driver.vikram@gmail.com"
}

Field Table:
| Field | Type   | Required | Description                               |
|:------|:-------|:---------|:------------------------------------------|
| email | string | Yes      | Registered DRIVER or PASSENGER email      |

Success Response (200 OK):
{
  "status": true,
  "subCode": 200,
  "message": "OTP sent to your registered email address.",
  "error": "",
  "items": {
    "sessionToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
  }
}

Error Responses:
- 400 Bad Request: "Email is required."
- 400 Bad Request: "Email is not registered."
- 400 Bad Request: "User account is inactive or blocked."


3.2 Verify User / Driver OTP
Method: POST
URL: {{baseUrl}}/v1/auth/verify-otp (alias: {{baseUrl}}/v1/user/auth/verify-otp)
Headers:
  Content-Type: application/json

Request Body:
{
  "sessionToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "otp": "304918"
}

Field Table:
| Field        | Type   | Required | Description                              |
|:-------------|:-------|:---------|:-----------------------------------------|
| sessionToken | string | Yes      | JWT received in Step 3.1 (10 min expiry) |
| otp          | string | Yes      | 6-digit numeric OTP sent to email        |

Success Response (200 OK):
{
  "status": true,
  "subCode": 200,
  "message": "OTP verified successfully.",
  "error": "",
  "items": {
    "resetToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
  }
}

Error Responses:
- 400 Bad Request: "Session token and OTP are required."
- 400 Bad Request: "Session expired or invalid. Please request a new OTP."
- 400 Bad Request: "Incorrect OTP. Please try again."


3.3 Reset User / Driver Password
Method: POST
URL: {{baseUrl}}/v1/auth/reset-password (alias: {{baseUrl}}/v1/user/auth/reset-password)
Headers:
  Content-Type: application/json

Request Body:
{
  "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "newPassword": "DriverPassword@2026",
  "confirmPassword": "DriverPassword@2026"
}

Field Table:
| Field           | Type   | Required | Description                           |
|:----------------|:-------|:---------|:--------------------------------------|
| token           | string | Yes      | JWT resetToken from Step 3.2          |
| newPassword     | string | Yes      | Minimum 6 characters                  |
| confirmPassword | string | Optional | If provided, must match `newPassword` |

Success Response (200 OK):
{
  "status": true,
  "subCode": 200,
  "message": "Password has been reset successfully.",
  "error": "",
  "items": null
}

Error Responses:
- 400 Bad Request: "Passwords don't match"
- 400 Bad Request: "Token and new password are required."
- 400 Bad Request: "New password must be at least 6 characters long."
- 400 Bad Request: "Reset token expired or invalid. Please start again."


----------------------------------------------------------------------------------------------------
4. USER PORTAL (ALL ROLES) - LEGACY HMAC LINK FLOW
----------------------------------------------------------------------------------------------------

4.1 Request Reset Link
Method: POST
URL: {{baseUrl}}/v1/auth/forgot/password/link
Headers:
  Content-Type: application/json

Request Body:
{
  "email": "user@rideswift.com",
  "onboarding": false
}

Field Table:
| Field      | Type    | Required | Description                               |
|:-----------|:--------|:---------|:------------------------------------------|
| email      | string  | Yes      | Valid email address                       |
| onboarding | boolean | Optional | If true, bypasses IP binding verification |

Success Response (200 OK):
{
  "status": true,
  "subCode": 200,
  "message": "Password reset link sent to your email.",
  "error": "",
  "items": {
    "expiresAt": "2026-10-13T07:15:00.000Z"
  }
}

Error Responses:
- 400 Bad Request: "Validation failed"
- 404 Not Found: "User not found"


4.2 Verify Reset Link Token
Method: POST
URL: {{baseUrl}}/v1/auth/forgot/password/verify-token
Headers:
  Content-Type: application/json

Request Body:
{
  "token": "eyJlbWFpbCI6InVzZXJAcmlkZXN3aWZ0LmNvbSIsImlwIjoiMTI3LjAuMC4xIn0.8a9bf3...",
  "onboarding": false
}

Field Table:
| Field      | Type    | Required | Description                               |
|:-----------|:--------|:---------|:------------------------------------------|
| token      | string  | Yes      | Composite `<payloadB64>.<hmacSignature>` |
| onboarding | boolean | Optional | If true, bypasses client IP check         |

Success Response (200 OK):
{
  "status": true,
  "subCode": 200,
  "message": "Token is valid",
  "error": "",
  "items": {
    "email": "user@rideswift.com"
  }
}

Error Responses:
- 400 Bad Request: "Token is required"
- 400 Bad Request: "Invalid token format"
- 400 Bad Request: "Invalid token signature"
- 400 Bad Request: "This reset token has already been used or expired."
- 400 Bad Request: "Token expired"
- 403 Forbidden: "IP mismatch"


4.3 Apply Password via Link Token
Method: POST
URL: {{baseUrl}}/v1/auth/forgot/password
Headers:
  Content-Type: application/json

Request Body:
{
  "token": "eyJlbWFpbCI6InVzZXJAcmlkZXN3aWZ0LmNvbSIsImlwIjoiMTI3LjAuMC4xIn0.8a9bf3...",
  "newPassword": "BrandNewPassword@2026",
  "confirmPassword": "BrandNewPassword@2026",
  "onboarding": false
}

Field Table:
| Field           | Type    | Required | Description                               |
|:----------------|:--------|:---------|:------------------------------------------|
| token           | string  | Yes      | Composite `<payloadB64>.<hmacSignature>` |
| newPassword     | string  | Yes      | Minimum 6 characters                      |
| confirmPassword | string  | Yes      | Must match `newPassword`                  |
| onboarding      | boolean | Optional | If true, bypasses client IP check         |

Success Response (200 OK):
{
  "status": true,
  "subCode": 200,
  "message": "Password reset successfully.",
  "error": "",
  "items": null
}

Error Responses:
- 400 Bad Request: "Validation failed" (Passwords don't match or length < 6)
- 400 Bad Request: "Token not found or already used"
- 400 Bad Request: "Token expired"
- 403 Forbidden: "IP mismatch"
====================================================================================================
```
