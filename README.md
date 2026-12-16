# Zentra — Installation Guide & Technical Documentation

> **Verification basis.** Every command, variable, dependency, model count, and
> path in this document is cited from the repository at the time of writing:
> `backend/package.json`, `backend/.env.example`, `backend/src/config/env.ts`,
> `backend/src/app.ts`, `backend/src/index.ts`, `backend/prisma/schema.prisma`,
> `backend/prisma/migrations/`, `backend/Dockerfile`, `render.yaml`,
> `frontend/package.json`, `frontend/.env.example`, `.github/workflows/ci.yml`,
> `mobileapp/pubspec.yaml`, `mobileapp/.env.example`, `mobileapp/README.md`,
> `SEEDED_ACCOUNTS.md`. Anything not verifiable from those files is not claimed
> here.

---

## Table of contents

1. [System overview](#1-system-overview)
2. [Repository layout](#2-repository-layout)
3. [Verified requirements & versions](#3-verified-requirements--versions)
4. [Installation — Backend](#4-installation--backend)
5. [Installation — Frontend](#5-installation--frontend)
6. [Installation — Mobile (Flutter)](#6-installation--mobile-flutter)
7. [Database setup & seeding](#7-database-setup--seeding)
8. [Running the system (dev & production)](#8-running-the-system-dev--production)
9. [Environment variable reference](#9-environment-variable-reference)
10. [Technical architecture](#10-technical-architecture)
11. [API surface](#11-api-surface)
12. [Data model](#12-data-model)
13. [Authentication & security](#13-authentication--security)
14. [Realtime & background jobs](#14-realtime--background-jobs)
15. [Quality checks & CI](#15-quality-checks--ci)
16. [Deployment (repo-provided configuration)](#16-deployment-repo-provided-configuration)
17. [Known constraints & gotchas](#17-known-constraints--gotchas)

---

## 1. System overview

Zentra (E-zentra) is the Student Information & Management System for **Mati
School of Arts and Trades**, Grades 7–12, on a **trimester calendar** (3 terms
per school year).

Three applications share one REST API and database:

| Component | Location | Runtime | Evidence |
|---|---|---|---|
| Web frontend | `frontend/` | Next.js `16.4.6`, React `19.2.8`, TypeScript | `frontend/package.json` |
| REST API | `backend/` | Node.js, Express `4.21.2`, TypeScript ESM, Prisma `7.10.0` | `backend/package.json` |
| Mobile app | `mobileapp/` | Flutter, Dart SDK `^3.13.2`, Dio + Riverpod | `mobileapp/pubspec.yaml` |
| Database | external | PostgreSQL (Supabase pooler) | `backend/.env.example`, `backend/src/lib/prisma.ts` |

**Roles defined in the schema (11 values in `Role` enum, `schema.prisma`):**
`student`, `parent`, `subject_teacher`, `adviser`, `nurse`, `adm_coordinator`,
`guidance_counselor`, `record_keeper`, `registrar`, `principal`, `admin`.

---

## 2. Repository layout

```text
msat-zentra/
├── backend/                     # Express + Prisma API
│   ├── src/
│   │   ├── app.ts               # Express app factory, middleware + all /api mounts
│   │   ├── index.ts             # server entry (.listen, timeouts, 3 hourly timers)
│   │   ├── config/env.ts        # Zod-validated environment schema
│   │   ├── modules/<domain>/    # routes, schemas, repositories per domain
│   │   ├── services/            # cross-module domain logic
│   │   ├── lib/                 # prisma, cache, audit, notify, storage, jwt…
│   │   ├── middleware/          # auth, gradeBand, termScope, validate, rateLimit
│   │   └── generated/prisma/    # committed generated Prisma client
│   ├── prisma/
│   │   ├── schema.prisma        # 56 models
│   │   ├── migrations/          # 104 directories + 0001_rls.sql
│   │   ├── prisma.config.ts     # Prisma 7 config (schema, migrations, seed, url)
│   │   └── seed*.ts             # numbered demo/seed scripts
│   ├── tests/                   # 53 Vitest + Supertest suites
│   ├── Dockerfile               # 3-stage Node 22 image with LibreOffice Calc
│   └── package.json
├── frontend/                    # Next.js App Router app
│   ├── src/app/                 # login, register, role route trees (/admin, /teacher, …)
│   ├── src/components/          # UI kits, dock, shared components
│   ├── src/services/            # TanStack Query hooks per role
│   ├── src/lib/                 # api client, auth, term scope, realtime channels
│   ├── next.config.ts
│   └── package.json
├── mobileapp/                   # Flutter app (adviser + subject teacher)
│   ├── lib/features/            # auth, adviser, teacher, bama, referral
│   ├── .env.example
│   └── pubspec.yaml
├── supabase/config.toml         # local Supabase CLI config (API :54321, DB :54322)
├── render.yaml                  # Render Blueprint for backend Docker service
├── .github/workflows/ci.yml     # CI: backend + frontend jobs
├── docs/                        # architecture, guides, reports, ERD
├── SEEDED_ACCOUNTS.md           # default logins after prisma:seed:roles
└── AGENTS.md                    # working memory / conventions
```

---

## 3. Verified requirements & versions

| Requirement | Version / value | Evidence |
|---|---|---|
| Node.js for CI | **20** | `.github/workflows/ci.yml` (`node-version: 20`) |
| Node.js in backend Docker image | **22** (`node:22-bookworm-slim`) | `backend/Dockerfile` |
| Flutter Dart SDK | `^3.13.2` | `mobileapp/pubspec.yaml` |
| PostgreSQL database | Required (`DATABASE_URL` min length 1) | `backend/src/config/env.ts` |
| Supabase project | Required (`SUPABASE_URL` URL, `SUPABASE_ANON_KEY` non-empty) | `backend/src/config/env.ts` |
| Supabase service role key | Optional in schema; needed for server-side Storage writes | `backend/.env.example` |
| LibreOffice (`soffice`) | Optional; only used for SF10 XLSX→PDF conversion. Installed in backend Docker image | `backend/.env.example`, `backend/Dockerfile` |
| Upstash Redis | Optional; caching fails open | `backend/.env.example`, `backend/src/config/env.ts` |
| Gmail SMTP | Optional; only with `AUTH_EMAIL_PROVIDER=smtp` | `backend/.env.example`, `backend/src/config/env.ts` |
| Firebase service account | Optional; push disabled when unset | `backend/src/config/env.ts`, `backend/src/index.ts` |

> Ports are **not** configured as frontend/backend constants in env; defaults
> come from the tools and `PORT`: backend `PORT` defaults to **4000**
> (`env.ts`), frontend Next.js defaults to **3000** and `.env.example` examples
> use `http://localhost:3000` / `http://localhost:4000`.

---

## 4. Installation — Backend

All commands run from `backend/`.

### 4.1 Install dependencies

```bash
cd backend
npm ci
```

(`package-lock.json` is committed; the Dockerfile uses `npm ci`
as well.)

### 4.2 Create the environment file

```bash
cp .env.example .env
```

The backend validates `process.env` with Zod (`backend/src/config/env.ts`,
`getEnv()`); the process throws `"Environment validation failed"` on invalid
config.

**Minimum required values** (schema `z.string()` / `z.string().url()` /
`z.string().min(1)` without `.optional()`):

| Variable | Rule in `env.ts` |
|---|---|
| `SUPABASE_URL` | valid URL |
| `SUPABASE_ANON_KEY` | non-empty string |
| `DATABASE_URL` | non-empty string |
| `JWT_ACCESS_SECRET` | non-empty string |
| `JWT_REFRESH_SECRET` | non-empty string |
| `CONTACT_ENCRYPTION_KEY` | **required when `NODE_ENV=production`** (`superRefine`) |

Everything else in `.env.example` is optional or defaulted. Full list in
[§9](#9-environment-variable-reference).

Generate a contact-encryption key (documented command in `.env.example`):

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

### 4.3 Prisma client

```bash
npm run prisma:generate
```

Maps to `prisma generate` (`backend/package.json`). The generated client is
also committed under `backend/src/generated/prisma/`; regenerate after schema
edits.

### 4.4 Database schema — read this before running migrations

`backend/prisma.config.ts` points Prisma at `prisma/schema.prisma`,
`prisma/migrations`, seed `tsx prisma/seed.ts`, and datasource URL
`env("DATABASE_URL")`.

`package.json` defines `prisma:migrate` (`prisma migrate dev`) and
`prisma:deploy` (`prisma migrate deploy`), **however** the repository's CI
explicitly documents that `prisma migrate deploy` cannot bootstrap the database
because no migration creates `StudentRoster` — a fresh DB fails at
`20260911100000_attendance_roster_support` with `42P01`
(`.github/workflows/ci.yml` lines 29–41). Therefore:

- If your database already has the schema, use the workflow that matches your
  environment and review migration state first.
- For a **fresh** database, the repo-documented bootstrap is to generate a SQL
  script from the schema and apply it, then apply RLS. The command pattern is
  recorded in `ci.yml`:

```bash
npx prisma migrate diff --from-empty --to-schema prisma/schema.prisma --script -o tmp.sql
```

Apply the produced SQL with `psql`/your Postgres client, then run RLS (see
§7.1). The exact bootstrap sequence is also recorded in `AGENTS.md` §9
(Gotchas) and `PLANS/supabase-egress-recovery.md` §4.2b.

### 4.5 Database policies (RLS)

```bash
cd backend
npx tsx prisma/apply-rls.ts
```

There is no npm script for this; the command is documented in the README and
`AGENTS.md`. `0001_rls.sql` lives in `backend/prisma/migrations/`.

---

## 5. Installation — Frontend

All commands run from `frontend/`.

### 5.1 Install dependencies

```bash
cd frontend
npm ci
```

### 5.2 Create `.env.local`

```bash
cp .env.example .env.local
```

Required values (all `NEXT_PUBLIC_*` are inlined into the client bundle at
build time, per `.env.example` comments):

| Variable | Purpose |
|---|---|
| `NEXT_PUBLIC_API_BASE_URL` | Backend base URL, no trailing slash (e.g. `http://localhost:4000`) |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase anon key (never service-role) |
| `NEXT_PUBLIC_SUPABASE_REALTIME_AUTH` | Optional; `.env.example` says leave unset in normal operation |

### 5.3 Run

```bash
npm run dev     # next dev
```

Other scripts in `frontend/package.json`:

| Script | Command |
|---|---|
| `dev` | `next dev` |
| `build` | `next build` |
| `start` | `next start` |
| `lint` | `eslint` |
| `autoplay` | `node scripts/open-with-autoplay.mjs` |

---

## 6. Installation — Mobile (Flutter)

Evidence: `mobileapp/pubspec.yaml`, `mobileapp/README.md`,
`mobileapp/.env.example`.

### 6.1 Prerequisites

- Flutter with Dart SDK `^3.13.2` (`pubspec.yaml`).
- The same backend API (mobile never talks to Postgres directly).

### 6.2 Configure

```bash
cd mobileapp
cp .env.example .env
```

`.env.example` variables:

| Variable | Notes |
|---|---|
| `API_BASE_URL` | Defaults in the example to `https://zentra-api-g286.onrender.com`. Local backend: Android emulator `http://10.0.2.2:4000`, physical device `http://<lan-ip>:4000` or `http://127.0.0.1:4000` with `adb reverse tcp:4000 tcp:4000` |
| `SUPABASE_URL`, `SUPABASE_ANON_KEY` | Same project as the web app; Google button disabled if empty |
| `FIREBASE_API_KEY`, `FIREBASE_APP_ID`, `FIREBASE_MESSAGING_SENDER_ID`, `FIREBASE_PROJECT_ID` | Optional; push inert when empty |
| `FIREBASE_STORAGE_BUCKET`, `FIREBASE_IOS_BUNDLE_ID` | Optional |

Google sign-in redirect URL to add in Supabase Auth → URL Configuration →
Additional Redirect URLs: `msat-zentra://login-callback` (`.env.example`,
`mobileapp/README.md`).

### 6.3 Run

```bash
flutter pub get
flutter run --dart-define-from-file=.env
# or, against local backend on emulator:
flutter run --dart-define=API_BASE_URL=http://10.0.2.2:4000
```

A `--dart-define` flag overrides the file value.

---

## 7. Database setup & seeding

### 7.1 RLS helper

```bash
cd backend
npx tsx prisma/apply-rls.ts
```

### 7.2 Seed accounts

`SEEDED_ACCOUNTS.md` documents the result of
`npm run prisma:seed:roles` (`backend/prisma/seed-roles-only.ts`): one active
account per role; all other desks start empty; seeded base data is active school
year `SY 2026-2027` with 3 terms.

| Role | Email | Password | Portal |
|---|---|---|---|
| admin | `admin@zentra.test` | `Admin2025!` | `/login/admin` |
| principal | `principal@zentra.test` | `Zentra2025!` | `/login` |
| registrar | `registrar@zentra.test` | `Zentra2025!` | `/login` |
| record_keeper | `record_keeper@zentra.test` | `Zentra2025!` | `/login` |
| nurse | `nurse@zentra.test` | `Zentra2025!` | `/login` |
| guidance_counselor | `guidance_counselor@zentra.test` | `Zentra2025!` | `/login` |
| adm_coordinator | `adm_coordinator@zentra.test` | `Zentra2025!` | `/login` |
| subject_teacher | `subject_teacher@zentra.test` | `Zentra2025!` | `/login` |
| adviser | `adviser@zentra.test` | `Zentra2025!` | `/login` |
| student | `student@zentra.test` | `Student2025!` | `/login` |
| parent | `parent@zentra.test` | `Parent2025!` | `/login` |

Admin seed (`npm run prisma:seed:admin`) uses `ADMIN_EMAIL` /
`ADMIN_PASSWORD` if set, otherwise `admin@zentra.test` / `Admin2025!`
(`backend/prisma/seed-admin.ts`).

### 7.3 Other seed / maintenance scripts

Listed in `backend/package.json` (existence verified there), including:

- `prisma:seed`, `prisma:seed:school` (`:small`, `:dry`), `prisma:gradebook`
- `prisma:seed:roles`, `prisma:seed:sample5`, `prisma:seed:pilot20`
- `prisma:wipe:keep-accounts`, `prisma:wipe:keep-one-per-role`
- `prisma:seed:principal-10`, `prisma:seed:adm-two`, …

See `backend/package.json` `scripts` for the complete 60+ script list; each maps
to a file under `backend/prisma/` or `backend/scripts/`.

> Re-running `prisma:seed:roles` wipes data and resets the passwords above
> (`SEEDED_ACCOUNTS.md`).

---

## 8. Running the system (dev & production)

### Backend (`backend/package.json`)

| Purpose | Command |
|---|---|
| Dev (watch) | `npm run dev` → `tsx watch src/index.ts` |
| Typecheck | `npm run typecheck` → `tsc -p tsconfig.json --noEmit` |
| Tests | `npm test` → `vitest run --testTimeout=15000` |
| Build | `npm run build` → `tsc` + copy anecdotal/sf10/referral assets |
| Start | `npm start` → `node dist/index.js` |

Health endpoint: `GET /health` runs `SELECT 1` against Prisma and responds
`{ "status": "ok", "push": <boolean> }`, or `503 { "status": "degraded" }`
(`backend/src/app.ts` lines 96–103).

### Frontend

| Purpose | Command |
|---|---|
| Dev | `npm run dev` |
| Typecheck | `npx tsc --noEmit -p tsconfig.json` |
| Lint | `npm run lint` |
| Build + start | `npm run build` then `npm start` |

---

## 9. Environment variable reference

Source: `backend/src/config/env.ts` (authoritative Zod schema). "Required"
means no default and not `.optional()`.

| Variable | Required | Default / rule | Purpose |
|---|---|---|---|
| `PORT` | no | `4000` | API listen port |
| `NODE_ENV` | no | `development` (`development`\|`test`\|`production`) | Runtime mode |
| `SUPABASE_URL` | **yes** | valid URL | Supabase project URL |
| `SUPABASE_ANON_KEY` | **yes** | non-empty | Supabase anon key |
| `SUPABASE_SERVICE_ROLE_KEY` | no | — | Server-side Storage writes |
| `DATABASE_URL` | **yes** | non-empty | Postgres connection string |
| `JWT_ACCESS_SECRET` | **yes** | non-empty | Access-token secret |
| `JWT_REFRESH_SECRET` | **yes** | non-empty | Refresh-token secret |
| `JWT_ACCESS_TTL` | no | `60m` | Access token lifetime |
| `JWT_REFRESH_TTL` | no | `7d` | Refresh token lifetime |
| `WEB_ORIGIN` | no | `http://localhost:3000` | CORS origin(s), comma-separated |
| `MOBILE_ORIGIN` | no | `msat-zentra://app` | CORS origin for mobile |
| `STORAGE_BUCKET` | no | `zentra-docs` | Default Storage bucket |
| `SF10_STORAGE_BUCKET` | no | falls back | SF10 bucket |
| `REFERRAL_STORAGE_BUCKET` | no | falls back | Referral/clinic attachments |
| `CLINIC_STORAGE_BUCKET` | no | falls back | Legacy clinic fallback |
| `OCR_WORKER_URL` | no | — | OCR worker endpoint |
| `SF10_SOFFICE_PATH` | no | probed | LibreOffice binary path |
| `UPSTASH_REDIS_REST_URL` | no | valid URL | Redis cache |
| `UPSTASH_REDIS_REST_TOKEN` | no | — | Redis cache token |
| `CACHE_TTL_SECONDS` | no | `60` | Cache TTL |
| `CACHE_ENABLED` | no | `true` (`"true"`/`"false"`) | Toggle caching |
| `GRADE_FLAG_ESCALATION_DAYS` | no | `7` | Escalation window |
| `TRUST_PROXY` | no | unset; prod defaults to 1 | Express `trust proxy` |
| `CONTACT_ENCRYPTION_KEY` | prod | base64 32-byte key | AES-256-GCM contact encryption |
| `GMAIL_USER` | no | valid email | SMTP sender (when `AUTH_EMAIL_PROVIDER=smtp`) |
| `APP_PASSWORD` | no | — | Gmail app password |
| `AUTH_EMAIL_PROVIDER` | no | `supabase` (`supabase`\|`smtp`) | Verification-code transport |
| `FIREBASE_SERVICE_ACCOUNT_JSON` | no | — | FCM push (raw or base64 JSON) |
| `COOKIE_SAMESITE` | no | unset (Lax) / `none` | Refresh cookie policy; `none` forces Secure |

Frontend env (`.env.example`): `NEXT_PUBLIC_API_BASE_URL`,
`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`,
`NEXT_PUBLIC_SUPABASE_REALTIME_AUTH`.

---

## 10. Technical architecture

### 10.1 Backend request pipeline

Per `backend/src/app.ts` (`createApp()`), in order:

1. `trust proxy` from `TRUST_PROXY` (or `1` in production).
2. `helmet()`.
3. `cors({ origin: allowedOrigins, credentials: true })` — origins are
   `WEB_ORIGIN` + `MOBILE_ORIGIN`, each split on commas.
4. `pino-http` logging (skipped when `NODE_ENV=test`; `/health` ignored).
5. `Cache-Control: private, no-store` on all `/api` responses.
6. `express.json({ limit: "1mb" })`.
7. `perfLog` on `/api`.
8. `GET /health`.
9. `/api/auth` and `/api/mobile/auth` behind `authLimiter` (rate limit).
10. `attachTermScope` on `/api`.
11. Domain routers mounted (see §11).
12. `notFound` and `errorHandler` from `lib/errors.ts`.

Server timeouts in `backend/src/index.ts`: `server.timeout = 25000`,
`headersTimeout = 26000`, `requestTimeout = 25000`. Graceful `SIGINT`/`SIGTERM`
shutdown closes the HTTP server and disconnects Prisma, with a 10s forced exit.

### 10.2 Backend layering

`modules/<domain>/*.routes.ts` (thin handlers, Zod schemas in `*.schemas.ts`
applied via `validate` middleware) → repositories / `services/` → Prisma
(`lib/prisma.ts`). Shared kernel in `backend/src/lib/` (cache, audit, notify,
storage, jwt, roles, termScope, pagination). The Prisma client is generated
into `backend/src/generated/prisma/` and imported via relative path.

### 10.3 Frontend architecture

- Next.js App Router under `frontend/src/app/`, one route tree (and `layout.tsx`)
  per role shell: `admin/`, `teacher/`, `guidance/`, `nurse/`, `coordinator/`,
  `principal/`, `record-keeper/`, `registrar/`; plus `login/`, `register/`,
  `errors/[code]/`.
- `next.config.ts` only configures `images.remotePatterns` (`picsum.photos`).
- Data fetching: `src/services/<role>/*.service.ts` hooks built on TanStack
  Query (`@tanstack/react-query` 5) over an Axios client
  (`src/lib/api/client.ts`).
- State/UX libraries verified in `package.json`: Tailwind CSS 4, radix-ui,
  base-ui, dnd-kit, recharts, three, gsap, cmdk, sileo, exceljs, jspdf,
  html-to-image, zod, date-fns.
- Realtime channel modules in `src/lib/realtime/*Channel.ts` use
  `@supabase/supabase-js` `postgres_changes` against published tables.

### 10.4 Mobile architecture

`mobileapp/README.md` documents: Dio client (`lib/core/api_client.dart`), Hive
local storage/outbox, Riverpod state, GoRouter routing; features under
`lib/features/{auth,adviser,teacher,bama,referral}`; talks only to the REST API
(`/api/auth/login`, `/api/mobile/auth/*`, `/api/teacher/*`, `/api/attendance/*`,
`/api/anecdotal/*`).

---

## 11. API surface

Mounted in `backend/src/app.ts` (verify against that file if routes change):

| Mount | Router module |
|---|---|
| `GET /health` | inline |
| `/api/auth` | `modules/auth/auth.routes.ts` |
| `/api/mobile/auth` | `modules/auth/mobile.routes.ts` |
| `/api/grades` | `modules/grades/grades.routes.ts` |
| `/api/attendance` | `modules/attendance/attendance.routes.ts` |
| `/api/anecdotal` | `modules/anecdotal/anecdotal.routes.ts` |
| `/api/referrals` | `modules/referrals/referrals.routes.ts` |
| `/api/interventions` | `modules/interventions/interventions.routes.ts` |
| `/api/adm` | `modules/adm/adm.routes.ts` |
| `/api/sf10` | `modules/sf10/sf10.routes.ts` |
| `/api/risk` | `modules/risk/risk.routes.ts` |
| `/api/notifications` | `modules/notifications/notifications.routes.ts` |
| `/api/audit` | `modules/audit/audit.routes.ts` |
| `/api/overview` | `modules/overview/overview.routes.ts` |
| `/api/academics` | `modules/academics/academics.routes.ts` |
| `/api/reports` | `modules/reports/reports.routes.ts` |
| `/api/registrar` (+ `/academics`) | `modules/registrar/*` |
| `/api/record-keeper` (+ `/academics`) | `modules/record-keeper/*` |
| `/api/teacher` | `teacher`, `grade-flags`, `advisory`, `grading`, `term-context` routers |
| `/api/guidance` | `modules/guidance/guidance.routes.ts` |
| `/api/nurse` | `modules/nurse/nurse.routes.ts` |
| `/api/principal` | `navCounts.routes.ts` + `principal.routes.ts` |
| `/api/admin` (+ `/accounts`, `/schedule`) | `modules/admin/*` |
| `/api/my-sessions` | `modules/sessions/sessions.routes.ts` |
| `/api/student` | `modules/student/{modules,self-reflections,portal}.routes.ts` |
| `/api/parent` | `modules/parent/{link,portal}.routes.ts` |

---

## 12. Data model

- **Schema file:** `backend/prisma/schema.prisma`
- **Model count (verified by `^model ` count):** **56 models**
- **Enum count (verified by `^enum ` count):** **36 enums**
- **Migrations:** 104 timestamped directories under
  `backend/prisma/migrations/` (newest verified: `20261207090000_email_verification`)
  plus `0001_rls.sql`.
- **Prisma config:** `backend/prisma.config.ts` (`schema`, `migrations.path`,
  `migrations.seed: "tsx prisma/seed.ts"`, datasource from `DATABASE_URL`).

Models (alphabetical/declaration order as in schema):

`User`, `LoginEvent`, `EmailVerification`, `StudentProfile`, `ParentProfile`,
`ParentStudentLink`, `StaffProfile`, `SchoolYear`, `Term`, `Section`,
`StudentRoster`, `TermRosterConfirmation`, `Subject`,
`TeacherSubjectAssignment`, `ScheduleConfig`, `SectionTimetableEntry`,
`TeacherName`, `TeacherTermGrant`, `AdviserArchivedStudent`, `GradeComponent`,
`Assessment`, `StudentGrade`, `FinalGrade`, `GradeFlag`, `AttendanceRecord`,
`NoClassDay`, `AttendanceRecordLegacy`, `AnecdotalRecord`, `AnecdotalFolder`,
`AnecdotalRecordFollowup`, `Referral`, `CounselingSession`,
`ClinicSessionAttachment`, `Intervention`, `HealthRecord`,
`HomeVisitationRecord`, `AdmLearnerProfile`, `AdmParentMeeting`,
`AdmMeetingInvitee`, `AdmMeetingAttachment`, `AdmModule`, `AdmDevice`,
`AdmForm`, `AdvisoryModule`, `AdvisoryModuleSubmission`, `SelfReflection`,
`Sf10Record`, `Sf10RecordVersion`, `Sf10Submission`, `AuditLog`,
`RiskSnapshot`, `ReportSnapshot`, `AdviserSf10AccessRequest`, `Notification`,
`DeviceToken`, `RefreshToken`.

Full ERD: `docs/zentra-erd-full.mmd`.

---

## 13. Authentication & security

Verified facts from repo files:

- **Password hashing:** `argon2` (`^0.45.1`) dependency; `seed-admin.ts` calls
  `argon2.hash(...)`.
- **Tokens:** `jsonwebtoken` (`^9.0.2`) with `JWT_ACCESS_SECRET`,
  `JWT_REFRESH_SECRET`, TTLs `JWT_ACCESS_TTL` (default `60m`) and
  `JWT_REFRESH_TTL` (default `7d`). Refresh tokens are persisted (`RefreshToken`
  model).
- **Native mobile auth:** `/api/mobile/auth` (`modules/auth/mobile.routes.ts`)
  issues tokens in JSON rather than an httpOnly cookie
  (`app.ts` comment; `index` of routes).
- **Google OAuth:** Supabase Auth exchange on backend
  (`modules/auth/mobile.routes.ts`, `mobileapp/README.md`:
  `/api/mobile/auth/google/exchange`, `/api/mobile/auth/google/complete`).
- **CORS:** explicit allowlist from `WEB_ORIGIN` / `MOBILE_ORIGIN`, credentials
  enabled.
- **Rate limiting:** `express-rate-limit` (`^8.7.1`) applied as `authLimiter` on
  `/api/auth` and `/api/mobile/auth`.
- **HTTP headers:** `helmet()`. Body limit `1mb`.
- **Contact encryption:** `CONTACT_ENCRYPTION_KEY` (base64 32-byte,
  AES-256-GCM per `.env.example`); enforced in production by Zod
  `superRefine`.
- **RLS:** `backend/prisma/migrations/0001_rls.sql`, applied manually via
  `npx tsx prisma/apply-rls.ts`.
- **Login portals:** `/login` is unified; admin sign-in is `/login/admin`
  (`SEEDED_ACCOUNTS.md`).
- **Verification email transport:** `AUTH_EMAIL_PROVIDER` selects `supabase`
  (default; Supabase Auth sends) or `smtp` (nodemailer + Gmail). `EmailVerification`
  model and migration `20261207090000_email_verification` exist.
- **Cookies:** `COOKIE_SAMESITE` optional (`lax`/`none`); `none` forces Secure
  (per `.env.example` comments).

---

## 14. Realtime & background jobs

### Background jobs (`backend/src/index.ts`)

Three `setInterval` timers, each **3,600,000 ms (1 hour)**, `unref()`'d, cleared
on shutdown:

| Timer | Function | Source |
|---|---|---|
| Grade flag escalation | `runEscalation()` from `services/gradeFlags.js` | `index.ts` lines 46–53 |
| Auto-absent sweep | `sweepAutoAbsent()` from `services/autoAbsent.js`; on writes invalidates cache tags `attendance`, `overview`, `principal`, `teacher`, `risk`, `reports`, `guidance` | `index.ts` lines 55–66 |
| Risk snapshot refresh | `refreshRiskSnapshots()` from `services/riskRefresh.js` | `index.ts` lines 68–76 |

### Realtime

Supabase `postgres_changes` subscriptions in `frontend/src/lib/realtime/`,
configured by `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY`.

### Caching

`@upstash/redis` (`^1.38.3`) configured by `UPSTASH_REDIS_REST_URL` /
`UPSTASH_REDIS_REST_TOKEN`, `CACHE_ENABLED`, `CACHE_TTL_SECONDS`.

---

## 15. Quality checks & CI

### Local

```bash
# Backend
cd backend
npm run typecheck
npm test
npm run build

# Frontend
cd frontend
npx tsc --noEmit -p tsconfig.json
npm run lint
npm run build
```

Test suites: **53** files in `backend/tests/*.test.ts` (Vitest 5 + Supertest 7;
`backend/package.json` `test`: `vitest run --testTimeout=15000`). CI sets
`DATABASE_URL` to a dummy local URL because no DB connection is made in CI
(`ci.yml` lines 16–19).

### CI (`.github/workflows/ci.yml`)

Triggered on push/PR to `**`. Two jobs on `ubuntu-latest`, Node 20:

| Job | Steps (in order) |
|---|---|
| `backend` | `npm ci` → `npx prisma generate` → `npm run typecheck` → `npm test --if-present` → `npm run build` |
| `frontend` | `npm ci` → `npx tsc --noEmit -p tsconfig.json` → `npm run lint` → `npm run build` |

**CI deliberately does not run `prisma migrate deploy`** (removed
2026-11-18; see comment in `ci.yml` lines 29–41).

---

## 16. Deployment (repo-provided configuration)

### Backend on Render

`render.yaml` defines a Render Blueprint service:

- `type: web`, `runtime: docker`, `plan: free`, `region: singapore`
- `rootDir: backend`, `dockerfilePath: ./Dockerfile`
- `healthCheckPath: /health`
- Fixed env values: `NODE_ENV=production`, `PORT=10000`, `TRUST_PROXY=1`,
  `CACHE_ENABLED=true`, `COOKIE_SAMESITE=none`, `AUTH_EMAIL_PROVIDER=supabase`
- Secrets (`sync: false`, prompted at deploy): `DATABASE_URL`, `SUPABASE_URL`,
  `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `JWT_ACCESS_SECRET`,
  `JWT_REFRESH_SECRET`, `CONTACT_ENCRYPTION_KEY`, `WEB_ORIGIN`,
  `MOBILE_ORIGIN`, `STORAGE_BUCKET`, `SF10_STORAGE_BUCKET`,
  `REFERRAL_STORAGE_BUCKET`, `UPSTASH_REDIS_REST_URL`,
  `UPSTASH_REDIS_REST_TOKEN`, `GMAIL_USER`, `APP_PASSWORD`,
  `FIREBASE_SERVICE_ACCOUNT_JSON`.

### Backend Docker image (`backend/Dockerfile`)

- 3 stages:
  1. `node:22-bookworm-slim` deps — installs `python3 make g++` (for native
     `argon2` build), `npm ci`.
  2. build — copies `tsconfig.json`, `src`, `scripts`; `npm run build` then
     `npm prune --omit=dev`.
  3. runtime — installs `ca-certificates`, `fontconfig`,
     `fonts-crosextra-carlito`, `fonts-liberation2`, `libreoffice-calc`;
     `ENV NODE_ENV=production`, `HOME=/tmp`, `SF10_SOFFICE_PATH=/usr/bin/soffice`;
     runs as `USER node`, exposes `4000`, `HEALTHCHECK` hits `/health`, CMD
     `node dist/index.js`.
- Build from `backend/`:

```bash
cd backend
docker build -t zentra-backend .
docker run --env-file .env -p 4000:4000 zentra-backend
```

### Frontend

No Dockerfile exists in the repository; deploy target is not configured in code.
`NEXT_PUBLIC_*` values must be present in the build environment (`.env.example`).

---

## 17. Known constraints & gotchas

All verified from `ci.yml`, `AGENTS.md`, `README.md`, `backend/.env.example`,
`backend/src/config/env.ts`:

1. **Migration history is not bootstrappable with `prisma migrate deploy`.**
   No migration creates `StudentRoster`; fresh DB fails at
   `20260911100000_attendance_roster_support` with `42P01`. Use the `migrate
   diff --from-empty` SQL bootstrap for fresh DBs (see §4.4), and apply
   migrations by hand. CI no longer auto-migrates.
2. **Committed Prisma client.** `backend/src/generated/prisma/` is checked in;
   regenerate after schema changes.
3. **Render free plan blocks outbound SMTP** (ports 25/465/587), so production
   uses `AUTH_EMAIL_PROVIDER=supabase`; Gmail SMTP (`smtp`) is for local dev.
4. **LibreOffice optional but required for accurate SF10 PDFs.** Without
   `soffice`, the backend falls back to a built-in `pdf-lib` renderer
   (approximate layout). The Docker image installs it.
5. **Upstash Redis optional / fail-open.** Missing credentials disable caching.
6. **`CONTACT_ENCRYPTION_KEY` required in production**; losing it makes existing
   encrypted contact numbers unreadable.
7. **`NEXT_PUBLIC_*` are build-time inlined** — set them in the deploy/build
   environment, not only at runtime.
8. **Student and parent logins have no web desk** (`SEEDED_ACCOUNTS.md` note:
   "Student/parent accounts have no desk yet"). Mobile sign-up offers
   Student/Guardian only (`mobileapp/README.md`).
9. **`ocform01.test.ts`** is noted in `AGENTS.md` as a flake under full-suite
   parallel load; passes in isolation.
