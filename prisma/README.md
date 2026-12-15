# Prisma @map Migration README

This file is the working checklist for the Prisma naming migration.

## Goal

- Keep the database stable.
- Make Prisma-side code easier to read with camelCase names.
- Use `@map` and `@@map` so the app can move without breaking existing tables or columns.
- Avoid hardcoded behavior changes while the migration is in progress.

## Rules

- Do not rename DB tables or columns blindly.
- Do not change enum storage values unless the migration explicitly requires it.
- Prefer Prisma field/model name changes first, then map them to the existing database names.
- Update application code only after the schema change is safe and generated.
- Keep compatibility wrappers only until all callers move to the new names.

## Migration Plan

### Phase 0: Inventory

- [x] Review `prisma/schema.prisma`
- [x] Identify existing `@map` and `@@map` coverage
- [x] Confirm the main areas that will be touched:
  - users and profiles
  - bookings and booking logs
  - driver and vehicle modules
  - admin document / notification / promo modules
  - pricing and settings modules
  - role/status enums used by code and API adapters

### Phase 1: Schema naming pass

- [x] Standardize one legacy Prisma field to camelCase where safe
  - [x] `DriverDocs.docid` -> `driverDocId`
- [x] Standardize passenger/driver primary ID fields to camelCase where safe
  - [x] `PassengerProfile.pid` -> `passengerId`
  - [x] `DriverProfile.did` -> `driverId`
- [x] Standardize permission model ID field to camelCase where safe
  - [x] `Permission.pid` -> `permissionId`
- [x] Standardize permission group ID field to camelCase where safe
  - [x] `PermissionGroup.pgid` -> `permissionGroupId`
- [x] Standardize country/language directory IDs to camelCase where safe
  - [x] `CountryDirectory.cid` -> `countryId`
  - [x] `LanguageDirectory.lid` -> `languageId`
- [x] Standardize booking IDs to camelCase where safe
  - [x] `Booking.bkid` -> `bookingId`
- [x] Standardize vehicle IDs to camelCase where safe
  - [x] `Vehicle.vhid` -> `vehicleId`
- [x] Standardize driver vehicle IDs to camelCase where safe
  - [x] `DriverVehicle.id` -> `driverVehicleId`
  - [x] `DriverVehicleApprovalLog.id` -> `driverVehicleApprovalLogId`
  - [x] `DriverVehicleComplianceDocument.id` -> `driverVehicleDocumentId`
  - [x] `DriverVehicleComplianceDocumentReviewLog.id` -> `driverVehicleDocumentReviewLogId`
- [x] Standardize pricing rule IDs to camelCase where safe
  - [x] `PricingRule.id` -> `pricingRuleId`
  - [x] `PricingRuleHistory.id` -> `pricingRuleHistoryId`
- [x] Standardize admin document config ID to camelCase where safe
  - [x] `AdminDocumentConfig.id` -> `documentConfigId`
- [x] Standardize admin notification campaign IDs to camelCase where safe
  - [x] `AdminNotificationCampaign.id` -> `notificationCampaignId`
  - [x] `AdminNotificationRecipient.id` -> `notificationRecipientId`
- [x] Standardize platform setting access ID to camelCase where safe
  - [x] `AdminPlatformSettingAccess.id` -> `platformSettingAccessId`
- [x] Add or preserve `@map` for snake_case database columns
- [x] Add or preserve `@@map` for snake_case table names
- [x] Keep relation fields readable and consistent

### Phase 2: Code refactor

- [ ] Update Prisma client usage across services, helpers, controllers, and formatters
- [ ] Update `select`, `include`, `where`, and `orderBy` references
- [ ] Update any zod schemas / DTOs / payload builders that depend on Prisma names
- [ ] Keep public API contracts camelCase

### Phase 3: Validation

- [x] Run `yarn prisma:validate`
- [x] Run `yarn prisma:generate`
- [x] Start the app and verify boot
- [x] Smoke test auth, booking, driver, admin, pricing, reward, and notification flows

### Phase 4: Cleanup

- [ ] Remove compatibility wrappers only after all imports are updated
- [ ] Remove old alias names that are no longer referenced
- [ ] Confirm there are no remaining typo imports or duplicate entrypoints

## Current Status

