# RideSwift Merchant SaaS Migration Plan

This document is the implementation blueprint for converting the current RideSwift backend into a **merchant-first, multi-tenant SaaS platform** with minimum disruption.

## Summary

Current shape:
- One shared backend
- One shared admin surface
- User and driver flows are already separated
- Booking, socket, and worker layers already exist

Target shape:
- `Platform Super Admin` for internal company operations
- `Merchant Admin` for each SaaS customer tenant
- `Passenger` and `Driver` records isolated inside each merchant tenant
- Shared booking engine, shared realtime layer, shared auth core

Important product decision:
- `revenue` will not be part of the merchant product
- `marketCountry` will not be part of the merchant product
- Package purchase will gate merchant activation

---

## 1) What We Are Building

We are not rewriting the backend.
We are turning the current backend into a **tenant-aware SaaS**.

Each merchant will get:
- its own admin panel
- its own users
- its own drivers
- its own bookings
- its own pricing setup
- its own promotional setup
- its own document workflow

The platform company will keep:
- merchant onboarding
- package/catalog management
- subscription and entitlement management
- platform RBAC
- global configuration
- system support and audit

---

## 2) Current Codebase Signals

The current backend already has:
- Express app bootstrapping
- Prisma/Postgres schema
- JWT + Firebase auth boundary
- single-session logic for app roles
- driver/passenger split
- socket-based realtime booking tracking
- background booking worker

Relevant entry points:
- `index.js`
- `app.js`
- `src/api/v1/index.js`
- `src/api/v1/socket/socket.server.js`
- `src/api/v1/services/bookingRequestWorker.service.js`
- `src/api/v1/helper/auth/session.helper.js`

This is good news because the core mechanics already exist. We mainly need to add **merchant tenancy** on top.

---

## 3) Target Architecture

```mermaid
flowchart LR
  SA[Platform Super Admin]
  MA[Merchant Admin Panel]
  APP[Passenger App]
  DAPP[Driver App]
  API[Shared Backend API]
  SO[Socket.IO]
  WK[Booking Worker]
  DB[(Postgres)]
  BILL[Package / Billing Service]

  SA --> API
  SA --> BILL

  MA --> API
  APP --> API
  DAPP --> API

  API --> SO
  API --> WK
  API --> DB
  API --> BILL

  SO --> DB
  WK --> DB
```

### Design principle

One codebase, multiple tenants, strict data isolation.

The platform is global.
The merchant is a tenant.
The user/driver data belongs to a merchant.

---

## 4) Tenant Model

The new root entity should be:

- `Merchant`

Tenant roles should be:
- `PLATFORM_SUPER_ADMIN`
- `PLATFORM_ADMIN`
- `MERCHANT_OWNER`
- `MERCHANT_ADMIN`
- `MERCHANT_STAFF`
- `PASSENGER`
- `DRIVER`

### Rule

Do not treat merchant as just another user role.
Merchant is the workspace boundary.

---

## 5) Flow Design

### 5.1 Merchant onboarding flow

```mermaid
sequenceDiagram
  participant O as Merchant Owner
  participant P as Portal
  participant B as Billing
  participant A as API
  participant D as DB

  O->>P: Sign up merchant
  O->>P: Choose package and services
  P->>B: Create payment order
  O->>B: Complete payment
  B->>A: Payment success webhook
  A->>D: Create Merchant + Subscription + Entitlements
  A->>D: Create merchant admin user
  A->>P: Activate tenant
  O->>P: Login to merchant dashboard
```

### 5.2 Booking flow inside one merchant

```mermaid
sequenceDiagram
  participant U as Passenger
  participant A as API
  participant PR as Pricing
  participant DS as Dispatch
  participant DR as Driver
  participant D as DB

  U->>A: Create booking
  A->>A: Resolve merchant context
  A->>PR: Calculate fare using merchant-scoped data
  PR->>D: Read merchant pricing + vehicle + service config
  A->>DS: Find eligible drivers within same merchant
  DS->>DR: Send booking request
  DR->>A: Accept or reject
  A->>D: Save booking assignment and logs
```

