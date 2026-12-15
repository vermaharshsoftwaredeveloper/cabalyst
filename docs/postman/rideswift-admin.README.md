# RideSwift Admin Postman Collection

Import these two files into Postman:

1. `docs/postman/rideswift-admin.environment.json`
2. `docs/postman/rideswift-admin.collection.json`

## Setup

- Run `Admin -> Admin Auth -> Admin Sign In` first to populate `adminToken`.
- This bundle is admin-only, so it focuses on the sidebar modules: Manage Plans, Manage Merchants, RBAC, Billings, Audit Logs, Vehicle Management, Notifications, Settings, Documents, Directories, Reports, and Zones.
- If you need the merchant, user, or driver APIs too, import `merchant-admin.collection.json` instead.

## Notes

- The collection uses fake sample data and Postman dynamic values like `{{$timestamp}}`.
- A few requests depend on master data already existing in the database. If a request needs a seed id, populate it from the prerequisite calls or your own existing data.
- Search fields are documented in each request description when the backend list helper exposes a `search` query.