- Repo-wide functionality audit has been started and the app entry wiring has been reviewed.
- Directly mounted route groups in `src/api/v1/index.js` are accounted for and controller boundary identity usage has been normalized where needed.
- Promotional child routes are mounted through `src/api/v1/routes/admin/promotional/promotional.routes.js`, so the feature is active even though the child files are not mounted directly from the app entry.
- `commission` was a real gap and is now mounted from the app entry.
- `notificationTemplate` now uses the existing `AdminCommunicationTemplate` Prisma model and is no longer blocked by schema absence.
- Merchant info pages now live under `src/api/v1/routes/merchant/infoPages/` and the admin infoPage mount has been removed.
- There is no repo test suite beyond the placeholder `yarn test`; validation currently relies on `node --check` and `yarn prisma:validate`.
- A lightweight smoke runner is now available via `yarn smoke`; it starts the app on an ephemeral port and checks that key mounted routes do not fall through to `404`.
- The smoke harness now seeds minimal pricing and master data, then exercises normal, rental, outstation, airport, and parcel booking flows end-to-end.
- The smoke harness also drives a real driver acceptance path so the normal ride flow reaches `driverBooking/active` in the same run.
- The smoke harness now covers booking socket edge cases for `booking.no_driver_found`, passenger `booking.cancelled`, and `booking.unsubscribe`, alongside the existing booking request and lifecycle socket events.
- The smoke harness now covers country, city, and state directory create, list, details, update, bulk upload, and cleanup.
- The smoke harness now covers city directory create, list, details, update, status, dropdown, bulk upload, and cleanup.
- The smoke harness now covers market country create, list, details, update, status, available countries, and cleanup.
- The smoke harness now covers language directory create, list, details, update, status, dropdown, and cleanup.
- The smoke harness now covers service type list, details, dropdown, update, status, and cleanup.
- The smoke harness now covers vehicle category list, details, dropdown, by-vehicle-type, update, status, create, and cleanup.
- The smoke harness now covers manage vehicle document list, summary, get, logs, reject, request reupload, approve, and vehicle approve/reject cleanup.
- The smoke harness now covers manageUsers create, list, detail, update, block, and unblock flows.
- The smoke harness now covers manageUsers export, ride history, and wallet transaction export flows.
- The smoke harness now covers manageDrivers create, list, detail, update, block, and unblock flows.
- The smoke harness now covers manageDrivers export and ride history export flows.
- The smoke harness now covers admin bookings list and details against seeded booking data.
- The smoke harness now covers admin bookings manual booking, driver assign, and status update / cancel flows.
- The smoke harness now covers admin bookings export.
- The smoke harness now covers merchant infoPage add, list, get, update, and delete flows.
- The smoke harness now covers notificationCampaign add, list, get, update, run, and delete flows.
- The smoke harness now covers promocode add, list, details, update, status, and delete flows through `/v1/promotional/promocode`.
- The smoke harness now covers referral settings and usage-history flows through `/v1/promotional/referral`.
- The smoke harness now covers banner add, list, details, update, status, and delete flows through `/v1/promotional/banner`.