### 5.3 Merchant login and scope resolution

```mermaid
flowchart TD
  R[Request / Login] --> T[Resolve token or subdomain]
  T --> M[Resolve merchantId]
  M --> V{Merchant active?}
  V -- no --> X[Reject]
  V -- yes --> C[Attach req.merchantId]
  C --> Q[Tenant-scoped query execution]
```

---

## 6) Prisma Migration Plan

### 6.1 New models to add

Add these models first:

- `Merchant`
- `MerchantPackage`
- `MerchantPackageFeature`
- `MerchantSubscription`
- `MerchantPaymentOrder`
- `MerchantInvoice`
- `MerchantEntitlement`
- `MerchantBranding`
- `MerchantServiceArea`
- `MerchantAuditLog`

### 6.2 Existing models that should get `merchantId`

#### Identity and session
- `User`
- `UserSession`
- `PassengerProfile`
- `DriverProfile`
- `DriverEmergencyContact`
- `DriverBankDetail`
- `DriverSetting`
- `DriverReferral`
- `EmergencyContact`
- `FavoriteLocation`
- `RecentAddress`
- `SavedAddress`

#### Driver and vehicle
- `DriverVehicle`
- `DriverVehicleApprovalLog`
- `DriverVehicleComplianceDocument`
- `DriverVehicleComplianceDocumentReviewLog`
- `DriverDocs`
- `DriverDocument`
- `DriverDocumentReviewLog`
- `Vehicle`
- `Route`

#### Booking and trip
- `Booking`
- `BookingRequest`
- `BookingStatusLog`
- `ParcelBookingDetail`
- `ParcelStatusLog`
- `AirportRideDetail`
- `AirportRideStatusLog`
- `RentalRideDetail`
- `RentalRideStatusLog`
- `OutstationRideDetail`
- `OutstationRideStatusLog`
- `Review`
- `RideShare`
- `EmergencyAlert`

#### Pricing, promo, wallet
- `PricingRule`
- `PricingRuleHistory`
- `PromoCode`
- `AdminRule`
- `AdminPromoUsage`
- `Wallet`
- `WalletTransaction`
- `RewardTransaction`
- `MilestoneAchievement`
- `SavedPaymentMethod`

#### Notifications and audit
- `AdminNotificationCampaign`
- `AdminNotificationRecipient`
- `NotificationHistory`
- `UserSetting`
- `AdminAuditLog`

### 6.3 Global platform models

Keep these as platform master data:

- `State`
- `City`
- `CountryDirectory`
- `LanguageDirectory`
- `VehicleCategory`
- `VehicleCategoryMaster`
- `ServiceTypeMaster`
- `AdminDocumentConfig`
- `AdminCommunicationTemplate`
- `AdminPlatformSetting`
- `AdminPlatformSettingAccess`
- `AdminBanner`
- `AdminInfoPage`

### 6.4 Notes on current schema

The current `SubscriptionPlan` and `DriverSubscription` models are driver-centric. They should not be reused as merchant package billing models without redesign.

Reference:
- `prisma/schema.prisma`

---

## 7) Route Migration Plan

Current route groups live under `src/api/v1/index.js`.

### 7.1 Merchant panel routes

These routes should be mirrored or moved into merchant scope:

- `/manageUsers`
- `/manageDrivers`
- `/admin/bookings`
- `/manageVehicles`
- `/pricing`
- `/infoPage`
- `/promo`
- `/review`
- `/notificationCampaign`
- `/document`
- `/reports`
- `/rbac`

### 7.2 Platform-only routes

These routes should stay platform side:

- `/revenue`
- `/marketCountry`
- `/setting`
- `/commission` if kept internal
- `/countryDirectory`
- `/cityDirectory`
- `/stateDirectory`
- `/languageDirectory`
- `/notificationTemplate`

