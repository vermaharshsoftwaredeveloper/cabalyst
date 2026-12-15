# API Inventory and Contract Lock

This document is the working contract for frontend handoff.
It maps the current backend surface area for:
- Admin
- Merchant
- Base user
- Driver

The goal is simple:
- frontend should not guess API shapes
- every endpoint should have a known auth scope
- tenant and role checks should be explicit
- list/detail/action responses should stay consistent

## 1) Contract Rules

### Standard response envelope

Use the existing `responseHelper` envelope everywhere:

```json
{
  "status": true,
  "subCode": 200,
  "message": "Success message",
  "error": "",
  "items": {}
}
```

### Shape rules

| Shape | Request keys | Success payload | Empty / null rule | Preferred status |
|---|---|---|---|---|
| List | `page`, `limit`, `search`, `sortBy`, `sortOrder`, filters | `rows` + `summary` | Empty list should be `rows: []` and `summary.totalRows = 0` | `200` |
| Detail | Path param `:id` or query/body `id` | `item` | Not found should return `404`; avoid returning `null` to frontend | `200` or `404` |
| Create | Request body | created `item` | If validation fails, return `400` | `201` |
| Update | Path param or body `id` + request body | updated `item` | If entity missing, return `404` | `200` |
| Delete | Path param or body `id` | empty object or `null` + success message | If entity missing, return `404` | `200` |
| Action | Path/body depends on action | updated `item` or action result | If forbidden, return `403` | `200` |

### Error code rules

| Code | When to use |
|---|---|
| `400` | Missing keys, invalid payload, bad filters, validation failure |
| `401` | Missing auth token, expired auth, unauthenticated access |
| `403` | Role denied, permission denied, inactive tenant, feature disabled, cross-tenant access |
| `404` | Entity not found, ID does not exist, tenant-scoped record not found |

### Tenant / role contract

| Namespace | Auth gate | Role / permission gate | Tenant gate | Feature gate |
|---|---|---|---|---|
| Admin | `authMiddleware + requireActiveAccount()` | `requirePermission(...)` or `requireModulePermission(...)` | Optional, depending on module | Usually none |
| Merchant | `authMiddleware + requireActiveAccount()` | `requireMerchantAdmin(...)` | `resolveMerchantContext({ requireContext: true })` | `requireMerchantFeature(...)` |
| Base user | `firebaseAuthMiddleware` or public route | `requireAnyRole(...)` where needed | User-scoped by token | None |
| Driver | `authMiddleware + requireActiveAccount()` + `requireAnyRole(['DRIVER'])` | `requireAnyRole(['DRIVER'])` or admin-only when applicable | Driver-scoped by token | None |

### Merchant hardening rules

- `merchantId` must resolve before any merchant-scoped mutation.
- blocked or inactive merchant must return `403`.
- feature-disabled endpoint must return `403`.
- merchant-scoped data must never cross tenant boundary.
- any list endpoint for merchant data must filter by current merchant.

### Response consistency rules

- list endpoints: `rows` + `summary`
- detail endpoints: `item`
- create/update endpoints: updated `item`
- delete endpoints: success message + empty payload
- failures: stable message + correct status code

## 2) API Inventory

Base mount points are defined in [`src/api/v1/index.js`](/home/riya-soner/nis_ptojects/rideswift_saas_backend/src/api/v1/index.js).

### Admin API Inventory

