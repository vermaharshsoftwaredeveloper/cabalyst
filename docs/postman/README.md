# RideSwift Full Postman Collection

Import these two files into Postman:

1. `docs/postman/merchant-admin.environment.json`
2. `docs/postman/merchant-admin.collection.json`

If you only want the Cab Admin surface area, import the separate admin-only bundle instead:

1. `docs/postman/rideswift-admin.environment.json`
2. `docs/postman/rideswift-admin.collection.json`

## Setup

- Run `Admin -> Admin Auth -> Admin Sign In` first to populate `adminToken`.
- Seed the merchant tenant from `Admin -> Admin Merchant Management -> Create Merchant`.
- Run `Merchant -> Merchant Auth -> Merchant Sign In` to auto-fill `merchantToken`.
- Use `User -> User Auth` to populate `userToken` for passenger flows.
- Use `User -> User Auth -> Driver Phone Test Login` to populate `driverToken`, and `Driver -> Driver Profile -> Register Driver` to populate `driverUid` when testing driver flows.
- `User Trip Variants` contains Airport, Rental, Outstation, and Parcel booking flows with the same structure as the backend route groups.
- `Driver Booking`, `Driver Finance`, and `Driver Safety` mirror the main driver-side APIs in the backend.

## Notes

- The collection uses fake sample data and Postman dynamic values like `{{$timestamp}}`.
- A few requests depend on master data already existing in the database. If a request needs a seed id, populate it from the prerequisite calls or your own existing data.
- Search fields are documented in each request description when the backend list helper exposes a `search` query.
- The sample bodies are intentionally complete enough to show what each endpoint expects, but you may still need to swap in real ids from your database.