### 7.3 User routes

These remain app-side routes:

- `/auth`
- `/user`
- `/passenger`
- `/profile`
- `/location`
- `/content`
- `/ride`
- `/rideTimeline`
- `/pricingLookup`
- `/review`
- `/airport`
- `/rental`
- `/outstation`
- `/vehicle`
- `/parcel`

### 7.4 Driver routes

These remain driver-app routes:

- `/driver`
- `/driverStatus`
- `/driverVehicle`
- `/driverVehicleDocument`
- `/bookingRequest`
- `/driverBooking`
- `/driverFinance`
- `/driverSafety`
- `/driverBankDetails`
- `/driverSettings`
- `/driverReferral`
- `/driverDocument`

Reference:
- `src/api/v1/index.js`

---

## 8) Middleware Plan

We need new tenant-aware middleware.

### 8.1 `resolveMerchantContext`

Responsibilities:
- resolve merchant from subdomain, header, or token
- attach `req.merchantId`
- reject invalid or inactive merchant

### 8.2 `requireMerchantAdmin`

Responsibilities:
- allow only merchant-admin roles
- ensure scope matches tenant

### 8.3 `requirePlatformAdmin`

Responsibilities:
- allow only internal platform staff

### 8.4 `scopeQueryToMerchant`

Responsibilities:
- inject `merchantId` into Prisma queries
- prevent cross-tenant reads/writes

### 8.5 `resolveMerchantFromSession`

Responsibilities:
- carry merchant context in login/session payload
- ensure app sessions are tied to the merchant tenant

Reference files:
- `src/api/v1/helper/auth/session.helper.js`
- `src/api/v1/middlewares/auth.middleware.js`
- `src/api/v1/middlewares/permission.middleware.js`

---

## 9) Auth and Session Plan

Current session system already handles:
- token issuance logic
- active session tracking
- single-session enforcement for passenger and driver roles

We need to extend it so the session payload also includes:

- `uid`
- `role`
- `merchantId`
- `sid`

### Rule

Merchant context must be stored at login time and used everywhere after that.

That means:
- API requests
- socket connections
- worker jobs
- admin queries

should all remain tenant-aware.

Reference:
- `src/api/v1/helper/auth/session.helper.js`

---

## 10) Socket.IO Plan

Current socket rooms are:
- `driver:{id}`
- `passenger:{id}`
- `booking:{id}`
- `session:{id}`

Reference:
- `src/api/v1/socket/socket.server.js`

### New room pattern

- `merchant:{merchantId}:driver:{driverId}`
- `merchant:{merchantId}:passenger:{passengerId}`
- `merchant:{merchantId}:booking:{bookingId}`
- `merchant:{merchantId}:session:{sessionId}`

### Socket rules

- merchant auth context required for connection
- booking subscribe/unsubscribe must verify tenant ownership
- driver location updates must emit only within same merchant
- active booking snapshots must be merchant-scoped

### Why this matters

Without merchant-scoped rooms, one tenant can accidentally receive another tenant's realtime booking events.

---

## 11) Booking Worker Plan

The current booking worker already handles:
- expired booking request redispatch
- scheduled booking activation
- stuck booking cleanup

Reference:
- `src/api/v1/services/bookingRequestWorker.service.js`

### Tenant-aware changes

- worker queries must filter by `merchantId`
- stale booking cleanup must be merchant-safe
- redispatch logic must not cross tenant boundaries
- scheduled booking dispatch must stay within merchant context

### Operational note

Worker logic should remain global in runtime, but tenant-scoped in data access.

---

## 12) Product Modules To Keep, Hide, Or Remove

### Keep
- auth
- booking lifecycle
- driver lifecycle
- passenger profile
- vehicle management
- notification delivery
- pricing engine
- review system
- document workflow

### Hide from merchant product
- `revenue`
- `marketCountry`
- platform-wide settings
- internal audit and support tools