| Route group | Endpoints | Auth / role / permission | Request shape | Success shape | Typical error codes |
|---|---|---|---|---|---|
| `manageMerchants` | `POST /create`<br>`PUT /update`<br>`GET /details`<br>`GET /get-all`<br>`PATCH /block`<br>`PATCH /unblock`<br>`PATCH /features`<br>`DELETE /delete` | Admin-only (`ADMIN`, `SUPER_ADMIN`, `STAFF`) via `adminOnly` | Create/update body: `merchantId?`, `name`, `code?`, `email?`, `phoneNo?`, `status`, `features?`, `owner?`.<br>Detail/query/id: `merchantId`.<br>Block/unblock/delete: `merchantId` + optional `reason`. | Create/update/detail return `item`.<br>List returns `rows` + `summary`.<br>Delete returns success message + empty payload. | `400`, `401`, `403`, `404` |
| `rbac` | `GET /permissions`<br>`POST /permissions/seed`<br>`GET /roles`<br>`POST /roles`<br>`GET /roles/:id`<br>`PATCH /roles/:id`<br>`DELETE /roles/:id`<br>`POST /users`<br>`GET /users`<br>`PATCH /users/:id/activate`<br>`PATCH /users/:id/deactivate`<br>`GET /users/:id/access-groups`<br>`PUT /users/:id/access-groups`<br>`GET /users/:id/effective-permissions`<br>`GET /audit-logs`<br>`GET /audit-logs/:id` | Module permissions: `PERMISSIONS`, `ROLES`, `AUDIT` | Seed = no body or reset body.<br>Role/user CRUD uses body + `:id` path params.<br>Audit list uses query filters. | Catalog/list endpoints return `rows` + `summary`.<br>Detail endpoints return `item`.<br>Permission matrix endpoints can add `matrix` / `permissionMatrix`. | `400`, `401`, `403`, `404` |
| `admin/bookings` | `GET /get-all`<br>`GET /scheduled/get-all`<br>`GET /details`<br>`POST /manual-booking`<br>`PATCH /assign-driver`<br>`PATCH /update-status`<br>`PATCH /update`<br>`PATCH /cancel`<br>`GET /export` | `BOOKINGS` module permissions (`read`, `create`, `assign`, `update`, `export`) | List/query filters for merchant, status, date range, search.<br>Detail/query: booking id.<br>Mutations: booking fields in body. | List returns `rows` + `summary`.<br>Detail returns `item`.<br>Actions return updated booking or export metadata. | `400`, `401`, `403`, `404` |
| `pricing` | Moved to `merchant/pricing` | Use merchant pricing contract. | Use merchant pricing contract. | Use merchant pricing contract. | N/A |
| `vehicleCategory` | `POST /create`<br>`PUT /update`<br>`GET /details`<br>`GET /get-all`<br>`PATCH /change-status`<br>`DELETE /delete`<br>`GET /dropdown`<br>`GET /by-vehicle-type` | `VEHICLES` module permissions | Body + `id` query for detail/update.<br>Dropdown/by-type use query filters. | List/dropdown returns `rows` + `summary` or `rows`.<br>Detail returns `item`. | `400`, `401`, `403`, `404` |
| `serviceType` | `POST /create`<br>`PUT /update`<br>`GET /details`<br>`GET /get-all`<br>`PATCH /change-status`<br>`DELETE /delete`<br>`GET /dropdown` | `VEHICLES` module permissions | Body + `id` query for detail/update. | List returns `rows` + `summary`.<br>Detail returns `item`. | `400`, `401`, `403`, `404` |
| `manageVehicles` | `GET /documents/list`<br>`GET /documents/summary`<br>`GET /documents/:documentId`<br>`GET /documents/:documentId/logs`<br>`PATCH /documents/:documentId/approve`<br>`PATCH /documents/:documentId/reject`<br>`PATCH /documents/:documentId/request-reupload`<br>`PATCH /approve`<br>`PATCH /reject` | `DOCUMENTS` for document actions, `VEHICLES` for vehicle approval actions | Path param document id or body fields for approve/reject/reupload. | Summary/list returns `rows` + `summary`.<br>Details/logs return `item` or `rows`. | `400`, `401`, `403`, `404` |
| `document` | `POST /add`<br>`POST /update`<br>`PATCH /status/:id`<br>`GET /get/:id`<br>`GET /all`<br>`GET /type-options`<br>`DELETE /delete/:id` | `DOCUMENTS` module permissions | Body for add/update/status.<br>Path param `:id` for detail/status/delete. | List returns `rows` + `summary`.<br>Detail returns `item`. | `400`, `401`, `403`, `404` |
| `infoPage` | Moved to `merchant/infoPage` | Use merchant info page contract. | Use merchant info page contract. | Use merchant info page contract. | N/A |
| `notificationCampaign` | `POST /add`<br>`POST /update`<br>`GET /get/:id`<br>`GET /all`<br>`DELETE /delete/:id`<br>`POST /run/:id` | `NOTIFICATIONS` module permissions (`create`, `update`, `read`, `delete`, `manage`) | Body for add/update; `:id` for detail/run/delete. | List returns `rows` + `summary`.<br>Detail returns `item`.<br>Run returns updated campaign state. | `400`, `401`, `403`, `404` |
| `notificationTemplate` | `POST /add`<br>`POST /update`<br>`GET /get/:id`<br>`GET /all`<br>`DELETE /delete/:id` | `NOTIFICATIONS` module permissions | Body for add/update; `:id` for detail/delete. | List returns `rows` + `summary`.<br>Detail returns `item`. | `400`, `401`, `403`, `404` |
| `revenue` | `GET /`<br>`GET /commission`<br>`PATCH /commission`<br>`GET /platform-fee-gst`<br>`PATCH /platform-fee-gst` | `PRICING` module permissions | Update bodies for commission/GST. | Read endpoints return `item` or config object.<br>Update endpoints return updated settings. | `400`, `401`, `403`, `404` |
| `commission` | `POST /add`<br>`POST /update`<br>`GET /get/:id`<br>`GET /all`<br>`DELETE /delete/:id` | `PRICING` module permissions | Body for add/update, `:id` for detail/delete. | List returns `rows` + `summary`.<br>Detail returns `item`. | `400`, `401`, `403`, `404` |
| `countryDirectory` | `POST /create`<br>`PUT /update`<br>`GET /details`<br>`GET /get-all`<br>`PATCH /change-status`<br>`DELETE /delete`<br>`POST /bulk-upload`<br>`GET /dropdown` | `SETTINGS` module permissions | Body + query ids; bulk upload body list. | List/dropdown returns `rows` + `summary`.<br>Detail returns `item`. | `400`, `401`, `403`, `404` |
| `stateDirectory` | `POST /create`<br>`PUT /update`<br>`GET /details`<br>`GET /get-all`<br>`DELETE /delete`<br>`POST /bulk-upload` | `SETTINGS` module permissions | Body + query ids; bulk upload body list. | List returns `rows` + `summary`.<br>Detail returns `item`. | `400`, `401`, `403`, `404` |
| `cityDirectory` | `POST /create`<br>`PUT /update`<br>`GET /details`<br>`GET /get-all`<br>`PATCH /change-status`<br>`DELETE /delete`<br>`POST /bulk-upload`<br>`GET /dropdown` | `SETTINGS` module permissions | Body + query ids; bulk upload body list. | List/dropdown returns `rows` + `summary`.<br>Detail returns `item`. | `400`, `401`, `403`, `404` |
| `marketCountry` | `POST /create`<br>`PUT /update`<br>`GET /details`<br>`GET /get-all`<br>`PATCH /change-status`<br>`DELETE /delete`<br>`GET /available-countries` | `SETTINGS` module permissions | Body + query ids. | List returns `rows` + `summary`.<br>Detail returns `item`. | `400`, `401`, `403`, `404` |
| `languageDirectory` | `POST /create`<br>`PUT /update`<br>`GET /details`<br>`GET /get-all`<br>`PATCH /change-status`<br>`DELETE /delete`<br>`GET /dropdown` | `SETTINGS` module permissions | Body + query ids. | List/dropdown returns `rows` + `summary`.<br>Detail returns `item`. | `400`, `401`, `403`, `404` |
| `adminRule` | `POST /add`<br>`POST /update`<br>`GET /get/:id`<br>`GET /all`<br>`DELETE /delete/:id` | `PROMOTIONS` module permissions | Body for add/update, `:id` for detail/delete. | List returns `rows` + `summary`.<br>Detail returns `item`. | `400`, `401`, `403`, `404` |
| `reports` | `GET /trips`<br>`GET /promocode` | `REPORTS` module permissions | Query filters such as date range, merchant scope, status. | List/report endpoints usually return `rows` + `summary` or report aggregates. | `400`, `401`, `403`, `404` |

