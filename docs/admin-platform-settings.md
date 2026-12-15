# Admin Platform Settings

This document explains the backend-side platform settings system for RideSwift.

Goal:
- Manage live service/features from admin backend.
- Keep `AdminPlatformSetting` as the source of truth for current state.
- Keep `AdminAuditLog` as the source of truth for history.
- Allow `SUPER_ADMIN` to delegate limited settings access to selected admins.

## Core Idea

Every switchable service or feature has a stable key.

Examples:
- `service.local_rides`
- `service.airport_rides`
- `booking.book_for_later`
- `driver.booking_actions`
- `driver.back_to_back_trips`
- `driver.in_app_chat`
- `driver.pause_ride_shop_stop`
- `pricing.referral_program`
- `promo.code`
- `reward.redemption`

Rules:
- `ON/OFF` state is stored in `AdminPlatformSetting`.
- Who changed it is stored in `AdminAuditLog`.
- Who may change it is stored in `AdminPlatformSettingAccess`.

## Data Models

### 1) `AdminPlatformSetting`

Stores the current live value.

Important fields:
- `key`
- `group`
- `value`
- `description`
- `isActive`
- `updatedAt`

### 2) `AdminAuditLog`

Stores history of each change.

For settings, we write:
- `module = SETTINGS`
- `action = FEATURE_SETTING_UPDATE` or similar
- `entityId = feature key`
- `oldValue`
- `newValue`

### 3) `AdminPlatformSettingAccess`

Stores per-admin access for the settings module.

Important fields:
- `adminId`
- `allowedGroups`
- `allowedKeys`
- `canRead`
- `canUpdate`
- `canDelete`
- `grantedBy`

## Access Rules

- `SUPER_ADMIN` bypasses all settings checks.
- Assigned admins can only access allowed groups/keys.
- If `canRead` is false, the admin cannot list or view settings.
- If `canUpdate` is false, the admin cannot update or toggle settings.
- If `canDelete` is false, the admin cannot delete settings.

## API Endpoints

### Platform settings

- `GET /setting/features`
- `GET /setting/features/:key`
- `PATCH /setting/features/:key`
- `PATCH /setting/features/:key/toggle`
- `PATCH /setting/features/bulk`
- `GET /setting/history`
- `POST /setting/seed`

### Access delegation

- `GET /setting/access`
- `GET /setting/access/:adminId`
- `POST /setting/access`
- `PUT /setting/access`
- `DELETE /setting/access/:adminId`

## Grouping

Available setting groups:
- `BOOKING`
- `SAFETY`
- `PRICING`
- `DRIVER`
- `SERVICE`
- `PAYMENT`
- `NOTIFICATION`
- `GENERAL`

UI/backend grouping labels:
- Booking Features
- Safety & Verification
- Pricing & Rewards
- Driver Features
- Service Availability
- Payment Features
- Notification Features
- General Settings

## Default State

Seeded defaults are controlled by the catalog in:
- `src/api/v1/constants/platformSetting.constant.js`

General rule:
- core service availability defaults to `ON`
- optional experiments and monetization extras can default to `OFF`

## Seed Commands

### RBAC seed

```bash
yarn rbac:seed
```

This seeds:
- system RBAC catalog
- system permission groups
- default platform setting access for SuperAdmin users

### Platform settings seed

Use the admin route:

```http
POST /setting/seed
```

This seeds missing platform setting rows from the feature catalog.

## Runtime Hooks Already Wired

The following backend flows already respect platform settings:

- booking lifecycle actions for drivers
- booking request accept/reject
- back-to-back driver dispatch filtering
- in-app booking message flow
- outstation pause/resume
- referral summary and referral progress

## Recommended Workflow

1. Add a new key in `platformSetting.constant.js`.
2. Seed default setting if needed.
3. Wire the feature check into the actual business flow.
4. Add an admin audit trail through the existing helper.
5. Grant access to a selected admin through `AdminPlatformSettingAccess`.

## Notes

- Do not create random keys directly from UI.
- Keep catalog keys stable.
- Prefer one backend check per business flow entry point.
- For history screens, read from `AdminAuditLog`, not from the current settings table.
