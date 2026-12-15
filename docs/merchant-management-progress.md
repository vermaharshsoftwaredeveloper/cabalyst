# Merchant Management Progress

This document tracks the current implementation status for the merchant management shift.

## What Changed

We moved from a merchant subscription/package direction to a merchant management platform.

### Completed So Far

- Merchant tenant schema added.
- Merchant feature access model added.
- Merchant audit log model added.
- Merchant-owned vehicle model now carries `merchantId` and block state.
- Merchant-owned document rule and document submission models added.
- `User` and `UserSession` now carry `merchantId`.
- Merchant roles added:
  - `MERCHANT_OWNER`
  - `MERCHANT_ADMIN`
  - `MERCHANT_STAFF`
- Platform merchant CRUD module added.
- Merchant block/unblock/delete flow added.
- Merchant feature assignment flow added.
- Merchant context middleware added.
- Auth/session/token flow now carries merchant context.
- Public auth endpoints now reject merchant roles.
- Socket auth now exposes `merchantId`.
- Prisma schema validated.
- Prisma client generated successfully.
- Merchant management migration created and applied.
- Phase 4 merchant panel route tree started.
- Merchant auth and dashboard foundation added.
- Merchant manageUsers and manageDrivers modules are now moved under merchant namespace wrappers.
- Admin manageUsers/manageDrivers route mounts have been removed from the root router.

## Files Added

- `src/api/v1/constants/merchant.constant.js`
- `src/api/v1/constants/merchantPortalMessage.constant.js`
- `src/api/v1/constants/merchantMessage.constant.js`
- `src/api/v1/helper/admin/manageMerchants/manageMerchants.helper.js`
- `src/api/v1/helper/merchant/manageUsers/manageUsers.helper.js`
- `src/api/v1/helper/merchant/manageDrivers/manageDrivers.helper.js`
- `src/api/v1/helper/merchant/auth/merchantAuth.helper.js`
- `src/api/v1/helper/merchant/dashboard/merchantDashboard.helper.js`
- `src/api/v1/controller/admin/manageMerchants/manageMerchants.controller.js`
- `src/api/v1/controller/merchant/manageUsers/manageUsers.controller.js`
- `src/api/v1/controller/merchant/manageDrivers/manageDrivers.controller.js`
- `src/api/v1/controller/merchant/auth/merchantAuth.controller.js`
- `src/api/v1/controller/merchant/dashboard/merchantDashboard.controller.js`
- `src/api/v1/routes/admin/manageMerchants/manageMerchants.routes.js`
- `src/api/v1/routes/merchant/merchant.routes.js`
- `src/api/v1/routes/merchant/auth/merchantAuth.routes.js`
- `src/api/v1/routes/merchant/dashboard/merchantDashboard.routes.js`
- `src/api/v1/routes/merchant/users/merchantUsers.routes.js`
- `src/api/v1/routes/merchant/drivers/merchantDrivers.routes.js`
- `src/api/v1/routes/merchant/bookings/merchantBookings.routes.js`
- `src/api/v1/routes/merchant/vehicles/merchantVehicles.routes.js`
- `src/api/v1/routes/merchant/documentRules/merchantDocumentRules.routes.js`
- `src/api/v1/middlewares/merchant.middleware.js`
- `src/api/v1/constants/merchantVehicleMessage.constant.js`
- `src/api/v1/constants/merchantDocumentMessage.constant.js`
- `src/api/v1/helper/merchant/vehicles/merchantVehicles.helper.js`
- `src/api/v1/helper/merchant/documentRules/merchantDocumentRules.helper.js`
- `src/api/v1/helper/merchant/audit/merchantAudit.helper.js`
- `src/api/v1/helper/common/document/merchantDocumentRules.helper.js`
- `src/api/v1/controller/merchant/vehicles/merchantVehicles.controller.js`
- `src/api/v1/controller/merchant/documentRules/merchantDocumentRules.controller.js`
- `src/api/v1/formatters/merchant/document/merchantDocument.formatter.js`
- `doc/storybook/module-wise/merchant/document-rules.mdx`

## Files Updated