### Platform-only
- merchant onboarding
- package catalog
- billing
- invoicing
- platform RBAC
- global masters

---

## 13) Package / Billing Flow

Merchant activation should happen only after package purchase.

### Example package flow

1. Merchant signs up
2. Merchant chooses services:
   - ride
   - rental
   - airport
   - outstation
   - parcel
3. System shows packages
4. Merchant pays
5. Subscription activates
6. Entitlements are created
7. Merchant dashboard unlocks

### Package examples
- Ride Only
- Ride + Rental
- Ride + Airport
- Ride + Outstation
- Ride + Parcel
- Full Suite

### Package controls
- allowed services
- max drivers
- max users
- city coverage
- branding limits
- notification limits
- support level
- API limits

---

## 14) Implementation Phases

### Phase 1: Tenant foundation
- add `Merchant`
- add `merchantId` to core tables
- extend auth/session payload
- create merchant context middleware

### Phase 2: Merchant panel shell
- create `/merchant` route layer
- split current admin UI logic into platform vs merchant
- add merchant RBAC

### Phase 3: Booking and realtime isolation
- make booking queries merchant-scoped
- make socket rooms merchant-scoped
- make worker tenant-safe

### Phase 4: Billing and entitlements
- package catalog
- subscription purchase
- merchant activation
- feature access gates

### Phase 5: Cleanup
- hide/remove `revenue`
- hide/remove `marketCountry`
- remove dead code paths
- remove legacy single-tenant assumptions

---

## 15) First Sprint Checklist

This is the safest first sprint.

### Code changes
- `prisma/schema.prisma`
- `src/api/v1/helper/auth/session.helper.js`
- `src/api/v1/middlewares/auth.middleware.js`
- `src/api/v1/middlewares/permission.middleware.js`
- `src/api/v1/index.js`
- `src/api/v1/socket/socket.server.js`
- `src/api/v1/services/bookingRequestWorker.service.js`

### Sprint 1 deliverables
- `Merchant` model exists
- merchant context available in session
- request context carries `merchantId`
- booking create path can store `merchantId`
- socket events are tenant-safe
- worker remains functional after isolation changes

### Sprint 1 acceptance criteria
- existing platform admin flow does not break
- passenger and driver login still work
- merchant login can be introduced cleanly
- booking events do not leak across merchants

---

## 16) Suggested File Order for Implementation

1. `prisma/schema.prisma`
2. `src/api/v1/helper/auth/session.helper.js`
3. `src/api/v1/middlewares/auth.middleware.js`
4. `src/api/v1/middlewares/permission.middleware.js`
5. `src/api/v1/index.js`
6. `src/api/v1/socket/socket.server.js`
7. `src/api/v1/services/bookingRequestWorker.service.js`
8. merchant onboarding controllers
9. merchant billing controllers
10. merchant admin dashboard controllers

---

## 17) Do Not Do List

- Do not rewrite the entire backend
- Do not make merchant just another normal role
- Do not keep booking queries global
- Do not keep socket rooms unscoped
- Do not expose platform-only modules to merchant panel
- Do not delete `revenue` and `marketCountry` immediately without first isolating routes

---

## 18) Final Recommended Rule Set

- `Merchant` is the tenant root
- `merchantId` must exist in every tenant-owned row
- every API request must know its merchant context
- every socket connection must know its merchant context
- every worker job must respect merchant context
- platform-only features stay platform-only
- merchant product must stay lean and sellable as SaaS

---

## 19) Practical Outcome

If this plan is followed:
- one codebase can serve many merchants
- each merchant gets an isolated admin panel
- users and drivers stay separated per merchant
- the platform company can sell the product as SaaS
- the backend stays maintainable and reusable

---

## 20) Next Engineering Step

Implement Phase 1 first.

That means:
- add `Merchant`
- add `merchantId`
- extend auth/session
- add tenant middleware
- tenant-scope socket and worker

Once Phase 1 is stable, everything else becomes straightforward.
