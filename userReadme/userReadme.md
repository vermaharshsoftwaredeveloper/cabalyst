# User Module README

This file documents the current user-side backend flow, major APIs, lifecycle rules, and realtime behavior.

Assumption: the v1 router is mounted at `/api/v1`.

## Core Rules

- `Booking` is the main source of truth for all user trip states.
- Local, airport, rental, outstation, and parcel all use the same shared booking core.
- Scheduled driver reveal is backend-controlled. Frontend should not bypass it.
- Timeline and activity data now use a normalized response shape.
- Private user routes are protected with auth middleware.

## Main User Flow

1. User signs in.
2. Passenger onboarding/profile is loaded.
3. User searches pickup/drop and gets fare or vehicle options.
4. User books a service.
5. Booking moves through `SEARCHING / WAITING / ACCEPTED / ARRIVED / IN_PROGRESS / COMPLETED`.
6. User sees timeline, tracking, share, SOS, and review actions based on booking state.
7. Scheduled bookings use reveal windows for driver details and tracking.

## Security And Access

Protected route groups:

- `/api/v1/user`
- `/api/v1/passenger`
- `/api/v1/profile`
- `/api/v1/promo`
- `/api/v1/ride`
- `/api/v1/rideTimeline`
- `/api/v1/airport`
- `/api/v1/rental`
- `/api/v1/outstation`
- `/api/v1/parcel`

Mixed route group:

- `/api/v1/location`
  - public: states and cities
  - protected: `save-draft`, `save-address`, `recent-addresses`

Review routes:

- submit and skip are protected
- public read route remains available:
  - `GET /api/v1/review/:targetType/:targetId`

## User Realtime

Implemented socket behavior:

- connect or reconnect emits `booking.active.snapshot`
- subscribed booking rooms receive `driver.location.updated`
- scheduled reveal rules still apply in status and tracking APIs

Main socket files:

- `src/api/v1/socket/socket.server.js`
- `src/api/v1/services/realtime.service.js`
- `src/api/v1/socket/README.md`

## User API Areas

### 1. Auth And Onboarding

Routes:

- `POST /api/v1/auth/signup-email`
- `POST /api/v1/auth/verify-email-otp`
- `POST /api/v1/auth/signin-email`
- `POST /api/v1/auth/social`
- `POST /api/v1/auth/phone/firebase-signin`
- `POST /api/v1/auth/phone/test-login`
- `POST /api/v1/passenger/onboard`
- `GET /api/v1/passenger/profile`
- `PUT /api/v1/passenger/profile/update`

### 2. Location

Routes:

- `GET /api/v1/location/states`
- `GET /api/v1/location/states/:stateId/cities`
- `GET /api/v1/location/cities`
- `GET /api/v1/location/cities/:cityId`
- `POST /api/v1/location/save-draft`
- `POST /api/v1/location/save-address`
- `GET /api/v1/location/recent-addresses`

### 3. Profile And Account

Routes:

- `GET /api/v1/profile`
- `GET /api/v1/profile/wallet`
- `GET /api/v1/profile/wallet/history`
- `GET /api/v1/profile/payment-methods`
- `POST /api/v1/profile/payment-methods`
- `DELETE /api/v1/profile/payment-methods/:paymentMethodId`
- `PUT /api/v1/profile/payment-methods/:paymentMethodId/default`
- `POST /api/v1/profile/locations`
- `GET /api/v1/profile/locations`
- `PUT /api/v1/profile/locations/:locationId`
- `DELETE /api/v1/profile/locations/:locationId`
- `GET /api/v1/profile/emergency-contacts`
- `POST /api/v1/profile/emergency-contacts`
- `DELETE /api/v1/profile/emergency-contacts/:contactId`
- `GET /api/v1/profile/settings`
- `PUT /api/v1/profile/settings`
- `POST /api/v1/profile/fcm-token`
- `GET /api/v1/profile/notifications`
- `GET /api/v1/profile/notifications/unread-count`
- `PUT /api/v1/profile/notifications/read-all`
- `PUT /api/v1/profile/notifications/:notificationId/read`

