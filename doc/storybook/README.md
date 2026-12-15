# Project Storybook Docs

This folder mirrors the source tree in a clean, folder-first way.

## Purpose

These docs explain the backend in a way that is easy to browse by app area and by module.

## Suggested Reading Order

1. `index.mdx`
2. `app-wise/overview.mdx`
3. `app-wise/architecture.mdx`
4. `app-wise/auth-and-roles.mdx`
5. `app-wise/route-map.mdx`
6. `module-wise/admin/README.md`
7. `module-wise/merchant/README.md`
8. `module-wise/user/README.md`
9. `module-wise/driver/README.md`

## Tree

- `index.mdx`
- `app-wise/`
  - `README.md`
  - `overview.mdx`
  - `architecture.mdx`
  - `request-lifecycle.mdx`
  - `auth-and-roles.mdx`
  - `route-map.mdx`
  - `api-endpoints.mdx`
  - `deployment.mdx`
  - `env-config.mdx`
  - `jobs-and-cron.mdx`
  - `audit-and-logging.mdx`
  - `testing-strategy.mdx`
- `module-wise/`
  - `README.md`
  - `admin/`
  - `merchant/`
  - `user/`
  - `driver/`

## Writing Rule

- Keep every page tied to real files and real behavior.
- Prefer current implementation status over future promises.
- Mention open gaps clearly so the handoff stays honest.