### Merchant API Inventory

| Route group | Endpoints | Auth / role / permission | Feature key | Request shape | Success shape | Typical error codes |
|---|---|---|---|---|---|---|
| `merchant/auth` | `POST /signin-email`<br>`POST /signout`<br>`GET /me`<br>`PATCH /me` | Signin is public.<br>Signout, me, and update require auth + active account. | none | Signin body: `email`, `password`, optional `role`, `merchantId`, `merchantCode` and session metadata.<br>Signout: bearer token.<br>Me/update: auth token only. Update payload allows merchant profile fields like `name`, `legalName`, `contactName`, `email`, `phoneNo`, `logoUrl`. | `me` returns `merchant.access.features`, `merchant.access.permissions`, and `merchant.access.grants`.<br>Each feature carries `enabled`, `config`, and `operations` from DB/config when present, not hardcoded in the response.<br>`merchant.userRole` is included for frontend access control.<br>Update returns the same shape with the refreshed merchant profile.<br>Signin returns the same shape plus `token`. | `400`, `401`, `403`, `404` |
| `merchant/access` | `GET /grants`<br>`POST /grants`<br>`GET /grants/:id`<br>`PUT /grants/:id`<br>`PATCH /grants/:id/revoke`<br>`GET /audit-logs`<br>`GET /audit-logs/:id` | Merchant owner only (`MERCHANT_OWNER`) + merchant context + active account. | Grant body: `userId`, `featureKey`, `operations[]`.<br>Update/revoke uses `:id` path param.<br>List/audit use query filters. | Grant create/update/detail returns `item`.<br>List endpoints return `rows` + `summary`.<br>Audit detail returns `item`. | `400`, `401`, `403`, `404` |
| `merchant/dashboard` | `GET /overview`<br>`GET /features` | `authMiddleware + requireActiveAccount + requireMerchantAdmin + resolveMerchantContext` | none | No body; merchant resolved from token/context. | `overview` returns `merchant`, `featureMap`, `summary`.<br>`features` returns feature map payload. | `401`, `403`, `404` |
| `merchant/bookings` | `GET /get-all`<br>`GET /scheduled/get-all`<br>`GET /details`<br>`POST /manual-booking`<br>`PATCH /assign-driver`<br>`PATCH /update-status`<br>`PATCH /update`<br>`PATCH /cancel`<br>`GET /export` | Merchant admin roles + merchant context | `LOCAL_RIDE`, `RENTAL`, `OUTSTATION`, `AIRPORT`, `PARCEL`, `SCHEDULED_BOOKING` | List/query filters, detail `bookingId`, action bodies for booking mutations. | List returns `rows` + `summary`.<br>Detail returns `item`.<br>Actions return updated booking. | `400`, `401`, `403`, `404` |
| `merchant/pricing` | `GET /catalog`<br>`GET /template`<br>`GET /list`<br>`GET /details/:id`<br>`POST /create`<br>`PUT /update/:id`<br>`PATCH /status/:id`<br>`DELETE /delete/:id`<br>`POST /clone`<br>`GET /history/:pricingRuleId`<br>`GET /history/details/:historyId`<br>`POST /restore/:historyId` | Merchant admin roles + merchant context | `PRICING_RULES` | Pricing catalog/template/list/detail and CRUD/histories use the same pricing rule payloads as the shared pricing engine. | Catalog/template/detail return `item`-style payloads.<br>List/history return `rows` + `summary`.<br>Create/update/action return updated pricing rule. | `400`, `401`, `403`, `404` |
| `merchant/vehicles` | `GET /get-all`<br>`GET /categories`<br>`GET /categories/:id/rules`<br>`GET /create-config`<br>`POST /create`<br>`GET /details/:id`<br>`PUT /update/:id`<br>`PATCH /block/:id`<br>`PATCH /unblock/:id`<br>`PATCH /assign-driver/:id`<br>`PATCH /unassign-driver/:id`<br>`PATCH /change-driver/:id`<br>`GET /export` | Merchant admin roles + merchant context | none | Create/update body for vehicle fields, documents, and driver assignment data; list uses query filters; detail uses `:id`. | List returns `rows` + `summary`.<br>Detail returns `item`.<br>Create/update/action return updated vehicle. | `400`, `401`, `403`, `404` |
| `merchant/users` | `GET /get-all`<br>`POST /create`<br>`GET /details`<br>`PUT /update`<br>`PATCH /block`<br>`PATCH /unblock`<br>`GET /export`<br>`GET /ride-history`<br>`GET /ride-history/export`<br>`GET /wallet-transactions`<br>`GET /wallet-transactions/export` | Merchant admin roles + merchant context | `USER_MANAGEMENT` | Create/update body for merchant user profile; detail/query needs user id; list and export use query filters. | List returns `rows` + `summary`.<br>Detail returns `item`.<br>Action endpoints return updated user. | `400`, `401`, `403`, `404` |
| `merchant/drivers` | `GET /get-all`<br>`POST /create`<br>`GET /details`<br>`PUT /update`<br>`GET /export`<br>`GET /ride-history`<br>`GET /ride-history/export`<br>`PATCH /approve`<br>`PATCH /reject`<br>`PATCH /block`<br>`PATCH /unblock` | Merchant admin roles + merchant context | `DRIVER_MANAGEMENT` | Create/update body for driver profile; detail/query needs driver id; list/export uses query filters. | List returns `rows` + `summary`.<br>Detail returns `item`.<br>Action endpoints return updated driver state. | `400`, `401`, `403`, `404` |
| `merchant/document-rules` | `GET /get-all`<br>`POST /create`<br>`GET /details`<br>`PUT /update`<br>`PATCH /status`<br>`DELETE /delete` | Merchant admin roles + merchant context | `DOCUMENT_MANAGEMENT` | Create/update body: `name`, `targetType`, `vehicleCategoryId?`, `isActive?`, `items[]`.<br>Detail/query: `id`, `ruleId`.<br>Status/delete: rule id. | List returns `rows` + `summary`.<br>Detail returns `item`.<br>Create/update/action return updated rule. | `400`, `401`, `403`, `404` |
| `merchant/infoPage` | `POST /add`<br>`POST /update`<br>`GET /get/:id`<br>`GET /all`<br>`DELETE /delete/:id` | Merchant admin roles + merchant context | none | Body for add/update, path param for detail/delete. Pages are merchant-scoped and unique per merchant slug. | Create/update/detail return `item`.<br>List returns `rows` + `summary`.<br>Delete returns success message + empty payload. | `400`, `401`, `403`, `404` |
| `merchant/promotional/promocode` | `POST /create`<br>`PUT /update`<br>`GET /details`<br>`GET /get-all`<br>`PATCH /change-status`<br>`DELETE /delete` | Merchant admin roles + merchant context | `PROMO_CODES` | Body for promo payload, query/body id for detail, list filters for promo search. | List returns `rows` + `summary`.<br>Detail returns `item`.<br>Create/update/action return updated promo. | `400`, `401`, `403`, `404` |
| `merchant/promotional/banner` | `POST /create`<br>`PUT /update`<br>`GET /details`<br>`GET /get-all`<br>`PATCH /change-status`<br>`DELETE /delete` | Merchant admin roles + merchant context | `PROMO_CODES` | Body for banner payload, query/body id for detail, list filters for appTarget/position/status. | List returns `rows` + `summary`.<br>Detail returns `item`.<br>Create/update/action return updated banner. | `400`, `401`, `403`, `404` |
| `merchant/promotional/referral` | `GET /settings`<br>`PUT /update-settings`<br>`GET /usage-history`<br>`GET /history`<br>`GET /records` | Merchant admin roles + merchant context | `PROMO_CODES` | Update settings body; history/usage routes use query filters. | Settings returns config object.<br>History returns `rows` + `summary`. | `400`, `401`, `403`, `404` |
| `merchant/promotional/reward` | `GET /settings`<br>`PUT /update-settings`<br>`GET /history`<br>`GET /transactions` | Merchant admin roles + merchant context | `PROMO_CODES` | Update settings body; history uses query filters. | Settings returns config object.<br>History returns `rows` + `summary`. | `400`, `401`, `403`, `404` |
| `merchant/promotional/milestone` | `GET /list`<br>`GET /history`<br>`GET /achievements`<br>`POST /create`<br>`PUT /update`<br>`DELETE /delete` | Merchant admin roles + merchant context | `PROMO_CODES` | Body for create/update/delete; list/history use query filters. | List/history returns `rows` + `summary`.<br>Create/update/action return updated milestone. | `400`, `401`, `403`, `404` |
| `merchant/audit-logs` | `GET /`<br>`GET /:id` | Merchant admin roles + merchant context | `REPORTS` | List query filters: `page`, `limit`, `action`, `entityId`, `performedBy`, date range.<br>Detail uses `:id`. | List returns `rows` + `summary`.<br>Detail returns `item`. | `400`, `401`, `403`, `404` |

