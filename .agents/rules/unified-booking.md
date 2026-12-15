# Unified Booking Enforcement Rule

1. **Single Source for Booking Operations**: All user-facing ride searches, package lookups, fare estimates, booking creations, cancellations, tracking, and ride status endpoints MUST be created inside the **Unified Booking module** (`src/api/v1/routes/user/booking/unifiedBooking.routes.js`, `src/api/v1/controller/user/booking/unifiedBooking.controller.js`, and `src/api/v1/helper/user/booking/unifiedBooking.helper.js`).
2. **No Fragmented Routes**: Do NOT create new booking or search endpoints in separate individual ride files (e.g. `rentalRide.routes.js`, `outstationRide.routes.js`, `airportRide.routes.js`). All search, lookup, and booking APIs must be centralized in `unifiedBooking`.
3. **Multi-Service Support**: Unified Booking endpoints must handle all service types (`LOCAL`, `RENTAL`, `OUTSTATION`, `AIRPORT`, `PARCEL`) in a unified, consistent schema.