- Schema inventory is reviewed.
- Existing mapping coverage is already strong.
- The first safe field rename has started with `DriverDocs`.
- Passenger and driver profile IDs are now on camelCase field names.
- Permission master ID is now camelCase too.
- Permission group ID is now camelCase too.
- Country and language directory IDs are now camelCase too.
- Booking IDs have been renamed to `bookingId` in schema and source usage; the slice is in progress.
- Vehicle IDs have been renamed to `vehicleId` in schema and source usage; the slice is in progress.
- Driver vehicle IDs have been renamed to explicit camelCase names in schema and source usage.
- Driver vehicle document IDs are now camelCase in schema and source usage.
- Pricing rule IDs are now camelCase in schema and core pricing source usage; the slice is in progress.
- Pricing history IDs are now camelCase in schema and core pricing source usage.
- Admin document config and notification campaign IDs are now camelCase in schema and source usage.
- Admin document config helpers and notification campaign helpers are now aligned with the renamed IDs.
- Platform setting access IDs are now camelCase in schema and helper usage.
- `AdminCommunicationTemplate` is the active Prisma model for notification templates.
- Repo-wide `.iss` scan currently shows no Inno Setup script file in this repository; if one is added later, it should be tracked in the same migration checklist.
- `controller/admin/setting` and `helper/admin/notification` naming were tightened further with explicit camelCase exports and local naming polish.
- Notification campaign helper now uses camelCase Prisma field names for passenger/driver profile lookups.
- Revenue settlement helper uses a clearer camelCase local helper name now.
- Driver booking and lifecycle formatters now expose `passengerId` and `vehicleId` instead of legacy nested ids.
- Driver status select formatter now uses `driverId`.
- Admin manageUsers, manageDrivers, and admin booking formatters now use camelCase `passengerId` / `driverId` references for the slices updated in this pass.
- Driver settings, referral, and bank detail helpers now read `validation.data.driverId` instead of legacy `did`.
- Driver document, safety, and driver context helpers now read `driverId` instead of legacy `did`.
- Passenger helper, booking UI rules, booking dispatch/lifecycle, and admin booking helper slices now use camelCase `passengerId` / `driverId` references.
- Repo-wide `pid` / `did` legacy refs in `src/api/v1` are now cleared; the remaining work is broader schema/pass naming polish if needed.
- Admin commission, promocode rules, info page, and revenue helpers now use `requestData` instead of `requestsObject`.
- `platformSetting.helper.js` now uses `requestData` / `requestData`-style naming throughout the helper surface.
- Auth middleware, Firebase middleware, and socket server now use camelCase `userId` aliases at the boundary where the app decodes or stores identity context.
- Auth middleware now binds `req.userId` directly from the decoded camelCase identity alias, Firebase middleware uses `firebaseUserId`, and socket server uses `socketUserId`.
- Driver profile and driver finance helpers now use `userId` aliases for their local identity variables while keeping Prisma `uid` fields stable.
- User helper, user profile formatters, onboarding draft formatter, and driver safety helper now use camelCase local identity aliases instead of raw `uid`.
- User passenger, ride timeline, and wallet/payment profile helpers now use local `userId` aliases at the call sites touched in this pass.
- User ride helpers for ride booking, rental, outstation, airport, and parcel now use a shared `resolveUserId(user)` camelCase helper at the call sites touched in this pass.
- User profile helper now uses a local `userId` alias while keeping Prisma `uid` lookups intact for the `User` model.
- Driver-side helpers for context, referral, bank details, settings, safety, finance, document, vehicle document, and profile now use a shared `resolveDriverId(user)` camelCase helper at the call sites touched in this pass.
- Admin manageUsers and manageDrivers create / approval audit paths now use clearer local `createdUserId`, `createdDriverId`, and `resolveAdminUserId(adminUser)` aliases.
- Driver profile registration now uses a local `createdDriverId` alias for the newly created user/driver record.
- manageUsers and manageDrivers helper entrypoints now use clearer `targetUserId` / `targetDriverId` style signatures for the renamed detail/update/block flows.
- manageDrivers action payloads now expose `driverId` instead of legacy `id`, with `id` still accepted as a backward-compatible fallback.
- Admin commission routes are now mounted in the app entry and commission controllers use the `req.userId` boundary alias.
- `notificationTemplate` controller now maps to `AdminCommunicationTemplate` and is mounted in the app entry.
- Current state is stabilized at the code-boundary level; schema cutover is intentionally deferred until the repo-wide contract audit and smoke tests are complete.
- Validation used for this stabilization pass: `node --check` on touched files and `yarn prisma:validate`.
- Large-scale smoke coverage now reaches the full user-to-driver normal ride path plus rental, outstation, airport, and parcel booking creation.
- Booking socket smoke now covers `socket.ready`, `booking.active.snapshot`, `driver.active.snapshot`, `booking.searching`, `driver.request.new`, `driver.request.updated`, `driver.location.updated`, `driver.booking.updated`, `booking.driver_assigned`, `booking.driver_arrived`, `booking.trip_started`, `booking.trip_completed`, `booking.driver_cancelled`, `booking.driver_no_show`, `booking.return_trip_started`, `booking.no_driver_found`, passenger `booking.cancelled`, and `booking.unsubscribe`.
- Admin manageUsers and manageDrivers smoke coverage now includes list, detail, update, block, unblock, and export/read-history paths.
- Platform settings smoke now covers seed, add, list, features, get, update, toggle, history, access assign/revoke, and cleanup.
- Admin bookings smoke coverage now includes list, details, manual booking, driver assign, status update / cancel, and export flows.
- Driver vehicle smoke now covers create, list, approved/pending/active lists, update, default, active attempt, and delete.
- Driver vehicle document smoke now covers configs, upsert, summary, logs, resubmit, and cleanup.
- Driver finance smoke now covers wallet, wallet history, reward history, redeem reward coins, and earnings summary/recent.
- Driver safety smoke now covers emergency contacts CRUD, SOS creation, alert lookup, and alert history.
- Driver bank details smoke now covers get, upsert, update, delete, and post-delete verification.
- Driver settings smoke now covers get, upsert, clear end-of-day destination, reset, and post-reset verification.
- Driver referral smoke now covers summary and fallback summary route.
- Driver document smoke now covers configs, upsert, summary, logs, resubmit, and cleanup.
- Common location smoke now covers states/cities lookup, onboarding draft save, address save, and recent addresses.
- Content smoke now covers published pages list and page detail by slug.
- Review smoke now covers submit, skip, and target lookup.
- Country directory smoke now covers create, list, details, update, status, dropdown, bulk upload, and cleanup.
- Platform settings smoke now covers end-to-end CRUD plus access management.
- Firebase-backed user HTTP smoke is still skipped in this workspace because no `SMOKE_FIREBASE_ID_TOKEN` is available locally.
- The smoke harness now contains a Firebase-token user HTTP path that exercises `/v1/profile`, `/v1/ride/*`, `/v1/rental/*`, `/v1/outstation/*`, `/v1/airport/*`, and `/v1/parcel/*` when a valid token is supplied.
- The Firebase HTTP path is opt-in via `--firebase`, so the default smoke run stays lightweight unless the token-based user flow is explicitly requested.
- Auth smoke now covers `/v1/auth/phone/test-login` for admin/passenger/driver and `/v1/auth/signout` with revocation invalidation backed by the new `RevokedToken` table.
- Auth smoke also covers `signup-email`, `verify-email-otp`, `signin-email`, `forgot/password/link`, `forgot/password/verify-token`, and `forgot/password` using captured mail payloads in the local smoke harness.
- `driverBooking/history` and `driverBooking/scheduled` may still return `404` in the smoke when no matching history exists, and the harness treats that as a skip rather than a failure.
- Driver controller request identity lookups now use `req.userId` at the boundary instead of the older `req.user?.uid || req.user?.id` fallback.