### Base User API Inventory

| Route group | Endpoints | Auth / role / permission | Request shape | Success shape | Typical error codes |
|---|---|---|---|---|---|
| `auth` | `POST /signout`<br>`POST /social`<br>`POST /signup-email`<br>`POST /verify-email-otp`<br>`POST /signin-email`<br>`POST /forgot/password/link`<br>`POST /forgot/password`<br>`POST /forgot/password/verify-token`<br>`POST /phone/firebase-signin`<br>`POST /phone/test-login` | Public or auth boundary depending on endpoint | Auth/body payloads depend on login flow and OTP/reset flow. | Signin/signup returns auth profile/token data.<br>Reset endpoints return success message or token validation result. | `400`, `401`, `403`, `404` |
| `user` | `GET /profile`<br>`DELETE /:uid/delete`<br>`PUT /:uid/recover` | Mixed: profile may be auth-bound; delete/recover are admin/user-ops dependent | `uid` path param for delete/recover. | Profile returns current user data.<br>Delete/recover return updated user state. | `400`, `401`, `403`, `404` |
| `passenger` | `POST /onboard`<br>`GET /profile`<br>`PUT /profile/update`<br>`GET /referral`<br>`GET /referral/summary` | `requireAnyRole(['PASSENGER'])` | Onboard/update body for passenger profile. | Profile/referral endpoints return `item` or summary object. | `400`, `401`, `403`, `404` |
| `profile` | `GET /`<br>`GET /wallet`<br>`GET /wallet/history`<br>`GET /reward/history`<br>`GET /payment-methods`<br>`POST /payment-methods`<br>`DELETE /payment-methods/:paymentMethodId`<br>`PUT /payment-methods/:paymentMethodId/default`<br>`DELETE /account/delete`<br>`PUT /account/recover`<br>`POST /fcm-token`<br>`GET /notifications`<br>`GET /notifications/unread-count`<br>`PUT /notifications/read-all`<br>`PUT /notifications/:notificationId/read`<br>`POST /notify/message`<br>`POST /locations`<br>`GET /locations`<br>`PUT /locations/:locationId`<br>`DELETE /locations/:locationId`<br>`GET /emergency-contacts`<br>`GET /emergency-contacts/:userId`<br>`POST /emergency-contacts`<br>`PUT /emergency-contacts/:contactId`<br>`DELETE /emergency-contacts/:contactId`<br>`GET /settings`<br>`PUT /settings` | Firebase auth expected for user profile operations | Body/path/query depend on payment methods, notifications, locations, contacts, settings. | Profile-like reads return `item`.<br>Collections return `rows` + `summary` where applicable.<br>Mutations return updated entity. | `400`, `401`, `403`, `404` |
| `content` | `GET /pages`<br>`GET /pages/:slug` | Public | `slug` path param for detail. | List returns published pages.<br>Detail returns page `item`. | `400`, `404` |
| `location` | `GET /states`<br>`GET /states/:stateId/cities`<br>`GET /cities/:cityId`<br>`GET /cities`<br>`POST /save-draft`<br>`POST /save-address`<br>`GET /recent-addresses` | Public for state/city browsing.<br>Firebase auth for draft/address endpoints. | `stateId`, `cityId` path params for browse endpoints.<br>Draft/address bodies for authenticated writes. | Browse endpoints return `rows` or `item`.<br>Draft/address writes return updated draft/address entity. | `400`, `401`, `403`, `404` |
| `promo` | `POST /available` | Auth/session dependent | Booking or context body for promo eligibility. | Returns eligible promo list or `rows`. | `400`, `401`, `403`, `404` |
| `pricingLookup` | `GET /applicable` | Firebase auth boundary | Query/body for ride, location, and vehicle context. | Returns applicable pricing object or `rows` if list is used. | `400`, `401`, `403`, `404` |
| `ride` | `POST /book`<br>`GET /active`<br>`GET /details/:bookingId`<br>`GET /status/:bookingId`<br>`PATCH /cancel/:bookingId`<br>`GET /history`<br>`GET /scheduled`<br>`POST /apply-promo`<br>`POST /remove-promo`<br>`POST /apply-reward`<br>`POST /remove-reward`<br>`POST /driver-location`<br>`POST /online-pay` | Firebase auth boundary | Booking body + booking id path params. | Active/detail/status return `item`.<br>History/scheduled return `rows` + `summary`.<br>Mutations return updated booking. | `400`, `401`, `403`, `404` |
| `rideTimeline` | `GET /timeline/:bookingId`<br>`GET /activity`<br>`GET /review-eligibility/:bookingId`<br>`POST /share`<br>`GET /share/:bookingId`<br>`POST /emergency`<br>`GET /emergency` | Auth/session dependent | Booking id path params and action bodies. | Timeline/emergency/share endpoints return `rows` + `summary` or `item` depending on resource. | `400`, `401`, `403`, `404` |
| `review` | `POST /`<br>`POST /skip`<br>`GET /:targetType/:targetId` | Post actions require Firebase auth.<br>Read is public. | Review body for create/skip.<br>`targetType` + `targetId` path params for read. | Create/skip return updated review state.<br>Read returns review `rows` or `item`. | `400`, `401`, `403`, `404` |
| `airport` | `POST /fare-estimate`<br>`POST /book`<br>`PATCH /update`<br>`GET /details`<br>`GET /history`<br>`PATCH /cancel`<br>`GET /status`<br>`GET /track`<br>`POST /apply-promo`<br>`POST /remove-promo`<br>`POST /apply-reward`<br>`POST /remove-reward` | Firebase auth boundary | Fare/book/update bodies and booking ids in query/body. | Fare estimate returns estimate object.<br>Booking endpoints return booking `item`. | `400`, `401`, `403`, `404` |
| `rental` | `POST /fare-estimate`<br>`POST /book`<br>`PATCH /update`<br>`GET /details`<br>`GET /history`<br>`PATCH /cancel`<br>`GET /status`<br>`GET /track`<br>`POST /apply-promo`<br>`POST /remove-promo`<br>`POST /apply-reward`<br>`POST /remove-reward` | Firebase auth boundary | Same as airport flow. | Fare/booking/detail/history/status/track follow standard booking shapes. | `400`, `401`, `403`, `404` |
| `outstation` | `POST /fare-estimate`<br>`POST /book`<br>`PATCH /update`<br>`GET /details`<br>`GET /history`<br>`PATCH /cancel`<br>`GET /status`<br>`GET /track`<br>`POST /apply-promo`<br>`POST /remove-promo`<br>`POST /apply-reward`<br>`POST /remove-reward`<br>`POST /pause`<br>`POST /resume` | Firebase auth boundary | Same as ride booking flow plus pause/resume action bodies. | Standard booking responses. | `400`, `401`, `403`, `404` |
| `parcel` | `POST /fare-estimate`<br>`POST /book`<br>`GET /details`<br>`GET /history`<br>`PATCH /cancel`<br>`GET /status`<br>`PATCH /update`<br>`POST /apply-promo`<br>`POST /remove-promo`<br>`POST /apply-reward`<br>`POST /remove-reward` | Firebase auth boundary | Parcel booking body, booking id query/body. | Standard booking responses. | `400`, `401`, `403`, `404` |
| `vehicle` | `POST /available-cab`<br>`POST /fare-estimate` | Public or auth-dependent depending on controller logic | Search/fare request body. | Returns eligible vehicle list or fare estimate object. | `400`, `401`, `403`, `404` |

