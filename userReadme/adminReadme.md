# Admin Module README

This file documents the current admin-side backend modules, mounted route groups, and the current security posture.

Assumption: the v1 router is mounted at `/api/v1`.

## Core Rules

- Admin modules are configuration and operational-control modules.
- `Booking` remains the source of truth even for admin intervention.
- Admin routes are now protected with `auth + ADMIN role`.
- Admin config drives pricing, promo, referral, directory, and operational rules.

## Security

Admin route groups are mounted behind:

- `authMiddleware`
- `requireRole(['ADMIN'])`

This means:

- unauthenticated request returns `401`
- authenticated non-admin request returns `403`

Protected admin route groups:

- `/api/v1/document`
- `/api/v1/revenue`
- `/api/v1/setting`
- `/api/v1/promotional`
- `/api/v1/adminRule`
- `/api/v1/infoPage`
- `/api/v1/notificationCampaign`
- `/api/v1/vehicleCategory`
- `/api/v1/serviceType`
- `/api/v1/manageVehicles`
- `/api/v1/pricing`
- `/api/v1/countryDirectory`
- `/api/v1/marketCountry`
- `/api/v1/languageDirectory`
- `/api/v1/manageUsers`
- `/api/v1/manageDrivers`
- `/api/v1/admin/bookings`
- `/api/v1/reports`

## Admin Modules

### 1. Document Configuration

Routes:

- `POST /api/v1/document/add`
- `POST /api/v1/document/update`
- `PATCH /api/v1/document/status/:id`
- `GET /api/v1/document/get/:id`
- `GET /api/v1/document/all`
- `GET /api/v1/document/type-options`
- `DELETE /api/v1/document/delete/:id`

### 2. Revenue Model

Routes:

- `GET /api/v1/revenue`
- `GET /api/v1/revenue/commission`
- `PATCH /api/v1/revenue/commission`
- `GET /api/v1/revenue/platform-fee-gst`
- `PATCH /api/v1/revenue/platform-fee-gst`

Use cases:

- admin-side commission rate configuration
- admin-side GST details for commission and platform fee
- platform fee and invoice metadata setup for later payout/fare wiring
- revenue commission is the single source of truth for commission configuration

### 3. Platform Settings

Routes:

- `POST /api/v1/setting/add`
- `POST /api/v1/setting/update`
- `GET /api/v1/setting/get/:id`
- `GET /api/v1/setting/all`
- `DELETE /api/v1/setting/delete/:id`

Cash payment settings:

- `payment.cash_payments` enables or disables cash rides globally
- `payment.cash_min_wallet_balance` sets the minimum driver wallet balance required to accept a cash ride
- the minimum-balance value is typically stored as a setting payload such as `{ "minWalletBalance": 500 }`
- this rule is enforced on the driver accept flow, so admins can tune it without a code deploy
- cash collection is settled separately from trip completion and is tracked by booking state fields

### 4. Promotional Management

Mounted groups:

- `/api/v1/promotional/promocode`
- `/api/v1/promotional/referral`
- `/api/v1/promotional/banner`

Use cases:

- promo lifecycle management
- referral config management
- banner visibility and campaign controls

### 5. Admin Rules

Routes:

- `POST /api/v1/adminRule/add`
- `POST /api/v1/adminRule/update`
- `GET /api/v1/adminRule/get/:id`
- `GET /api/v1/adminRule/all`
- `DELETE /api/v1/adminRule/delete/:id`

### 6. Info Pages

Routes:

- `POST /api/v1/infoPage/add`
- `POST /api/v1/infoPage/update`
- `GET /api/v1/infoPage/get/:id`
- `GET /api/v1/infoPage/all`
- `DELETE /api/v1/infoPage/delete/:id`

### 7. Notification Campaigns

Routes:

- `POST /api/v1/notificationCampaign/add`
- `POST /api/v1/notificationCampaign/update`
- `GET /api/v1/notificationCampaign/get/:id`
- `GET /api/v1/notificationCampaign/all`
- `DELETE /api/v1/notificationCampaign/delete/:id`
- `POST /api/v1/notificationCampaign/run/:id`

Important note:

- notification template route file exists in code but is still not mounted in `src/api/v1/index.js`

### 8. Vehicle And Service Catalog

Vehicle category:

- `POST /api/v1/vehicleCategory/create`
- `PUT /api/v1/vehicleCategory/update`
- `GET /api/v1/vehicleCategory/details`
- `GET /api/v1/vehicleCategory/get-all`
- `PATCH /api/v1/vehicleCategory/change-status`
- `DELETE /api/v1/vehicleCategory/delete`
- `GET /api/v1/vehicleCategory/dropdown`
- `GET /api/v1/vehicleCategory/by-vehicle-type`

Service type:

- `POST /api/v1/serviceType/create`
- `PUT /api/v1/serviceType/update`
- `GET /api/v1/serviceType/details`
- `GET /api/v1/serviceType/get-all`
- `PATCH /api/v1/serviceType/change-status`
- `DELETE /api/v1/serviceType/delete`
- `GET /api/v1/serviceType/dropdown`

Manage vehicle approval:

- `GET /api/v1/manageVehicles/documents/list`
- `GET /api/v1/manageVehicles/documents/summary`
- `GET /api/v1/manageVehicles/documents/:documentId`
- `GET /api/v1/manageVehicles/documents/:documentId/logs`
- `PATCH /api/v1/manageVehicles/documents/:documentId/approve`
- `PATCH /api/v1/manageVehicles/documents/:documentId/reject`
- `PATCH /api/v1/manageVehicles/documents/:documentId/request-reupload`
- `PATCH /api/v1/manageVehicles/approve`
- `PATCH /api/v1/manageVehicles/reject`

Vehicle approval rules:

- vehicle category must be active before driver can use it
- required vehicle document configs use `targetType = VEHICLE`
- vehicle approval is blocked until all required vehicle documents are approved
- if there are no required vehicle document configs, vehicle document gate is treated as passed
- approved vehicles are marked `approvalStatus = APPROVED`, `operationalStatus = ACTIVE`, and `isOnlineEligible = true`

### 9. Pricing

Pricing module:

- `GET /api/v1/pricing/catalog`
- `GET /api/v1/pricing/template`
- `POST /api/v1/pricing/create`
- `GET /api/v1/pricing/list`
- `GET /api/v1/pricing/details/:id`
- `PUT /api/v1/pricing/update/:id`
- `PATCH /api/v1/pricing/status/:id`
- `DELETE /api/v1/pricing/delete/:id`
- `POST /api/v1/pricing/clone`
- `GET /api/v1/pricing/history/:pricingRuleId`
- `GET /api/v1/pricing/history/details/:historyId`
- `POST /api/v1/pricing/restore/:historyId`

Pricing docs:

- [`userReadme/pricingReadme.md`](./pricingReadme.md)
- this document captures the centralized global, state, and city pricing model

### 10. Directories

Country:

- `POST /api/v1/countryDirectory/create`
- `PUT /api/v1/countryDirectory/update`
- `GET /api/v1/countryDirectory/details`
- `GET /api/v1/countryDirectory/get-all`
- `PATCH /api/v1/countryDirectory/change-status`
- `DELETE /api/v1/countryDirectory/delete`
- `POST /api/v1/countryDirectory/bulk-upload`

State:

- `POST /api/v1/stateDirectory/create`
- `PUT /api/v1/stateDirectory/update`
- `GET /api/v1/stateDirectory/details`
- `GET /api/v1/stateDirectory/get-all`
- `DELETE /api/v1/stateDirectory/delete`
- `POST /api/v1/stateDirectory/bulk-upload`

City:

- `POST /api/v1/cityDirectory/create`
- `PUT /api/v1/cityDirectory/update`
- `GET /api/v1/cityDirectory/details`
- `GET /api/v1/cityDirectory/get-all`
- `PATCH /api/v1/cityDirectory/change-status`
- `DELETE /api/v1/cityDirectory/delete`
- `POST /api/v1/cityDirectory/bulk-upload`
- `GET /api/v1/cityDirectory/dropdown`

Market country:

- `POST /api/v1/marketCountry/create`
- `PUT /api/v1/marketCountry/update`
- `GET /api/v1/marketCountry/details`
- `GET /api/v1/marketCountry/get-all`
- `PATCH /api/v1/marketCountry/change-status`
- `DELETE /api/v1/marketCountry/delete`

Language:

- `POST /api/v1/languageDirectory/create`
- `PUT /api/v1/languageDirectory/update`
- `GET /api/v1/languageDirectory/details`
- `GET /api/v1/languageDirectory/get-all`
- `PATCH /api/v1/languageDirectory/change-status`
- `DELETE /api/v1/languageDirectory/delete`

### 11. Manage Users

Routes:

- `GET /api/v1/manageUsers/get-all`
- `POST /api/v1/manageUsers/create`
- `GET /api/v1/manageUsers/details`
- `PUT /api/v1/manageUsers/update`
- `PATCH /api/v1/manageUsers/block`
- `PATCH /api/v1/manageUsers/unblock`
- `GET /api/v1/manageUsers/export`
- `GET /api/v1/manageUsers/ride-history`
- `GET /api/v1/manageUsers/ride-history/export`
- `GET /api/v1/manageUsers/wallet-transactions`
- `GET /api/v1/manageUsers/wallet-transactions/export`

### 12. Manage Drivers

Routes:

- `GET /api/v1/manageDrivers/get-all`
- `POST /api/v1/manageDrivers/create`
- `GET /api/v1/manageDrivers/details`
- `GET /api/v1/manageDrivers/documents/list`
- `GET /api/v1/manageDrivers/documents/summary`
- `GET /api/v1/manageDrivers/documents/:documentId`
- `GET /api/v1/manageDrivers/documents/:documentId/logs`
- `PUT /api/v1/manageDrivers/update`
- `GET /api/v1/manageDrivers/export`
- `GET /api/v1/manageDrivers/ride-history`
- `GET /api/v1/manageDrivers/ride-history/export`
- `PATCH /api/v1/manageDrivers/documents/:documentId/approve`
- `PATCH /api/v1/manageDrivers/documents/:documentId/reject`
- `PATCH /api/v1/manageDrivers/documents/:documentId/request-reupload`
- `PATCH /api/v1/manageDrivers/approve`
- `PATCH /api/v1/manageDrivers/reject`
- `PATCH /api/v1/manageDrivers/block`
- `PATCH /api/v1/manageDrivers/unblock`

### 13. Admin Bookings

Routes:

- `GET /api/v1/admin/bookings/get-all`
- `GET /api/v1/admin/bookings/scheduled/get-all`
- `GET /api/v1/admin/bookings/details`
- `POST /api/v1/admin/bookings/manual-booking`
- `PATCH /api/v1/admin/bookings/assign-driver`
- `PATCH /api/v1/admin/bookings/update-status`
- `PATCH /api/v1/admin/bookings/update`
- `PATCH /api/v1/admin/bookings/cancel`
- `GET /api/v1/admin/bookings/export`

Backend behavior:

- admin can intervene on central booking record
- manual booking supports multiple service types
- booking status changes and cancellations write booking status logs

### 14. Reports

Mounted:

- `/api/v1/reports`

Purpose:

- reporting and exports for operations and business visibility

## Cross-Module Notes

- promo, referral, and pricing config directly affect user and driver runtime behavior
- booking lifecycle hardening on driver and user side improves admin booking reads too
- admin security is now stricter at route mount level instead of relying on controller assumptions
- admin vehicle category and document configuration now drive driver vehicle approval and activation

## Known Gaps

