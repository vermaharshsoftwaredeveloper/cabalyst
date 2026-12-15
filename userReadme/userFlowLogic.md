# User Flow Logic

This file explains the user journey in logic form, not just as a route list.
It is meant to help development, onboarding, and future scaling decisions.

## 1. Core Idea

- UI is Figma-driven.
- Backend is use-case driven.
- The same booking engine should work for all ride types.

Do not build separate logic for every screen. Keep shared lifecycle rules and split only service-specific behavior.

## 2. Main User Journey

1. User signs up or signs in.
2. Passenger profile is completed.
3. User selects or searches a location.
4. User sees recent and favorite places.
5. User picks a service.
6. App calculates fare.
7. User applies promo if available.
8. User books the ride or parcel.
9. Booking enters tracking lifecycle.
10. User follows the trip until completion.
11. User pays, reviews, or repeats the flow.

## 3. Auth Logic

- Signup or sign-in happens first.
- OTP is used when required.
- Token is stored on the client.
- Profile and settings load after login.

All booking and profile actions depend on an authenticated user.

## 4. Passenger Setup Logic

After login, the app expects a passenger profile.

Why it exists:
- visible user identity
- booking and notification support
- emergency and payment support

If passenger onboarding is incomplete, keep the user in setup mode.

## 5. Location Logic

Location is the base for all booking flows.

Why recent and favorites are separate:
- Recent is based on actual activity.
- Favorites is deliberate and user-managed.
- Figma comments asked to keep them separate.

Logic:
- recent addresses are stored per user
- favorites are stored separately
- location search should support state, city, pickup, and destination

## 6. Profile And Account Logic

The account area is the user control center.

It should manage:
- wallet
- payment methods
- favorite locations
- emergency contacts
- settings
- notifications

Profile data is user-owned master data and can affect every ride.

## 7. Wallet And Payment Logic

Wallet and payment methods are separate concerns.

- wallet balance is stored credit state
- transactions show top-up, ride payment, referral bonus, refunds, or adjustments
- user can save multiple payment methods
- one method can be default
- cash can still stay valid depending on service rules

### Cash Ride Logic

- cash is not just a payment method toggle; it has a small settlement lifecycle
- admin can set the minimum driver wallet balance required to accept cash rides
- the threshold is checked before the driver accepts the booking
- when the trip ends, the booking can still be in a cash-pending state until cash is collected
- cash collection and commission settlement should be idempotent and tracked separately from trip completion

## 8. Promo Logic

Promo should never be hardcoded on the frontend.

Source of truth:
- admin promo configuration
- service type
- city/state scope
- expiry
- usage rules
- minimum order value

Flow:
1. app asks for available promos
2. backend filters promos by current booking context
3. user applies one promo
4. booking summary recalculates
5. remove promo restores original amount

Promo must be applied by booking context, not by screen name.

## 9. Booking Logic

This is the central system.

Shared booking lifecycle:
- estimate
- select vehicle
- apply promo
- confirm booking
- assign driver
- track trip
- cancel or complete
- pay and review
- cash rides may add a post-completion cash collection step before the booking is fully settled

What stays common:
- booking status handling
- timeline events
- driver assignment state
- cancellation state
- payment finalization

What varies by service:
- fare breakdown
- extra rules
- data fields
- schedule handling
- pause/resume support

## 10. Local Ride Logic

Local ride is the base ride flow.

Logic:
- user selects pickup and drop
- app fetches available cabs and fare
- user chooses vehicle
- promo is applied if available
- booking enters searching state
- driver is assigned
- active tracking begins
- ride completes

Common UI states:
- search
- confirm
- active
- completed
- cancelled

## 11. Airport Logic

Airport ride is a structured ride flow.

Logic:
- user picks airport trip type
- flight or terminal details may be entered
- fare estimate is calculated
- ride is confirmed
- trip is tracked

Special rules:
- airport booking may need flight-aware validation
- fare may include airport surcharge
- service is usually more structured than local

## 12. Rental Logic

Rental is package-based.

Logic:
- user selects package duration or distance
- user selects vehicle category
- fare is calculated for the package
- ride is booked as a scheduled service
- tracking and history remain available

Special rules:
- package should define the base price
- extra charges can depend on time or distance overage
- update flow must stay within package constraints

## 13. Outstation Logic

Outstation is the most rule-heavy service.

Logic:
- user selects pickup and destination
- user chooses one-way or round-trip
- user sets departure date
- return date becomes mandatory for round-trip
- app calculates route-based fare
- user confirms booking
- trip remains scheduled until start

Special rules:
- driver allowance may be part of fare
- toll, parking, and night charge may be added
- pause/resume is allowed only here
- driver details may appear only near trip time

## 14. Parcel Logic

Parcel is a delivery flow, not a ride flow.

Logic:
- user enters pickup and drop
- user adds sender and receiver contact details
- app calculates parcel fare
- user confirms booking
- parcel moves through delivery lifecycle

Special rules:
- sender and receiver must stay logically separate
- tracking should focus on delivery progress rather than passenger ride state

## 15. Live Tracking Logic

Tracking is not the same as booking.

Tracking should answer:
- where is the booking now
- what stage is active
- who is the assigned driver
- what actions are currently allowed

Figma-based rules:
- driver details should show only near scheduled trip time
- pause ride is only for outstation
- frontend should use backend flags rather than guessing

## 16. Timeline And Activity Logic

Activity should be a filtered view of booking history.

Buckets:
- completed
- scheduled
- cancelled
- active

Why this matters:
- users should not see all bookings in one flat list
- history becomes easier to understand
- different services can still be shown in one unified activity screen

## 17. Share And SOS Logic

Safety actions should be user-controlled and booking-specific.

Share ride:
- create a share entry for a booking
- allow copying or sending a live tracking link
- useful during active trips

SOS:
- create emergency alert for the current booking
- store alert history
- make the action available from live trip screens

## 18. Review Logic

Review is a post-completion action.

Logic:
- user can review only after a valid trip
- review should be linked to a target type and target id
- skip review should be allowed when user does not want to rate

Review data should be tied to completed service usage.

## 19. UI Rule Logic

Instead of hardcoding screen behavior in frontend, backend can send direct flags.

Examples:
- `showDriverDetails`
- `trackingEnabled`
- `canPauseRide`
- `canResumeRide`
- `isPaused`
- `driverRevealAt`

Why this is useful:
- frontend stays simple
- service-specific behavior stays centralized
- future clients can reuse the same response contract

## 20. Scaling Logic

Keep common:
- booking master
- timeline
- payment state
- promo handling
- activity history

Split only where needed:
- airport details
- rental package logic
- outstation trip mode and pause/resume
- parcel sender/receiver handling

Result:
- less duplication
- easier admin management
- easier driver app integration
- cleaner future microservices

## 21. Final Mental Model

Think of the app like this:
- user identity comes first
- location comes next
- booking is the core object
- each service is a controlled variant of booking
- admin config drives business rules
- frontend should trust backend flags

That is the cleanest way to keep the app scalable and Figma-aligned.