### Driver API Inventory

| Route group | Endpoints | Auth / role / permission | Request shape | Success shape | Typical error codes |
|---|---|---|---|---|---|
| `driverProfile` | `POST /register`<br>`GET /me`<br>`GET /summary`<br>`GET /`<br>`GET /:uid`<br>`PUT /:uid`<br>`DELETE /:uid/delete`<br>`PUT /:uid/recover` | Driver routes use `DRIVER` role for self-service; admin routes use `ADMIN`, `SUPER_ADMIN`, `STAFF` | Body for register/update; `uid` path params for admin CRUD. | Profile/me/summary return `item` or dashboard summary.<br>Admin list returns `rows` + `summary`. | `400`, `401`, `403`, `404` |
| `driverStatus` | `GET /`<br>`GET /activity`<br>`PATCH /toggle` | `authMiddleware + requireActiveAccount + requireAnyRole(['DRIVER'])` | No body or small status toggle body. | Returns current status / activity log. | `400`, `401`, `403`, `404` |
| `driverVehicle` | `POST /create`<br>`GET /`<br>`GET /approved`<br>`GET /pending`<br>`GET /active`<br>`GET /:id`<br>`PUT /:id`<br>`DELETE /:id/delete`<br>`PATCH /:id/default`<br>`PATCH /:id/active` | Driver role | Vehicle form body + path params for driver vehicle id. | List returns `rows` + `summary`.<br>Detail returns `item`.<br>Actions return updated vehicle. | `400`, `401`, `403`, `404` |
| `driverVehicleDocument` | `GET /configs`<br>`GET /`<br>`GET /summary`<br>`GET /:documentId`<br>`POST /upsert`<br>`GET /:documentId/logs`<br>`POST /:documentId/resubmit` | Driver role | Document payload body, `documentId` path params. | Config/list return `rows` + `summary`.<br>Detail/logs return `item` or `rows`. | `400`, `401`, `403`, `404` |
| `bookingRequest` | `GET /`<br>`GET /:id`<br>`POST /:id/accept`<br>`POST /:id/reject` | Driver role | Request id path param. | List returns `rows` + `summary`.<br>Detail returns `item`.<br>Accept/reject return updated request. | `400`, `401`, `403`, `404` |
| `driverBooking` | `GET /active`<br>`GET /history`<br>`GET /scheduled`<br>`GET /cancellation-reasons`<br>`GET /:bookingId`<br>`POST /:bookingId/arrived`<br>`POST /:bookingId/verify-otp`<br>`POST /:bookingId/start`<br>`POST /:bookingId/start-return`<br>`POST /:bookingId/no-show`<br>`POST /:bookingId/complete`<br>`POST /:bookingId/cash-collect`<br>`POST /:bookingId/cancel` | Driver role | Booking id path param + lifecycle bodies. | Active/detail return `item`.<br>History/scheduled return `rows` + `summary`.<br>Lifecycle actions return updated booking. | `400`, `401`, `403`, `404` |
| `driverFinance` | `GET /wallet`<br>`GET /wallet/history`<br>`GET /reward/history`<br>`POST /wallet/redeem-reward-coins`<br>`GET /earnings/summary`<br>`GET /earnings/recent` | Driver role | Wallet/reward query or action body. | Wallet/summary endpoints return `item`.<br>History returns `rows` + `summary`. | `400`, `401`, `403`, `404` |
| `driverSafety` | `GET /contacts`<br>`POST /contacts`<br>`PUT /contacts/:contactId`<br>`DELETE /contacts/:contactId`<br>`PATCH /contacts/:contactId/primary`<br>`POST /sos`<br>`GET /alerts`<br>`GET /alerts/history`<br>`GET /alerts/:alertId` | Driver role | Contact ids and alert payloads. | Contacts/alerts use list/detail shapes as appropriate. | `400`, `401`, `403`, `404` |
| `driverBankDetails` | `GET /`<br>`PUT /`<br>`DELETE /` | Driver role | Bank detail body for upsert. | Get returns `item`.<br>Upsert returns updated bank details. | `400`, `401`, `403`, `404` |
| `driverSettings` | `GET /`<br>`PUT /`<br>`POST /reset`<br>`DELETE /end-of-day-destination` | Driver role | Settings body or no body. | Get returns `item`.<br>Update/reset return updated settings. | `400`, `401`, `403`, `404` |
| `driverReferral` | `GET /`<br>`GET /summary` | Driver role | No body. | Returns referral summary object. | `401`, `403` |
| `driverDocument` | `GET /configs`<br>`GET /`<br>`GET /summary`<br>`GET /:documentId`<br>`POST /upsert`<br>`GET /:documentId/logs`<br>`POST /:documentId/resubmit` | Driver role | Document payload body, `documentId` path params. | Config/list return `rows` + `summary`.<br>Detail/logs return `item` or `rows`. | `400`, `401`, `403`, `404` |