### 4. Reward

Routes:

- `GET /api/v1/profile/reward/history`
- `POST /api/v1/ride/apply-reward`
- `POST /api/v1/ride/remove-reward`
- `POST /api/v1/airport/apply-reward`
- `POST /api/v1/airport/remove-reward`
- `POST /api/v1/rental/apply-reward`
- `POST /api/v1/rental/remove-reward`
- `POST /api/v1/outstation/apply-reward`
- `POST /api/v1/outstation/remove-reward`
- `POST /api/v1/parcel/apply-reward`
- `POST /api/v1/parcel/remove-reward`

### Reward Logic

Rewards are coin-based.

What the user gives:

- referral code during signup or onboarding, if available
- `coins` when applying reward coins on a booking

Why this data is needed:

- referral code helps the backend create the referral snapshot
- coin count tells the backend how much reward discount the user wants to use

What the user does not need to calculate:

- coin to rupee conversion
- maximum usable coins per booking
- daily usage cap
- reward eligibility threshold

Why:

- admin reward settings decide those values
- backend reads booking data and applies the rules safely

How reward earning works:

- referral completion gives coins automatically
- milestone completion gives coins automatically
- the backend creates reward ledger entries

Why:

- reward earnings must stay server controlled
- users should not be able to self-credit coins

How reward spending works:

- user applies coins on a booking
- backend checks available balance
- backend checks admin reward settings
- backend stores the applied coin amount and reward discount
- user can remove the reward before final settlement if needed

Why:

- it prevents abuse
- it keeps one booking from consuming too many coins
- it makes cancelled bookings reversible

User reward history:

- `GET /api/v1/profile/reward/history`

What it shows:

- referral credits
- milestone credits
- booking reward debits
- reward release entries
- balance after each transaction

Why the user should read it:

- to understand where coins came from
- to see how many coins are available
- to confirm booking reward usage or release

Admin settings that control user reward usage:

- `coinsPerRupee`
- `maxCoinsPerApply`
- `maxCoinsPerDay`
- `maxDiscountPercentPerApply`
- `isRedemptionEnabled`

Why these settings matter:

- they define the discount value of coins
- they cap the maximum discount per booking
- they protect the system from overuse

### 5. Promo

Routes:

- `POST /api/v1/promo/available`
- `POST /api/v1/ride/apply-promo`
- `POST /api/v1/ride/remove-promo`
- `POST /api/v1/airport/apply-promo`
- `POST /api/v1/airport/remove-promo`
- `POST /api/v1/rental/apply-promo`
- `POST /api/v1/rental/remove-promo`
- `POST /api/v1/outstation/apply-promo`
- `POST /api/v1/outstation/remove-promo`
- `POST /api/v1/parcel/apply-promo`
- `POST /api/v1/parcel/remove-promo`

### 6. Local Ride

Routes:

- `POST /api/v1/ride/book`
- `GET /api/v1/ride/active`
- `GET /api/v1/ride/details/:bookingId`
- `GET /api/v1/ride/status/:bookingId`
- `PATCH /api/v1/ride/cancel/:bookingId`
- `GET /api/v1/ride/history`
- `GET /api/v1/ride/scheduled`
- `POST /api/v1/ride/driver-location`
- `POST /api/v1/ride/online-pay`

Backend behavior:

- active snapshot is available through socket reconnect
- cancel now safely releases assigned driver where required
- scheduled reveal rules are enforced in status and tracking reads
- ownership check is enforced in driver location reads

### 7. Timeline, Activity, Share, And SOS

Routes:

- `GET /api/v1/rideTimeline/timeline/:bookingId`
- `GET /api/v1/rideTimeline/activity`
- `GET /api/v1/rideTimeline/review-eligibility/:bookingId`
- `POST /api/v1/rideTimeline/share`
- `GET /api/v1/rideTimeline/share/:bookingId`
- `POST /api/v1/rideTimeline/emergency`
- `GET /api/v1/rideTimeline/emergency`

