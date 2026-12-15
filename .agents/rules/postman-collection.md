# Strict Single Postman Collection Enforcement Rule

1. **Sole Source of Truth**: All future Postman requests, updates, refactors, request bodies, headers, query parameters, variables, or folder additions MUST be performed EXCLUSIVELY inside `docs/postman/merchant-admin.collection.json` (and its companion environment `docs/postman/merchant-admin.environment.json`).
2. **No Fragmented Collections**: Do NOT add, edit, or update endpoints in `rideswift-admin.collection.json`, `User_Side_APIs.postman_collection.json`, or any other fragmented collection files.
3. **Full Platform Coverage**: `docs/postman/merchant-admin.collection.json` is the sole unified source of truth for all APIs across the entire platform (Admin, Merchant, Driver, User/Passenger, and Utilities).
