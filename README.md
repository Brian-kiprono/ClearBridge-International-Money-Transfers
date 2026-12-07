# ClearBridge — International Money Transfer Platform

## 1. Project Overview
ClearBridge is a full-stack international money transfer web platform engineered with transparent fee disclosure, decimal-safe monetary arithmetic, an immutable double-entry ledger, country-specific recipient validation, idempotent transfer creation, and interchangeable provider adapters.

> **Important Regulatory & Demonstration Disclosure:**  
> Out of the box, ClearBridge runs in **Demonstration Mode** (`APP_MODE=demo`). Simulated balances, exchange rates, funding confirmations, and payouts operate strictly inside a local double-entry ledger. No real customer funds are accepted or transmitted, and no banking or money-transmitter licenses are claimed. Live money movement requires contracting with appropriately licensed payment, payout, banking, and KYC/AML providers.

---

## 2. Product Objectives
- Give users complete visibility into sending amount, exchange rate, separated transfer and funding fees, total payable cost, and recipient payout.
- Enforce server-authoritative financial calculations and prevent floating-point drift using `decimal.js` and integer minor-unit arithmetic.
- Maintain a balanced double-entry accounting ledger (`SUM(debits) === SUM(credits)`) inside atomic database transactions.
- Keep external exchange-rate, payment-collection, payout, KYC, and notification providers cleanly isolated behind TypeScript adapter interfaces.

---

## 3. Main Features
- **Public Website:** Landing page with live conversion calculator, How It Works, Pricing & Fees, Supported Currencies, Security, About, Help Center, Contact inquiry form, and draft legal templates.
- **Authentication & Accounts:** Registration (personal & business), scrypt-hashed password sign-in, one-click Demo Customer sign-in, email verification flow, forgot/reset password flow, MFA flag, and first-run Administrator claim.
- **User Dashboard:** Simulated multi-currency ledger balances (`USD`, `EUR`, `GBP`), monthly volume analytics, corridor distribution, quick actions, and recent activity.
- **Currency Conversion Engine:** Centralized 14-currency registry (`src/config/platform.ts`), bidirectional send/receive quote calculations, 15-minute server-locked quotes, rate caching, and funding-method fee comparisons.
- **Guided Transfer Workflow:** 5-step transfer wizard (Corridor -> Amount -> Country-Specific Recipient -> Tokenized Funding -> Review & Idempotent Submission).
- **Transaction Tracking & Statements:** Lifecycle event timeline, double-entry journal audit table, simulated settlement/reversal triggers, search & multi-filter history, server-generated CSV export, and client-generated PDF statements.
- **Administrative Console:** Role-gated governance console with global double-entry reconciliation verification, provider adapter health, user status controls, transfer compliance review, and server-side pricing/corridor configuration.

---

## 4. Screenshots & Visual Surfaces
Once running locally at `http://localhost:3000`, key routes to inspect include:
- `/` — Public landing page & live transfer calculator
- `/app` — User workspace dashboard & ledger balances
- `/app/send` — 5-step guided transfer workflow
- `/app/transfers/:id` — Transaction timeline & double-entry ledger audit
- `/admin` — Role-gated administration & reconciliation console

---

## 5. Technology Stack
- **Frontend:** React 19, TypeScript (strict mode), Tailwind CSS v4, Lucide Icons, `jspdf`
- **Backend:** Express (`server.ts`), Zod schema validation, `decimal.js`
- **Database:** Local SQLite (`node:sqlite` WAL mode with ACID transactions) + production PostgreSQL/Supabase migration schema (`database/migrations/001_supabase_postgres_schema.sql` with Row Level Security)
- **Testing:** Vitest (`tests/financial-engine.test.ts`, `tests/api-ledger.test.ts`)

---

## 6. Architecture Overview
```
Browser SPA (React + Vite)
   │  Authorization: Bearer <token> (in-memory)
   ▼
Express API Server (server.ts)
   ├── Validation (Zod) & RBAC Middleware
   ├── Financial Engine (decimal.js + integer minor units)
   ├── Double-Entry Ledger Service (atomic BEGIN IMMEDIATE transactions)
   ├── Provider Adapters (ExchangeRate, PaymentCollection, Payout, KYC, Email)
   └── Database Layer (Local node:sqlite / PostgreSQL migration schema)
```

---