## 3) Tenant / Role Verification Checklist

### Merchant endpoints

- verify `merchantId` is resolved from the signed merchant token
- verify inactive or blocked merchant returns `403`
- verify disabled feature returns `403`
- verify no query leaks cross tenant data
- verify `merchantId` is enforced on all list/detail/action endpoints

### Admin endpoints

- verify RBAC permission matches route intent
- verify merchant-specific admin flows are scoped when merchant filter is supported
- verify audit logs are written for all critical mutations
- verify admin list endpoints respect filters and pagination

### Base user and driver endpoints

- verify auth middleware is applied consistently
- verify role-gated routes reject wrong roles with `403`
- verify public routes do not accidentally require auth
- verify token based routes reject expired or missing token with `401`

## 4) Smoke Verification Checklist

Run these before frontend handoff:

### Admin smoke

- create merchant
- update merchant
- block merchant
- unblock merchant
- delete merchant
- list merchants
- merchant details
- RBAC roles, permissions, audit logs
- bookings list, details, create, update, cancel, export
- vehicle category and service type CRUD
- document config CRUD
- directory CRUD for country, state, city, language, market country
- notification template and campaign CRUD
- revenue settings read/update

### Merchant smoke

- sign in
- sign out
- profile/me
- dashboard overview
- dashboard features
- merchant users CRUD
- merchant drivers CRUD
- merchant vehicles CRUD
- merchant bookings list/detail/create/update/cancel
- merchant document rules CRUD
- merchant promo code CRUD
- merchant banner CRUD
- merchant referral settings/history
- merchant reward settings/history
- merchant milestone CRUD/history
- merchant audit log list/detail