- `prisma/schema.prisma`
- `src/api/v1/index.js`
- `src/api/v1/constants/rbac.constant.js`
- `src/api/v1/constants/userMessage.constant.js`
- `src/api/v1/formatters/user/auth/auth.formatter.js`
- `src/api/v1/helper/rbac/rbac.helper.js`
- `src/api/v1/helper/auth/session.helper.js`
- `src/api/v1/utills/jwt.js`
- `src/api/v1/middlewares/auth.middleware.js`
- `src/api/v1/middlewares/firebaseAuth.middleware.js`
- `src/api/v1/socket/socket.server.js`
- `src/api/v1/helper/user/auth/auth.helper.js`
- `src/api/v1/controller/user/auth/auth.controller.js`
- `src/api/v1/index.js`
- `src/api/v1/helper/admin/bookings/bookings.helper.js`
- `src/api/v1/controller/admin/bookings/bookings.controller.js`
- `src/api/v1/routes/merchant/bookings/merchantBookings.routes.js`
- `src/api/v1/helper/common/dispatch/driverMatcher.helper.js`
- `src/api/v1/socket/socket.server.js`
- `src/api/v1/helper/user/ride/rideBooking.helper.js`
- `src/api/v1/helper/user/parcel/parcelBooking.helper.js`
- `src/api/v1/helper/user/airport/airportRide.helper.js`
- `src/api/v1/helper/user/rental/rentalRide.helper.js`
- `src/api/v1/routes/merchant/vehicles/merchantVehicles.routes.js`
- `src/api/v1/routes/merchant/documentRules/merchantDocumentRules.routes.js`
- `src/api/v1/helper/driver/document/driverDocument.helper.js`
- `src/api/v1/helper/driver/vehicle/driverVehicleDocument.helper.js`
- `src/api/v1/helper/common/document/merchantDocumentRules.helper.js`
- `src/api/v1/helper/merchant/documentRules/merchantDocumentRules.helper.js`
- `src/api/v1/helper/merchant/audit/merchantAudit.helper.js`
- `src/api/v1/controller/merchant/documentRules/merchantDocumentRules.controller.js`
- `src/api/v1/formatters/merchant/document/merchantDocument.formatter.js`
- `doc/storybook/module-wise/merchant/vehicles.mdx`
- `doc/storybook/module-wise/merchant/document-rules.mdx`

## Current Behavior

### Platform

- Can create a merchant.
- Can update merchant details.
- Can block or unblock a merchant.
- Can soft delete a merchant.
- Can assign enabled features to a merchant.

### Merchant

- Merchant users are linked to `merchantId`.
- Merchant sessions carry `merchantId`.
- Merchant roles cannot use public passenger/driver auth endpoints.
- Blocked merchants are prevented from staying active in the auth flow.
- Merchant sign-in route exists under `/merchant/auth/signin-email`.
- Merchant dashboard routes exist under `/merchant/dashboard`.
- Merchant tenant-scoped user management routes exist under `/merchant/users`.
- Merchant tenant-scoped driver management routes exist under `/merchant/drivers`.
- Admin root no longer mounts manageUsers/manageDrivers; merchant namespace owns those flows now.
- Merchant tenant-scoped booking routes exist under `/merchant/bookings`.
- Merchant tenant-scoped vehicle management routes exist under `/merchant/vehicles`.
- Merchant vehicle category browse and create-config routes now expose admin-owned category data to merchants.
- Merchant document rule management route exists under `/merchant/document-rules`.
- Merchant vehicle creation now supports category-driven document submission in the same transaction.
- Merchant vehicle ownership, block/unblock, assign/unassign, and change-driver foundation added.
- Merchant-owned document rule CRUD and driver/vehicle document submission foundation added.
- Merchant document rules now drive driver and vehicle document submissions.

## Feature Keys Introduced

- `LOCAL_RIDE`
- `LIVE_TRACKING`
- `RENTAL`
- `OUTSTATION`
- `AIRPORT`
- `PARCEL`
- `SCHEDULED_BOOKING`
- `DRIVER_MANAGEMENT`
- `VEHICLE_MANAGEMENT`
- `USER_MANAGEMENT`
- `PRICING_RULES`
- `PROMO_CODES`
- `DOCUMENT_MANAGEMENT`
- `REPORTS`
- `NOTIFICATIONS`
- `WALLET`
- `REFERRAL`

## What Is Still Pending

This part is not yet complete and should be implemented next:

- Merchant panel UI routes and full merchant panel shell.
- Merchant login UX hardening.
- Merchant dashboard API expansion.
- Tenant-scoped booking queries and booking creation stamping.
- Tenant-scoped driver/user CRUD.
- Tenant-scoped vehicle CRUD, category-driven create flow, and driver assignment hardening.
- Merchant document rule review UI and document submission workflow polish.
- Tenant-scoped socket rooms.
- Tenant-scoped worker jobs.
- Merchant-specific feature gating in business flows.
- Merchant dashboard auth/session UX.
- Tenant-scoped tests for merchant isolation.
- Phase 5 tenant-scoped user/driver CRUD hardening across every list, detail, block, unblock, and export action.
- Booking module merchant scoping and driver dispatch isolation.
- Merchant vehicle management and rule-based document setup.

## Known Blocker

Prisma Client regeneration is temporarily blocked by a Windows file lock on `query_engine-windows.dll.node`.

Current note:

- Prisma config is still using the deprecated `package.json#prisma` field warning path.
- That does not block the current implementation, but it should be migrated to a dedicated Prisma config file later.
- The database migration for booking merchant scoping has already been applied.

## Suggested Next Step

1. Expand merchant dashboard APIs with real tenant summary widgets.
2. Finish merchant user and driver tenant-scoping across all helper methods.
3. Finish booking merchant scoping in dispatch, socket, and admin booking routes.
4. Finish merchant vehicle category-driven flow and polish the document review UX.
5. Add runtime feature gating to merchant-aware flows.
