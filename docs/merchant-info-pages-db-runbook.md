# Merchant Info Pages DB Runbook

Use this checklist when you want the new `merchant_info_pages` table to exist in the local database used by the app and smoke harness.

## 1) Confirm the target database

The repo currently reads `DATABASE_URL` from [`.env`](/home/riya-soner/nis_ptojects/rideswift_saas_backend/.env).

Make sure the same database is used by:
- Prisma migrations
- the app
- the smoke harness
- Postman local testing

## 2) Start PostgreSQL

Make sure PostgreSQL is running and reachable on the host and port from `DATABASE_URL`.

Current local config in this repo points to:
- `localhost:5432`

## 3) Verify the schema exists in repo

The new migration should be present at:
- [`prisma/migrations/20260603153000_merchant_info_pages/migration.sql`](/home/riya-soner/nis_ptojects/rideswift_saas_backend/prisma/migrations/20260603153000_merchant_info_pages/migration.sql)

The Prisma model should also be present in:
- [`prisma/schema.prisma`](/home/riya-soner/nis_ptojects/rideswift_saas_backend/prisma/schema.prisma)

## 4) Generate Prisma client

Run:

```bash
yarn prisma:generate
```

## 5) Apply migrations to the live local database

Run:

```bash
yarn prisma migrate deploy
```

This is the step that creates `merchant_info_pages` in the target database.

## 6) Seed RBAC / super admin if needed

If you need admin login for Postman or smoke:

```bash
yarn rbac:seed
```

## 7) Verify the table exists

After migration, confirm the table exists before running smoke:

- `merchant_info_pages`

You can verify by either:
- checking Prisma migration status
- connecting to the DB directly
- rerunning the smoke harness

## 8) Run smoke

Run:

```bash
node scripts/smoke.mjs
```

Expected result:
- `FAIL = 0`
- `WARN = 0`
- `merchant_info_pages` queries should no longer throw `P2021`

## 9) If migration fails

Common causes:
- wrong `DATABASE_URL`
- PostgreSQL not running
- wrong database name
- user/password mismatch
- migration applied to a different database than the app/smoke is using

## 10) Golden rule

Do not assume the table exists just because the migration file is in git.
The migration must be applied to the exact database used by the running app.