### Base user smoke

- signup
- signin
- OTP verify
- forgot password flow
- profile read/update
- wallet and reward history
- payment methods CRUD
- notification list/read flow
- favorite location CRUD
- emergency contact CRUD
- common locations fetch
- ride booking for local, airport, rental, outstation, parcel
- promo apply/remove
- reward apply/remove
- ride status/detail/history/timeline

### Driver smoke

- register / profile load
- driver status toggle
- driver vehicle CRUD
- driver vehicle document upsert/resubmit
- booking requests list/accept/reject
- driver booking active/history/scheduled
- booking lifecycle: arrived, start, return, no-show, complete, cash collect, cancel
- wallet/reward history
- earnings summary/recent
- safety contacts and alerts
- bank details upsert
- driver settings update/reset
- driver referral summary
- driver documents CRUD

## 5) Freeze and Version Policy

- once frontend receives this contract, request/response keys should not change silently
- if a breaking change is needed, add a new endpoint or versioned contract note
- do not rename fields without a migration plan
- keep old aliases until frontend has migrated
- update this file whenever a route is added, removed, or changed

## 6) Source Of Truth

This document should be kept in sync with:
- [`src/api/v1/index.js`](/home/riya-soner/nis_ptojects/rideswift_saas_backend/src/api/v1/index.js)
- all `src/api/v1/routes/**`
- [`docs/admin-response-contract.md`](/home/riya-soner/nis_ptojects/rideswift_saas_backend/docs/admin-response-contract.md)