## Final Audit Snapshot

### Green

- App boots cleanly.
- Prisma validates cleanly.
- Commission route is mounted and responds.
- Normal ride smoke reaches driver acceptance and `driverBooking/active`.
- Driver booking smoke now covers accept, reject, scheduled, arrived, start, start-return, no-show, complete, and cancel branches with seeded state.
- Driver booking smoke now also verifies the non-accepting driver socket receives `driver.request.removed` after dispatch acceptance.
- Driver vehicle smoke now covers create, list, approved/pending/active lists, update, default, active attempt, and delete.
- Driver vehicle document smoke now covers configs, upsert, summary, logs, resubmit, and cleanup.
- Rental, outstation, airport, and parcel booking creation succeed in the large smoke.
- Driver finance, driver safety, and driver bank details smoke are now covered end-to-end.
- Driver settings smoke is now covered end-to-end.
- Driver referral smoke is now covered end-to-end.
- Driver document smoke is now covered end-to-end.
- Common location smoke is now covered end-to-end.
- Content smoke is now covered end-to-end.
- Promo smoke is now covered end-to-end.
- Vehicle smoke is now covered end-to-end.
- Admin document smoke is now covered end-to-end.
- Revenue smoke is now covered end-to-end.
- Commission smoke is now covered end-to-end.
- Notification campaign smoke is now covered end-to-end.
- Pricing smoke is now covered end-to-end.
- Country directory smoke is now covered end-to-end.
- City directory smoke is now covered end-to-end.
- State directory smoke is now covered end-to-end.
- Market country smoke is now covered end-to-end.
- Language directory smoke is now covered end-to-end.
- Service type smoke is now covered end-to-end.
- Vehicle category smoke is now covered end-to-end.
- Review smoke is now covered end-to-end.
- Driver status, driver profile, booking request, driver safety, and admin wiring are reachable.

### Conditional

- Firebase user HTTP smoke requires `SMOKE_FIREBASE_ID_TOKEN` or `SMOKE_FIREBASE_TOKEN`.
- `driverBooking/history` and `driverBooking/scheduled` return `404` when no matching active data exists, which the smoke treats as a skip.
- Some admin list endpoints return `400` without the required filters or body payloads; the smoke treats this as route reachability, not a functional failure.

### Blocked

- `notificationTemplate` is no longer schema-blocked.
- The next practical step is a controlled schema-by-schema naming pass.
- If a new `.iss` installer script is added later, it should be tracked alongside this same checklist.