## 7. Folder Structure
```
├── database/migrations/       # Production PostgreSQL / Supabase SQL + RLS policies
├── public/                    # robots.txt, sitemap.xml
├── server/
│   ├── db/                    # SQLite client, schema migrations, demo seed script
│   ├── middleware/            # Auth, RBAC role enforcement, rate limiter
│   ├── providers/             # Provider interfaces, FX cache, Demo & Frankfurter adapters
│   ├── routes/                # auth, rates, recipients, transfers, admin & notifications
│   └── services/              # scrypt hashing, AES-256-GCM encryption, double-entry ledger
├── src/
│   ├── components/            # PublicLayout, AppShell, ConversionCalculator, StatusBadge
│   ├── config/platform.ts     # Centralized currencies, funding methods, country recipient schemas
│   ├── context/AuthContext.tsx# In-memory session state & SPA router
│   ├── lib/                   # money.ts (decimal math), api.ts (fetch + CSV/PDF export)
│   ├── pages/                 # PublicPages, AuthPages, Dashboard, Send, Tracking, Recipients, History, Admin
│   └── shared/                # Shared TypeScript types & Zod validation schemas
├── tests/                     # Vitest financial calculation & API integration tests
├── server.ts                  # Express + Vite middleware entrypoint (port 3000)
├── vercel.json                # Vercel routing & security headers
└── netlify.toml               # Netlify build & SPA redirect config
```

---

## 8. Prerequisites
- **Node.js:** `v22.14+` (tested on `v22.23.5`, required for built-in `node:sqlite`)
- **npm:** `v10+`
- **Optional:** Git, Visual Studio Code

---

## 9. Installation Instructions
Run from the project root directory:
```bash
npm install
```

---

## 10. Local Setup & Running Without External Keys
ClearBridge runs immediately without purchasing or configuring external API keys:
```bash
cp .env.example .env
npm run dev
```
Open `http://localhost:3000`. On first boot, the server automatically runs SQLite migrations (`./data/clearbridge.sqlite`) and seeds demo pricing rules, corridors, and a demo customer (`maya.lin@clearbridge.example`).

---

## 11. Environment Variables
| Variable | Category | Purpose |
| :--- | :--- | :--- |
| `PORT` | Local Demo | HTTP port (default `3000`) |
| `APP_MODE` | Local Demo | `demo` enables simulated balances/login; `production` disables demo helpers |
| `SQLITE_DB_PATH` | Local Demo | File path for local SQLite storage (`./data/clearbridge.sqlite`) |
| `SESSION_SECRET` | Local / Prod | Server-side secret for AES-256-GCM encryption & HMAC signing |
| `ADMIN_PASSCODE` | Connected Dev | Optional env passcode gating `/api/auth/claim-admin` |
| `DATABASE_URL` | Connected Dev | PostgreSQL connection string (when migrating off local SQLite) |
| `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | Connected Dev | Managed Supabase project configuration (keep service-role key server-only) |
| `FX_PROVIDER` | Connected Dev | `demo` (default) or `frankfurter` (live ECB reference rates) |
| `PAYMENT_PROVIDER_SECRET_KEY`, `PAYMENT_WEBHOOK_SECRET` | Production | Licensed payment collection & HMAC webhook verification |
| `PAYOUT_PROVIDER_API_KEY`, `PAYOUT_PROVIDER_SECRET` | Production | International payout partner credentials |
| `KYC_PROVIDER_API_KEY` | Production | Identity verification provider key (e.g. Sumsub/Onfido/Persona) |
| `EMAIL_PROVIDER_API_KEY` | Production | Transactional email API key (e.g. Resend/Postmark) |
| `SENTRY_DSN` | Optional | Error monitoring DSN |

---

## 12. Database Setup, Migrations & Seeding
- **Local SQLite:** Automatically initialized on startup, or manually via:
  ```bash
  npm run db:migrate
  npm run db:seed
  ```
- **PostgreSQL / Supabase:** Apply `database/migrations/001_supabase_postgres_schema.sql` in the Supabase SQL Editor or via `psql "$DATABASE_URL" -f database/migrations/001_supabase_postgres_schema.sql`. This creates all relational tables, constraints, indexes, and Row Level Security (`RLS`) policies.

---

## 13. Authentication & Admin Access
- Passwords are salted and hashed with Node `crypto.scryptSync` and compared with `crypto.timingSafeEqual`.
- Sessions issue 256-bit opaque Bearer tokens stored as SHA-256 hashes in `user_sessions` and held in React memory (never `localStorage`).
- **Demo Customer:** Click **"Continue as Demo Customer (Maya Lin)"** on `/login` (available only when `APP_MODE=demo`).
- **Administrator Console (`/admin`):** On first run, visit `/admin` to complete the **First-Run Administrator Setup** form (or set `ADMIN_PASSCODE` in `.env`). Once claimed, bootstrap locks automatically.

---

## 14. Storage Architecture
- In local demo mode, CSV and PDF statements are generated dynamically from authorized server transfer records without external object storage.
- For production document/avatar storage, configure private Supabase Storage buckets with strict MIME-type and file-size limits, using short-lived signed URLs rather than public URLs. Prefer storing KYC provider reference IDs instead of raw identity scans.

---

## 15. Exchange-Rate & Payment Provider Integration
- **Switching to live ECB reference rates:** Set `FX_PROVIDER=frankfurter` in `.env`. If an upstream pair is unsupported or unreachable, the service falls back to clearly labeled simulated rates.
- **Extending providers:** Implement `ExchangeRateProvider`, `PaymentCollectionProvider`, `PayoutProvider`, `IdentityVerificationProvider`, or `NotificationProvider` in `server/providers/interfaces.ts`.
- **Webhooks:** `POST /api/webhooks/provider` verifies `x-provider-signature` using HMAC-SHA256 (`PAYMENT_WEBHOOK_SECRET`) and deduplicates events via `payment_provider_events.provider_event_id`.

---

## 16. Running Tests, Type Checking & Production Build
```bash
# Run financial calculation and API/ledger integration tests
npm test

