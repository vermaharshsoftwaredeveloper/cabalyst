# RideSwift SaaS Backend

RideSwift ka backend server. Ye project Node.js, Express, Prisma, PostgreSQL, Socket.IO aur related services par based hai.

## Requirements

- Node.js 18+ recommended
- Yarn 1.22.x
- PostgreSQL running locally ya remote
- `.env` file with valid values

## Installation

1. Repository clone karo.
   ```bash
   git clone <your-repo-url>
   cd rideswift_saas_backend
   ```

2. Dependencies install karo.
   ```bash
   yarn install
   ```

3. Environment file banao.
   - Root me `.env` file honi chahiye.
   - Agar `.env.example` available ho to usko copy karke `.env` banao.
   - `DATABASE_URL` aur baaki required credentials update karo.
   - Agar local API ko public share karna hai, to `NGROK_AUTHTOKEN` bhi set kar sakte ho.

4. Prisma client generate karo.
   ```bash
   yarn prisma:generate
   ```

5. Database migrations chalao.
   ```bash
   yarn prisma:migrate
   ```

6. Seed data chahiye ho to seed run karo.
   ```bash
   yarn prisma:seed
   ```

   RBAC seed ke liye alag command bhi available hai:
   ```bash
   yarn rbac:seed
   ```

## Run Project

Development mode:

```bash
yarn dev
```

Production mode:

```bash
yarn start
```

Default port `8000` hai, agar `PORT` set nahi kiya gaya ho.

Local API ko public URL par share karne ke liye:

1. Backend ko local me run karo:
   ```bash
   yarn dev
   ```

2. Dusre terminal me tunnel start karo:
   ```bash
   yarn ngrok
   ```

Ye script official `ngrok http` command use karke tunnel open karega aur public HTTPS URL print karega. Ngrok inspector `http://127.0.0.1:4040` par milega.

## Optional Commands

- Prisma validate:
  ```bash
  yarn prisma:validate
  ```

- Storybook run:
  ```bash
  yarn storybook
  ```

- Storybook build:
  ```bash
  yarn storybook:build
  ```

- Ngrok tunnel:
  ```bash
  yarn ngrok
  ```
  - `PORT` default `8000` hoga.
  - Optional `NGROK_AUTHTOKEN` `.env` me set kar sakte ho.

## Notes

- Project me PostgreSQL required hai, isliye local database start hona chahiye before migrations.
- `.env` me sensitive secrets commit mat karo.
- Agar first time setup me issue aaye to pehle `yarn prisma:generate` aur `yarn prisma:migrate` dobara run karo.

## Smoke Test

Windows par smoke test ke liye ye command available hai:

```bash
yarn smoke
```

Is command ko chalane se pehle local environment variables aur database ready hone chahiye.
