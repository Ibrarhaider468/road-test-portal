# RoadTest Portal

Cloud-based SaaS for road construction material testing and QC. Built for CMT labs, civil contractors, and engineering consultants in Pakistan.

**Status:** production-pilot ready (all phases through white-label branding + client portal).

## Stack

- **Next.js 14** (Pages Router) + React 18 + TypeScript
- **Tailwind CSS** — navy (`#0F2A47`) + safety-orange (`#FF6B00`)
- **PostgreSQL** via **Prisma ORM**
- **JWT** auth (httpOnly cookies) + **bcrypt** password hashing
- **PDFKit** reports, **Recharts** analytics, **Sentry** (optional)
- **Stripe** billing (mock mode for local/dev)
- Offline PWA field entry (service worker + IndexedDB)

## Prerequisites

- Node.js 18+ and npm
- PostgreSQL 14+ (local or managed)

## Local setup

### 1. Install dependencies

```bash
npm install
```

### 2. Configure environment

```bash
cp .env.example .env
```

Edit `.env` with at least `DATABASE_URL` and a strong `JWT_SECRET`.

### 3. Database

```bash
# Create DB if needed, then apply migrations + generate client
npx prisma migrate deploy
npx prisma generate

# Optional: demo company + users (PakRoad Materials Lab)
npm run prisma:seed
```