- notification template routes still need mount if admin UI will use them
- repo does not yet show a separate fine-grained admin permission middleware beyond `ADMIN` role guard
- deeper employee or sub-admin permission layering can be added later if needed
- pricing module was intentionally left for a later pass

## Current Testing Status

Validated:

- admin auth/role protection for non-pricing admin reads
- document config creation for required vehicle documents
- vehicle category creation and details
- vehicle approval blocking when required document is missing
- vehicle document approval
- vehicle approval after document approval
- approved vehicle activation by driver

## Reward, Referral, And Milestone Admin Docs

The promotional admin module now controls three reward-related areas:

- reward settings
- referral settings
- milestone rules and history

### 1. Reward Settings

Routes:

- `GET /api/v1/promotional/reward/settings`
- `PUT /api/v1/promotional/reward/update-settings`
- `GET /api/v1/promotional/reward/transactions`

Data admin provides:

- `coinsPerRupee`
- `maxCoinsPerApply`
- `maxCoinsPerDay`
- `maxDiscountPercentPerApply`
- `isRedemptionEnabled`

Why admin provides it:

- to define how reward coins convert into rupees
- to control how many coins can be used per booking
- to prevent daily overuse or abuse
- to turn redemption on or off without code changes

Who sends the data:

- admin panel sends the configuration
- backend stores the setting and applies it everywhere automatically

What the reward transaction history shows:

- credit and debit entries
- source type such as referral, milestone, redemption, manual, or adjustment
- booking reference when a coin movement is tied to a booking
- balance after the transaction

Why admin needs this:

- audit support
- fraud investigation
- customer support checks
- settlement verification

### 2. Referral Settings

Routes:

- `GET /api/v1/promotional/referral/settings`
- `PUT /api/v1/promotional/referral/update-settings`
- `GET /api/v1/promotional/referral/records`

Data admin provides:

- `referrerBonusCoins`
- `refereeBonusCoins`
- `minRidesForActivation`
- `maxReferralsPerUser`
- `isEnabled`

Why admin provides it:

- referral reward amount is a business rule
- activation threshold decides when coins are actually granted
- per-user cap protects the program from abuse

Who sends the data:

- admin panel sets the rule
- backend snapshots those values into each referral record at creation time

What referral records show:

- referrer and referee identities
- referral type
- reward status
- snapshot coins
- activation ride count
- reward time

Why admin needs this:

- to know which referrals are pending or credited
- to verify which rule was active when the referral started
- to support disputes without losing old rule context

### 3. Milestone Rules And History

Routes:

- `GET /api/v1/promotional/milestone/list`
- `POST /api/v1/promotional/milestone/create`
- `PUT /api/v1/promotional/milestone/update`
- `DELETE /api/v1/promotional/milestone/delete`
- `GET /api/v1/promotional/milestone/achievements`

Data admin provides:

- `ownerType` such as `USER` or `DRIVER`
- `metricType` such as `COMPLETED_RIDES`
- `threshold`
- `coins`
- `isActive`

Why admin provides it:

- threshold defines the milestone target
- metric type defines what is being counted
- coins define the reward amount
- active flag lets admin pause a rule without deleting it

Who sends the data:

- admin panel creates and updates the milestone rule
- backend evaluates completed rides against the active rules at runtime

What milestone achievements show:

- which rule was hit
- which user or driver earned it
- how many coins were granted
- what progress snapshot triggered the award

Why admin needs this:

- to see which reward slabs are working
- to track user and driver progress
- to make reporting easier
- to avoid duplicate milestone awards

### Suggested Admin Usage Pattern

Use these filters in history screens:

- date range
- user id or driver id
- source type
- status
- coins range
- search text
- page and limit

Logic behind the filters:

- date range helps with audits and campaign review
- user or driver filter helps support teams locate one account
- source type and status narrow down the reward path
- coins range helps find high-value payouts
- search helps with human lookup by name, booking, or reference
