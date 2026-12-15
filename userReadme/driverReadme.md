# Driver Module README

This file documents the current driver-side backend flow, request lifecycle, realtime, and driver-specific protections.

Assumption: the v1 router is mounted at `/api/v1`.

## Core Rules

- `Booking` is the main trip object for driver execution.
- `BookingRequest` is the driver inbox layer.
- Driver private modules are protected with `auth + DRIVER role`.
- Scheduled rides now use a driver action window instead of fully blocking supply too early.
- Driver lifecycle changes always write booking status logs.

## Protected Driver Route Groups

- `/api/v1/bookingRequest`
- `/api/v1/driverBooking`
- `/api/v1/driverStatus`
- `/api/v1/driverVehicle`
- `/api/v1/driverVehicleDocument`
- `/api/v1/driverFinance`
- `/api/v1/driverSafety`
- `/api/v1/driverBankDetails`
- `/api/v1/driverSettings`
- `/api/v1/driverReferral`
- `/api/v1/driverDocument`

Partially protected:

- `/api/v1/driver`
  - public or shared reads remain
  - `me` and `summary` are protected for driver role

## Main Driver Flow

1. Driver registers or signs in.
2. Driver completes profile, documents, and vehicle readiness.
3. Driver goes online and receives booking requests.
4. Driver accepts a booking request.
5. Driver moves booking through lifecycle.
6. Driver shares live location to active booking room.
7. Driver completes trip or handles edge cases like cancel or no-show.

## Driver Realtime

Implemented socket behavior:

- connect emits `driver.active.snapshot`
- driver can emit `driver:updateLocation`
- assigned booking room receives `driver.location.updated`
- driver also receives self confirmation event

Main files:

- `src/api/v1/socket/socket.server.js`
- `src/api/v1/services/realtime.service.js`
- `src/api/v1/socket/README.md`

## Driver API Areas

### 0. Driver Authentication

Routes:

- `POST /api/v1/driver/auth/login`
- `POST /api/v1/driver/auth/phone/msg91/send-otp`
- `POST /api/v1/driver/auth/phone/msg91/signin`
- `GET /api/v1/driver/auth/me`
- `POST /api/v1/driver/auth/logout`

### 1. Driver Profile

Routes:

- `POST /api/v1/driver/register`
- `GET /api/v1/driver/me`
- `GET /api/v1/driver/summary`
- `GET /api/v1/driver`
- `GET /api/v1/driver/:uid`
- `PUT /api/v1/driver/:uid`
- `DELETE /api/v1/driver/delete`
- `PUT /api/v1/driver/recover`

Notes:

- `me` and `summary` require authenticated driver context
- public listing and detail shape still exist separately

### 2. Driver Status

Routes:

- `GET /api/v1/driverStatus`
- `GET /api/v1/driverStatus/activity`
- `PATCH /api/v1/driverStatus/toggle`

### 3. Driver Vehicle

Routes:

- `POST /api/v1/driverVehicle/create`
- `GET /api/v1/driverVehicle`
- `GET /api/v1/driverVehicle/approved`
- `GET /api/v1/driverVehicle/pending`
- `GET /api/v1/driverVehicle/active`
- `GET /api/v1/driverVehicle/:id`
- `PUT /api/v1/driverVehicle/:id`
- `DELETE /api/v1/driverVehicle/:id/delete`
- `PATCH /api/v1/driverVehicle/:id/default`
- `PATCH /api/v1/driverVehicle/:id/active`

Backend rules:

- driver vehicle starts as `PENDING`
- admin approval is required before activation
- required vehicle documents must be approved before admin vehicle approval
- approved vehicle is marked online-eligible and operationally active
- driver can set only approved and eligible vehicle as active for rides

### 4. Driver Documents

Routes:

- `GET /api/v1/driverDocument/configs`
- `GET /api/v1/driverDocument`
- `GET /api/v1/driverDocument/summary`
- `GET /api/v1/driverDocument/:documentId`
- `POST /api/v1/driverDocument/upsert`
- `GET /api/v1/driverDocument/:documentId/logs`
- `POST /api/v1/driverDocument/:documentId/resubmit`