# Run strict TypeScript type checking
npm run typecheck

# Build production client bundle
npm run build

# Start production Express server serving dist/
npm start
```

---

## 17. Visual Studio Code Workflow
1. Open the cloned repository folder in VS Code (`code .`).
2. Install recommended extensions: ESLint, Tailwind CSS IntelliSense, and TypeScript.
3. Copy `.env.example` to `.env` and run `npm install`.
4. Launch the integrated terminal and run `npm run dev`.
5. Run `npm test` before committing changes.

---

## 18. GitHub Setup
```bash
git init
git add .
git commit -m "Initial ClearBridge platform implementation"
git branch -M main
git remote add origin https://github.com/<your-org>/clearbridge.git
git push -u origin main
```
Ensure `.env` and `data/*.sqlite*` remain ignored via `.gitignore`.

---

## 19. Vercel & Netlify Deployment
Note that ClearBridge includes a stateful Express backend (`server.ts`) alongside the Vite React SPA:
- **Full-Stack Deployment (Recommended for API + SQLite/Postgres):** Deploy `server.ts` on a Node.js host (Cloud Run, Railway, Render, Fly.io) running `npm run build && npm start` with `DATABASE_URL` configured for managed PostgreSQL.
- **Static Frontend Hosting (`vercel.json` / `netlify.toml`):** Both `vercel.json` and `netlify.toml` are configured for building `dist/` with SPA rewrites and security headers. When deploying the frontend separately on Vercel or Netlify, proxy `/api/*` to your hosted Express backend or migrate API routes to serverless functions connected to PostgreSQL/Supabase.

---

## 20. Security Practices & Financial Limitations
- **Verified Safeguards:** Server-side minor-unit calculations, parameterized SQL queries, scrypt password hashing, AES-256-GCM encryption for recipient identifiers, idempotency keys, webhook deduplication, role-based access control, and React-memory session tokens.
- **Production Limitations:** Simulated demo rates, demo payment tokens, and simulated payout settlements must never be represented as live financial execution. Before commercial operation, integrate licensed payment collectors, payout partners, KYC/AML screening, and jurisdiction-specific legal counsel review for all draft legal policies.

---

## 21. Troubleshooting
- **Error `SQLite is an experimental feature` warning:** Expected informational notice from Node 22 `node:sqlite`; does not affect operation.
- **Port 3000 already in use:** Set `PORT=3001` in `.env` or stop the conflicting process.
- **Admin claim says already claimed:** Sign in on `/admin` with the administrator email and password created during initial setup, or configure `ADMIN_PASSCODE` in `.env`.