### 4. Start the app

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).  
Health: [http://localhost:3000/api/health](http://localhost:3000/api/health) → `{ "status": "ok" }`.

Demo logins (after seed):

| Email | Role | Password |
| --- | --- | --- |
| `admin@pakroad.demo` | Admin | `Password123!` |
| `pm@pakroad.demo` | Project Manager | `Password123!` |
| `engineer@pakroad.demo` | Site Engineer | `Password123!` |
| `labtech@pakroad.demo` | Lab Technician | `Password123!` |

## Environment variables

### Required

| Variable | Description |
| --- | --- |
| `DATABASE_URL` | PostgreSQL connection string |
| `JWT_SECRET` | Secret used to sign auth tokens (use a long random value in production) |

### App / auth

| Variable | Description |
| --- | --- |
| `JWT_EXPIRES_IN` | Token lifetime (default `7d`) |
| `NEXT_PUBLIC_APP_URL` | Public site URL (e.g. `https://your-app.vercel.app`) |

### Object storage (attachments)

| Variable | Description |
| --- | --- |
| `STORAGE_DRIVER` | `local` (default disk under `/uploads`) or `s3` / `r2` |
| `S3_ENDPOINT` | S3-compatible endpoint (e.g. Cloudflare R2) |
| `S3_REGION` | Region (`auto` for R2) |
| `S3_BUCKET` | Bucket name |
| `S3_ACCESS_KEY_ID` | Access key |
| `S3_SECRET_ACCESS_KEY` | Secret key |
| `S3_PUBLIC_URL` | Optional public CDN/base URL for objects |
| `S3_FORCE_PATH_STYLE` | `true` (default) for path-style endpoints |

Local default: leave S3 vars empty / `STORAGE_DRIVER=local`. Files are served via authenticated `/api/files/...`.

Production R2 example:

```env
STORAGE_DRIVER=s3
S3_ENDPOINT=https://<ACCOUNT_ID>.r2.cloudflarestorage.com
S3_REGION=auto
S3_BUCKET=roadtest-attachments
S3_ACCESS_KEY_ID=...
S3_SECRET_ACCESS_KEY=...
S3_PUBLIC_URL=https://cdn.yourdomain.com
```

Limits: images (JPG/PNG/WebP/GIF) and PDF only, max **10 MB** per file. Company logos (Enterprise branding): PNG/JPEG/WebP, max **2 MB**.

### Billing (Stripe)

| Variable | Description |
| --- | --- |
| `STRIPE_MODE` | `mock` for local (no real Stripe account) |
| `STRIPE_SECRET_KEY` | `sk_test_…` (or `sk_test_placeholder` in mock) |
| `STRIPE_WEBHOOK_SECRET` | Webhook signing secret |
| `STRIPE_PRICE_STARTER` | Stripe Price id for Starter |
| `STRIPE_PRICE_PROFESSIONAL` | Stripe Price id for Professional |
| `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` | Optional (future Elements) |

Plans: **Starter** (2 projects / 5 users), **Professional** (unlimited projects / 15 users), **Enterprise** (Contact Sales — white-label branding).

With `STRIPE_MODE=mock`, checkout/portal/webhooks are simulated. JazzCash/EasyPaisa can plug into `lib/payments/` later.

### Sentry (optional)

| Variable | Description |
| --- | --- |
| `NEXT_PUBLIC_SENTRY_DSN` | Leave empty to disable |
| `SENTRY_AUTH_TOKEN` | Source map upload (CI) |
| `SENTRY_ORG` / `SENTRY_PROJECT` | Sentry project identifiers |

## Useful scripts

| Script | Command |
| --- | --- |
| Dev server | `npm run dev` |
| Production build | `npm run build` |
| Start production | `npm start` |
| Lint | `npm run lint` |
| Prisma migrate (dev) | `npm run prisma:migrate` |
| Seed demo data | `npm run prisma:seed` |
| Formula verification | `npm run test:formulas` |
| Final QA gate (server running) | `npx tsx scripts/test-final-qa.ts http://localhost:3000` |
| Client-viewer ACL | `npx tsx scripts/test-client-viewer.ts http://localhost:3000` |
| Billing checks | `npm run test:billing` |
| Offline unit | `npm run test:offline` |
| Offline Playwright E2E | `npm run test:offline:e2e` |
| Sync test catalog for all companies | `npm run sync:test-catalog` |

## Feature map

| Area | Notes |
| --- | --- |
| Auth / RBAC | Admin, Project Manager, Site Engineer, Lab Technician, Client Viewer |
| Projects & tests | Chainage-aware; calculation engine + approval workflow |
| Reports | Approved/locked PDF (single + full project), branded on Enterprise |
| Dashboard / analytics | Pass/fail, trends, chainage markers |
| Attachments | Photos / lab PDFs on unlocked results |
| Offline PWA | Queue submissions + sync when online |
| Billing | Stripe mock/live + plan limits |
| Branding | `/settings/branding` (Enterprise Admin) |
| Client portal | `/client` — read-only approved QC for one project |

**Hard rule:** every database query in API routes is scoped by the session `companyId` (`lib/tenant.ts`).

## Deploy to Vercel + managed Postgres

### 1. Managed Postgres

Create a database on [Neon](https://neon.tech), [Supabase](https://supabase.com), or [Vercel Postgres](https://vercel.com/docs/storage/vercel-postgres). Copy the connection string (prefer a pooled URL for serverless if the provider offers one).

Run migrations against production once:

```bash
DATABASE_URL="postgresql://..." npx prisma migrate deploy
```

Optional demo seed (usually skip in production):

```bash
DATABASE_URL="postgresql://..." npm run prisma:seed
```

### 2. Object storage

For production attachments, configure Cloudflare R2 (or S3) and set the `S3_*` variables above. Do **not** rely on local `/uploads` on Vercel (ephemeral filesystem).

### 3. Vercel project

1. Push this repo to GitHub and import it in [Vercel](https://vercel.com).
2. Framework preset: **Next.js**.
3. Set Environment Variables (Production / Preview) to match `.env.example`, including:
   - `DATABASE_URL`
   - `JWT_SECRET` (long random string)
   - `NEXT_PUBLIC_APP_URL` = `https://your-deployment.vercel.app`
   - Storage + Stripe (+ Sentry if used)
4. Deploy. Build command is `next build` (default).
5. Stripe (when leaving mock mode): point the webhook endpoint to  
   `https://your-deployment.vercel.app/api/billing/webhook`  
   and set `STRIPE_WEBHOOK_SECRET` / live price IDs.

### 4. Post-deploy checks

- `GET /api/health` → `ok`
- Register a company → confirm test library is seeded
- Admin → Billing → confirm plan usage
- Create project → enter test → approve → download PDF
- Optional: `npx tsx scripts/test-final-qa.ts https://your-deployment.vercel.app` against a staging DB

### Notes for serverless

- Prisma works on Vercel with a pooled Postgres URL; keep connection limits modest.
- File uploads use the storage driver (R2/S3), not the Vercel disk.
- Cron/background jobs are not required for the pilot; offline sync is client-driven.

## Project structure

```
/pages          # Next.js pages (Pages Router)
/pages/api      # API routes
/components     # UI (layout, auth, projects, …)
/lib            # Auth, tenant, calc engine, PDF, billing, storage
/prisma         # Schema & migrations
/scripts        # QA / seed / verification helpers
/styles         # Global CSS / Tailwind
```

## Security notes (pilot)

- Never trust client-supplied `companyId` for authorization — always use the session.
- Client viewers are scoped to one project and only see approved/locked reports.
- Staff APIs reject `CLIENT_VIEWER` (`requireStaff`); client APIs use `requireClientViewer`.
- Keep `JWT_SECRET` and Stripe/storage secrets out of git (`.env` is ignored).