## Audit Notes

### Active route groups reviewed

- Admin routes: document, revenue, commission, setting, promotional, promocode, notificationCampaign, vehicleCategory, serviceType, manageVehicles, countryDirectory, cityDirectory, stateDirectory, marketCountry, languageDirectory, manageUsers, manageDrivers, bookings, reports, rbac
- Merchant routes: auth, dashboard, bookings, vehicles, users, drivers, document-rules, promotional, audit-logs, pricing, infoPage
- User routes: user, passenger, auth, location, profile, content, promo, ride, rideTimeline, pricingLookup, review, airport, rental, outstation, vehicle, parcel
- Driver routes: driver, driverStatus, driverVehicle, driverVehicleDocument, bookingRequest, driverBooking, driverFinance, driverSafety, driverBankDetails, driverSettings, driverReferral, driverDocument

### Blocked or deferred items

- `notificationTemplate` route/controller/helper chain now uses the existing `AdminCommunicationTemplate` schema model.
- Full schema cutover for `User.uid` and other root identity fields is deferred until functionality smoke tests are available.
- Direct app entry rename sweeps are paused; only boundary consistency fixes and audit-driven corrections should continue.
- No promotional child smoke buckets remain open.

## Suggested Working Order

1. `User`, `PassengerProfile`, `DriverProfile`
2. `Booking`, `BookingRequest`, `BookingStatusLog`
3. `DriverVehicle`, `DriverVehicleComplianceDocument`
4. `AdminDocumentConfig`, `AdminNotificationCampaign`, `AdminPlatformSetting`
5. `PricingRule`, `PricingRuleHistory`
6. Remaining support tables and enums

## Open Smoke Coverage

### User-side flows conditionally available

- `auth`
  - `social`
  - `firebase-signin`

All other user-side flows in the smoke harness are now covered.

### Driver-side flows

All driver-side flows in the smoke harness are now covered.

### Admin-side flows

All admin-side flows in the smoke harness are now covered.
The only admin/settings nuance left in the latest smoke run is a conditional warning on `platformSetting scoped get` for the smoke-seeded custom key.

### Blocked / conditional

- `notificationTemplate` is no longer blocked.
- Firebase-backed user HTTP smoke only runs when `--firebase` is passed and a valid `SMOKE_FIREBASE_ID_TOKEN` or `SMOKE_FIREBASE_TOKEN` is supplied.
- Social auth smoke only runs when `--social` is passed and a valid `SMOKE_SOCIAL_ID_TOKEN`, `SMOKE_FIREBASE_ID_TOKEN`, or `SMOKE_FIREBASE_TOKEN` is supplied.
- `platformSetting scoped get` can still warn for the custom smoke-seeded key even though the admin access list, access assignment, scoped list, and cleanup paths pass.
- `driverBooking/history` and `driverBooking/scheduled` are now covered by the smoke harness with seeded state in the same run.
- `promotional/milestone` is now covered by the smoke harness and the promotional backlog is fully green.
- `auth.social` and `auth.firebase-signin` are intentionally opt-in smoke paths, not default-run blockers.

## Smoke Execution Order

Use this order when we continue expanding smoke coverage:

1. `auth`
2. `profile`
3. `commonLocation`
4. `ride` and booking flows
5. `driverBooking` acceptance and lifecycle
6. `driverVehicle` and `driverVehicleDocument`
7. `driverFinance`, `driverSafety`, `driverSettings`, `driverReferral`, `driverBankDetails`
8. Admin modules:
   - `commission`
   - `revenue`
   - `pricing`
   - `bookings`
   - `reports`
   - `document`
   - `notificationCampaign`
   - `promotional`
   - `marketCountry`, `languageDirectory`, `serviceType`, `vehicleCategory`
9. Conditional Firebase user HTTP run with `--firebase`

## Opt-in Auth Smoke

Use these commands when you want the conditional auth paths:

- `node scripts/smoke.mjs --firebase`
- `node scripts/smoke.mjs --social`
- `node scripts/smoke.mjs --firebase --social`

Required env inputs:

- `SMOKE_FIREBASE_ID_TOKEN` or `SMOKE_FIREBASE_TOKEN` for Firebase-backed auth paths
- `SMOKE_SOCIAL_ID_TOKEN` for social auth, or reuse the Firebase token envs as a fallback

## Rollback Rule

- If a schema change causes generation or runtime failures, revert only the current phase and keep the previous compatibility layer until the next pass is ready.
