# Module-wise Commit Strategy

Use this order when splitting work into commits so the history stays readable and each commit stays focused.

## 1. Infrastructure And Stability

- Prisma schema changes
- migrations
- client generation
- health checks
- shared validation helpers

Suggested commit message:

```bash
chore: stabilize prisma schema and health checks
```

## 2. Merchant Auth And Access

- merchant sign in
- merchant `me`
- merchant access snapshot
- merchant access helper cleanup
- merchant access grants and audit logs

Suggested commit message:

```bash
feat: add merchant auth and access snapshots
```

## 3. Merchant Management Modules

- users
- drivers
- vehicles
- bookings
- pricing
- document rules
- info pages
- audit logs

Suggested commit message:

```bash
feat: clean merchant management modules
```

## 4. Admin RBAC And Platform Access

- admin role/permission groups
- permission middleware
- route guards
- platform settings access

Suggested commit message:

```bash
feat: tighten admin permission flow
```

## 5. Notifications

- admin notification templates
- admin notification campaigns
- merchant notification inbox support
- push notification delivery updates

Suggested commit message:

```bash
feat: expand notification delivery and inbox flows
```

## 6. Docs And Postman

- postman collection generator
- postman environment
- response examples
- usage notes

Suggested commit message:

```bash
docs: sync postman collection with current API contracts
```

## 7. Tests

- access rules
- validation helpers
- smoke flow coverage

Suggested commit message:

```bash
test: cover access and validation flows
```

## Practical Rule

- One commit should cover one module or one vertical slice.
- Avoid mixing schema, route, and docs changes in the same commit unless they are part of one small feature.
- If a change touches both controller and helper for the same module, keep them together.
- If a change affects generated Postman files, update the generator first, then regenerate the JSON and README.