Notes:

- timeline response is normalized across service types
- activity supports completed and scheduled user history flows

### 8. Review

Routes:

- `POST /api/v1/review`
- `POST /api/v1/review/skip`
- `GET /api/v1/review/:targetType/:targetId`

### 9. Airport Ride

Routes:

- `POST /api/v1/airport/fare-estimate`
- `POST /api/v1/airport/book`
- `PATCH /api/v1/airport/update`
- `GET /api/v1/airport/details`
- `GET /api/v1/airport/history`
- `PATCH /api/v1/airport/cancel`
- `GET /api/v1/airport/status`
- `GET /api/v1/airport/track`

### 10. Rental Ride

Routes:

- `POST /api/v1/rental/fare-estimate`
- `POST /api/v1/rental/book`
- `PATCH /api/v1/rental/update`
- `GET /api/v1/rental/details`
- `GET /api/v1/rental/history`
- `PATCH /api/v1/rental/cancel`
- `GET /api/v1/rental/status`
- `GET /api/v1/rental/track`

### 11. Outstation Ride

Routes:

- `POST /api/v1/outstation/fare-estimate`
- `POST /api/v1/outstation/book`
- `PATCH /api/v1/outstation/update`
- `GET /api/v1/outstation/details`
- `GET /api/v1/outstation/history`
- `PATCH /api/v1/outstation/cancel`
- `GET /api/v1/outstation/status`
- `GET /api/v1/outstation/track`
- `POST /api/v1/outstation/pause`
- `POST /api/v1/outstation/resume`

Backend rules:

- pause and resume remain outstation-only
- user update is blocked once driver is assigned
- cancel is restricted to pre-start lifecycle states

### 12. Parcel

Routes:

- `POST /api/v1/parcel/fare-estimate`
- `POST /api/v1/parcel/book`
- `GET /api/v1/parcel/details`
- `GET /api/v1/parcel/history`
- `PATCH /api/v1/parcel/cancel`
- `GET /api/v1/parcel/status`
- `PATCH /api/v1/parcel/update`

Backend rules:

- parcel update is blocked after driver assignment
- parcel lifecycle follows the same protected cancel/update discipline

## Current Lifecycle Hardening

- passenger cancel works in searching and accepted flows
- assigned-driver cancel now releases the driver correctly
- late invalid updates are blocked for airport, rental, outstation, and parcel
- status logs are cleaner and more consistent
- scheduled driver reveal is enforced from backend reads
- `no_driver_found` emits clearer terminal and non-terminal realtime payloads

## Current Testing Status

Validated:

- backend startup smoke test
- local happy path
- passenger cancel
- driver cancel and redispatch
- driver no-show
- scheduled booking flow
- no-driver-found cleanup path
- socket snapshot and live location flow
- review submit and skip
- rental fare-estimate, book, history, and cancel/status reads
- outstation fare-estimate, book, history, and cancel/status reads
- airport fare-estimate, book, details, status, track, and cancel
- parcel fare-estimate, book, details, status, and cancel

## Known Limitations

- exact `arrivedAt` timestamp is not persisted in schema yet
- frontend button mapping is still a client responsibility
- Firebase push can be disabled gracefully if credentials are missing
- airport and parcel require master data such as airport, terminal, service type, and pricing configuration

## Main Code Map

- local ride:
  - `src/api/v1/helper/user/ride/rideBooking.helper.js`
- airport:
  - `src/api/v1/helper/user/airport/airportRide.helper.js`
- rental:
  - `src/api/v1/helper/user/rental/rentalRide.helper.js`
- outstation:
  - `src/api/v1/helper/user/outstation/outstationRide.helper.js`
- parcel:
  - `src/api/v1/helper/user/parcel/parcelBooking.helper.js`
- timeline:
  - `src/api/v1/helper/user/ride/rideTimeline.helper.js`
  - `src/api/v1/formatters/user/ride/rideTimeline.formatter.js`
