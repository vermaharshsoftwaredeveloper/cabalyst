# Admin Platform Settings - Hindi Quick Note

Ye document backend admin platform settings ka short Hindi summary hai.

## Iska purpose

- Admin backend se services aur features ko `ON/OFF` karna.
- `SUPER_ADMIN` ko full control dena.
- Selected admins ko limited access dena.
- Har change ka history track rakhna.

## Current state

Current `ON/OFF` state `AdminPlatformSetting` me store hoti hai.

Examples:
- `service.local_rides`
- `service.airport_rides`
- `booking.book_for_later`
- `driver.booking_actions`
- `driver.back_to_back_trips`
- `pricing.referral_program`

## History tracking

Kisne kya change kiya, ye `AdminAuditLog` me store hota hai.

Har update me ye save hota hai:
- old value
- new value
- changed by
- timestamp
- feature key

## Access control

Kaun settings dekh ya update kar sakta hai, ye `AdminPlatformSettingAccess` me store hota hai.

Rules:
- `SUPER_ADMIN` ko full access
- baaki admins ko sirf assigned groups/keys
- read, update, delete alag-alag control ho sakta hai

## Main APIs

- `GET /setting/features`
- `GET /setting/features/:key`
- `PATCH /setting/features/:key`
- `PATCH /setting/features/:key/toggle`
- `PATCH /setting/features/bulk`
- `GET /setting/history`
- `GET /setting/access`
- `POST /setting/access`

## Recommended flow

1. New feature key catalog me add karo.
2. Default value seed karo.
3. Runtime flow me feature check lagao.
4. Audit log se history track karo.
5. Access mapping se admin permissions control karo.

## Simple rule

Jo feature codebase me already hai, usi ko pehle toggle me lao.
Random UI key mat banao.