### 5. Driver Vehicle Documents

Routes:

- `GET /api/v1/driverVehicleDocument/configs`
- `GET /api/v1/driverVehicleDocument`
- `GET /api/v1/driverVehicleDocument/summary`
- `GET /api/v1/driverVehicleDocument/:documentId`
- `POST /api/v1/driverVehicleDocument/upsert`
- `GET /api/v1/driverVehicleDocument/:documentId/logs`
- `POST /api/v1/driverVehicleDocument/:documentId/resubmit`

Notes:

- document rules come from admin document config where `targetType = VEHICLE`
- vehicle approval is blocked while required documents are missing or pending
- when no required vehicle document configs exist, approval gate is treated as passed

### 6. Booking Request Inbox

Routes:

- `GET /api/v1/bookingRequest`
- `GET /api/v1/bookingRequest?mode=instant`
- `GET /api/v1/bookingRequest?mode=scheduled`
- `GET /api/v1/bookingRequest/:id`
- `POST /api/v1/bookingRequest/:id/accept`
- `POST /api/v1/bookingRequest/:id/reject`

Backend behavior:

- inbox supports local, airport, rental, outstation, and parcel
- request payload is generated from shared dispatch helper
- scheduled and instant request timing are handled differently

Cash ride rules:

- cash rides are allowed only when the global cash feature is enabled
- driver cash acceptance is blocked if wallet balance is below the admin-defined minimum threshold
- the threshold comes from `payment.cash_min_wallet_balance`
- if the driver completes a cash ride, a separate cash-collect action settles the booking
- the cash-collect action is idempotent, so retrying it does not double-settle the same booking

### 7. Driver Booking Lifecycle

Routes:

- `GET /api/v1/driverBooking/active`
- `GET /api/v1/driverBooking/history`
- `GET /api/v1/driverBooking/scheduled`
- `GET /api/v1/driverBooking/cancellation-reasons`
- `GET /api/v1/driverBooking/:bookingId`
- `POST /api/v1/driverBooking/:bookingId/arrived`
- `POST /api/v1/driverBooking/:bookingId/verify-otp`
- `POST /api/v1/driverBooking/:bookingId/start`
- `POST /api/v1/driverBooking/:bookingId/no-show`
- `POST /api/v1/driverBooking/:bookingId/complete`
- `POST /api/v1/driverBooking/:bookingId/cancel`
- `POST /api/v1/driverBooking/:bookingId/cash-collect`

Current lifecycle rules:

- `arrived` allowed from `ACCEPTED` and `SCHEDULED_CONFIRMED`
- scheduled `arrived` is now blocked before action window
- `verify-otp` and `start` move `ARRIVED -> IN_PROGRESS`
- OTP now validates against passenger OTP source
- `no-show` allowed from `ARRIVED`
- `complete` allowed only from `IN_PROGRESS`
- `cancel` allowed only before trip start
- `cash-collect` is allowed only for completed cash bookings
- cash collection sets `paymentStatus = PAID`, `cashCollectionStatus = SETTLED`, and records who collected the cash

Driver-side hardening completed:

- scheduled arrival guard added
- scheduled dispatch matching now respects action window
- driver supply is not unnecessarily blocked too early by future scheduled trips
- no-show booking remains visible in driver history
- cash collection now has an explicit settlement state instead of relying only on the generic payment status

### 8. Finance

Routes:

- `GET /api/v1/driverFinance/wallet`
- `GET /api/v1/driverFinance/wallet/history`
- `GET /api/v1/driverFinance/earnings/summary`
- `GET /api/v1/driverFinance/earnings/recent`
- `GET /api/v1/driverFinance/reward/history`
- `POST /api/v1/driverFinance/wallet/redeem-reward-coins`

Notes:

- finance wallet self-heals with a zero-balance wallet for valid drivers if missing
- earnings summary uses completed bookings assigned to the driver

### Reward Module For Drivers

Driver rewards are split into two different jobs:

- earning reward coins
- redeeming reward coins into wallet money

#### What data the driver gives

- `coins` when redeeming reward coins

Why this data is needed:

- it tells the backend how many reward coins the driver wants to convert
- it lets the backend check the driver balance before any deduction
- it allows the backend to calculate the wallet credit using admin-defined conversion

#### Who gives the reward coins to the driver

The driver does not manually create the reward balance.

Reward coins are created by the backend from system events such as:

- referral rewards
- milestone rewards
- admin adjustments

Why:

- these are business-controlled rewards
- the app should not trust the driver to self-declare coin earnings
- the backend must remain the source of truth

#### How redemption works

- driver submits a redeem request with coin count
- backend reads `coinsPerRupee` from reward settings
- backend checks available reward balance
- backend converts coins to wallet amount
- backend creates reward ledger and wallet ledger entries in one transaction

Why this logic matters:

- it keeps reward coins and wallet money separate
- it prevents partial or unsafe balance updates
- it gives a clear audit trail for support and finance teams

#### Driver Reward History

Route:

- `GET /api/v1/driverFinance/reward/history`

What it shows:

- referral credits
- milestone credits
- redemption debits
- balance after each transaction
- booking reference when relevant

Why driver should read it:

- to check current reward balance
- to confirm redeem requests
- to understand where coins came from

#### Driver Redemption Route

Route:

- `POST /api/v1/driverFinance/wallet/redeem-reward-coins`

Sample payload:

```json
{
  "coins": 500
}
```

Backend checks:

- driver is authenticated
- coins value is valid
- driver has enough reward coins
- reward redemption is enabled
- admin conversion settings are available

Why these checks exist:

- to stop invalid redemption requests
- to avoid negative balances
- to keep the wallet ledger correct

### Reward History And Admin View

Driver-side reward history is for the driver only.

Admin-side reward transaction history is for support and audit.

Difference:

- driver sees only their own balance movement
- admin can filter all drivers and users by date, source, coins, and booking

Why this separation exists:

- driver should only view their own money and reward flow
- admin needs a global view for reporting and disputes

### 9. Safety

Routes:

- `GET /api/v1/driverSafety/contacts`
- `POST /api/v1/driverSafety/contacts`
- `PUT /api/v1/driverSafety/contacts/:contactId`
- `DELETE /api/v1/driverSafety/contacts/:contactId`
- `PATCH /api/v1/driverSafety/contacts/:contactId/primary`
- `POST /api/v1/driverSafety/sos`
- `GET /api/v1/driverSafety/alerts`
- `GET /api/v1/driverSafety/alerts/history`
- `GET /api/v1/driverSafety/alerts/:alertId`

Contacts payload:

- `name` required
- `relationship` optional
- `countryCode` optional, normalized with `+` when present
- `phoneNo` required
- `isPrimary` optional on create and update
- `isActive` optional on update

SOS payload:

- `bookingId` optional
- `alertType` supports `SOS`, `CALL`, `SMS`, `SAFETY_REPORT`
- `latitude` optional
- `longitude` optional
- `note` optional

Backend rules:

- driver emergency contacts are now stored in dedicated driver-owned storage, not the passenger emergency contact table
- max `5` active contacts per driver
- duplicate phone numbers for the same driver are rejected after normalization
- first contact becomes primary automatically unless another primary is explicitly chosen later
- only one primary contact is allowed at a time
- primary contact can also be switched explicitly through dedicated primary endpoint
- deleting or deactivating the current primary contact promotes the next oldest active contact
- `contactId` must be a valid UUID
- `alertId` must be a valid UUID
- if `bookingId` is sent in SOS, it must belong to the authenticated driver
- alert history supports `page`, `limit`, and optional `bookingId` filtering

### 10. Bank Details

Routes:

- `GET /api/v1/driverBankDetails`
- `PUT /api/v1/driverBankDetails`
- `DELETE /api/v1/driverBankDetails`

Payload:

- `accountHolderName`
- `bankName`
- `accountNumber`
- `ifsc`
- `associatedPhoneNumber`
- `upiId`
- `isPrimary`

Notes:

- `PUT` is create/update through upsert
- `ifsc` and `associatedPhoneNumber` are required for account-number based bank details
- `upiId` can be omitted or sent as `null`
- `routingNumber` has been removed from the API and schema

### 11. Settings

Routes:

- `GET /api/v1/driverSettings`
- `PUT /api/v1/driverSettings`
- `POST /api/v1/driverSettings/reset`
- `DELETE /api/v1/driverSettings/end-of-day-destination`

Payload:

- `languageId` optional and must match an active language directory record
- `notificationSounds` optional boolean
- `backToBackTrips` optional boolean
- `endOfDayDestination` optional string; empty string is stored as `null`

Backend rules:

- settings are one row per driver and are auto-created on first fetch
- settings now reference admin-managed language directory through `languageId`
- response includes both `languageId` and embedded `language` object when selected
- inactive or missing language ids are rejected
- empty update bodies are rejected
- reset restores settings defaults: `languageId = null`, `endOfDayDestination = null`, `backToBackTrips = false`, `notificationSounds = true`
- dedicated delete endpoint clears only `endOfDayDestination`

### 12. Referral

Routes:

- `GET /api/v1/driverReferral`
- `GET /api/v1/driverReferral/summary`
- `GET /api/v1/driverReferral/history`
- `GET /api/v1/driverReferral/usage-history`

## Shared Dispatch And Worker

Main files:

- `src/api/v1/helper/common/dispatch/bookingDispatch.helper.js`
- `src/api/v1/helper/common/dispatch/driverMatcher.helper.js`
- `src/api/v1/helper/common/dispatch/driverRequestPayload.helper.js`
- `src/api/v1/services/bookingRequestWorker.service.js`
- `src/api/v1/services/workerLease.service.js`

Backend behavior:

- worker handles request expiry, scheduled dispatch, and stuck cleanup
- no-driver-found cleanup is explicit and emits terminal or non-terminal payloads
- worker lease supports safer multi-instance behavior when Redis is configured

## Current Testing Status

Validated:

- driver request fetch
- accept
- arrived
- OTP start
- complete
- pre-start cancel with redispatch
- no-show after arrived
- scheduled request accept flow
- socket active snapshot
- driver live location emit
- driver finance wallet, wallet history, earnings summary, and recent earnings
- driver safety contacts create, list, update, delete, primary switch, duplicate rejection, invalid-id validation, max-contact validation, SOS create, alert detail, and alert history reads
- driver settings update, clear end-of-day destination, and reset
- driver bank details get, upsert, and delete
- admin-to-driver vehicle flow: category create, driver vehicle create, vehicle document upload, admin document approval, admin vehicle approval, driver set active

## Known Limitations

- `arrivedAt` is schema-safe but not persisted as a dedicated field
- duplicate `/verify-otp` and `/start` route behavior remains as backward-compatible API shape
- richer driver active-trip payload for every service type can still be expanded later
- multiple payout methods are not supported yet; driver bank details are one record per driver
- safety dispatch currently stores alerts only; SMS/call/live-link fanout is still a future phase

## Main Code Map

- booking request:
  - `src/api/v1/helper/driver/Booking/bookingRequest.helper.js`
- booking lifecycle:
  - `src/api/v1/helper/driver/Booking/bookingLifecycle.helper.js`
- driver booking reads:
  - `src/api/v1/helper/driver/Booking/driverBooking.helper.js`
- driver realtime:
  - `src/api/v1/socket/socket.server.js`
- dispatch:
  - `src/api/v1/helper/common/dispatch/bookingDispatch.helper.js`
  - `src/api/v1/helper/common/dispatch/driverMatcher.helper.js`
