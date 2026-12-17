# System Architecture — Zentra Web System & Zentra Mobile System

> Scope: **Web system** = Zentra Web (Next.js 16 + Express/Prisma, this repository `main` branch).
> **Mobile system** = Zentra Mobile, Flutter app on branch `origin/mobileDevice`, which reuses the same backend.
> All diagrams below are **Mermaid** — GitHub, GitLab, VS Code (Markdown Preview Mermaid Support), Notion, Obsidian and mermaid.live render them automatically as images. To embed them in a Word/PDF paper, open the file in VS Code or paste a block into <https://mermaid.live> and use **Actions → PNG/SVG** to export the image.

---

# PART I — WEB SYSTEM (Zentra Web)

## 1.1 Introduction — Architecture Type

Zentra Web employs a **three-tier client–server architecture** deployed as a **cloud-backed web application**:

1. **Presentation tier (client)** — a Next.js 16 (App Router) + React 19 single-page-style web application running in the user's browser. It renders the role-specific desks (Admin, Principal, Registrar, Record Keeper, Guidance, Nurse, ADM Coordinator, Teacher/Adviser) and holds no business rules of its own beyond UI state and the query cache.
2. **Application tier (server)** — an Express 4 REST API (`/api/*`) written in TypeScript, layered into routes → services/repositories → Prisma ORM. All authorization, validation (Zod), grading math, risk computation, notification fan-out and audit logging happen here.
3. **Data tier** — a managed **PostgreSQL** database hosted on Supabase, accessed through Supabase's connection pooler. Supporting cloud services are **Supabase Storage** (documents/SF10/referral files), **Supabase Realtime** (row-change events for live desks), **Upstash Redis** (optional read-through GET cache) and Gmail/Supabase Auth SMTP (email verification and password-reset codes).

The client communicates with the server **only through HTTPS REST/JSON APIs** (`fetch`/Axios to `/api/...`). The browser never talks to PostgreSQL directly. Authentication uses a short-lived JWT access token (kept in `localStorage` / `zentra.access`) plus an httpOnly refresh cookie (`zentra.refresh`, path `/api/auth`); a 401 triggers a single-flight refresh and retry. Every request carries the user's role inside the JWT, and staff desks additionally send the selected school year / term via `x-school-year-id` and `x-term-id` headers, which the backend resolves and validates against the requester's role.

A second, push-style channel complements the request/response API: **Supabase Realtime** streams `postgres_changes` on published tables (`Notification`, `Referral`, the `Adm*` set, `Section`, `Intervention`, `CounselingSession`, `RiskSnapshot`) to per-role channels, and the frontend invalidates its TanStack Query caches so desks refresh instantly without polling. Row-Level Security (RLS) policies in PostgreSQL decide which of those rows each role may receive.

## 1.2 System Architecture Diagram — High-Level (sample-style)

```mermaid
flowchart LR
    subgraph USERS["USERS (staff roles)"]
        direction TB
        ADMIN["ADMIN<br/>System Administrator"]
        PRIN["PRINCIPAL"]
        REG["REGISTRAR /<br/>RECORD KEEPER"]
        GUID["GUIDANCE / NURSE /<br/>ADM COORDINATOR"]
        TEACH["TEACHER / ADVISER"]
    end

    subgraph CLIENT["CLIENT — Web Browser"]
        BROWSER["Next.js 16 Web App<br/>(React 19 · TypeScript · Tailwind)"]
    end

    NET(("Internet<br/>HTTPS / TLS"))

    subgraph SERVER["WEB SERVER — Cloud / Node.js Host"]
        API["Express 4 REST API<br/>/api/* · JWT auth · Zod validation"]
        JOBS["Background Sweeps<br/>(hourly: auto-absent, risk snapshot,<br/>grade-flag escalation)"]
    end

    subgraph DATA["DATA LAYER"]
        PG[("PostgreSQL (Supabase)<br/>Prisma ORM · 56 models · RLS")]
        STOR[("Supabase Storage<br/>PDFs · images · SF10 files")]
        REDIS[("Upstash Redis<br/>optional response cache")]
    end

    subgraph THIRD["THIRD-PARTY / CLOUD SERVICES"]
        RTC["Supabase Realtime<br/>(postgres_changes)"]
        SUP["Supabase Auth + Email<br/>(OTP / reset codes)"]
        LO["LibreOffice<br/>(SF10 XLSX → PDF)"]
    end

    ADMIN & PRIN & REG & GUID & TEACH -->|"use the desk in browser"| BROWSER
    BROWSER -->|"HTTPS request<br/>REST / JSON + JWT"| NET
    NET -->|"Add Test Schedule equivalent:<br/>API calls (login, fetch, submit)"| API
    API -->|"JSON response<br/>(data / status / errors)"| NET
    NET -->|"renders UI / updates desks"| BROWSER
    API <-->|"Prisma queries<br/>read / write"| PG
    API -->|"upload / download files"| STOR
    API <-->|"GET cache + tag invalidation"| REDIS
    API -->|"notification rows + writes"| RTC
    RTC -->|"live row events (RLS-scoped)"| BROWSER
    API -->|"verification / reset codes"| SUP
    SUP -->|"code email"| BROWSER
    JOBS -->|"scheduled writes"| PG
    API -->|"generate SF10 PDF"| LO
```

## 1.3 System Architecture Diagram — Layered Component View

```mermaid
flowchart TB
    subgraph L1["① PRESENTATION LAYER — Client (browser)"]
        direction LR
        UI["Next.js App Router pages<br/>role shells: /admin /principal /registrar<br/>/record-keeper /guidance /nurse<br/>/coordinator /teacher"]
        STATE["TanStack Query cache<br/>useLiveQuery (20 s poll) · optimistic mutations"]
        RTCLIENT["Supabase Realtime client<br/>per-role channels"]
        UI --> STATE
        UI --> RTCLIENT
    end

    subgraph L2["② API / EDGE LAYER — HTTPS REST (Internet)"]
        direction LR
        GW["Express /api router<br/>helmet · CORS · rate-limit · ETag"]
        MW["Middleware chain<br/>requireAuth → requireRole → gradeBandGuard → termScope"]
        GW --> MW
    end

    subgraph L3["③ APPLICATION LOGIC LAYER — backend/src"]
        direction LR
        AUTH["Auth Service<br/>argon2id · JWT · refresh tokens<br/>approval queue"]
        DOM1["Academic domain<br/>grading / DepEd transmutation ·<br/>attendance · timetable · honor roll"]
        DOM2["Welfare domain<br/>anecdotal · referrals · sessions ·<br/>interventions · ADM case flow · risk engine"]
        DOM3["Records domain<br/>SF10 lifecycle · registry desks ·<br/>reports · audit"]
        KERN["Shared kernel<br/>cacheTags · notify fan-out · audit ·<br/>pagination (15/page) · mailer"]
        AUTH --- KERN
        DOM1 --- KERN
        DOM2 --- KERN
        DOM3 --- KERN
    end

    subgraph L4["④ DATA LAYER"]
        direction LR
        PG[("PostgreSQL / Supabase<br/>Prisma ORM + RLS<br/>56 models")]
        REDIS[("Upstash Redis<br/>GET cache (TTL 15 s–1 h)")]
        STOR[("Supabase Storage<br/>docs, images, SF10")]
    end

    subgraph L5["⑤ EXTERNAL SERVICES"]
        direction LR
        SUP["Supabase Auth<br/>+ SMTP (codes)"]
        FCM["LibreOffice<br/>SF10 PDF render"]
        REALT["Supabase Realtime<br/>published tables"]
    end

    L1 -->|"Axios / fetch: HTTPS JSON<br/>Bearer JWT + x-term-id headers"| L2
    L2 -->|"HTTPS JSON envelope<br/>{data,total,page,...}"| L1
    L2 --> L3
    L3 -->|"Prisma client"| L4
    L3 -->|"GET / SET + tag invalidate"| REDIS
    L3 -->|"upload / signed URL"| STOR
    L3 --> SUP
    L3 --> FCM
    L3 -->|"fanoutNotification + write"| REALT
    REALT -->|"RLS-filtered postgres_changes<br/>→ cache invalidation"| L1
```

## 1.4 Component Roles & Responsibilities

| Layer | Component | Role / Responsibility |
|---|---|---|
| Client | Next.js 16 role shells (`app/<role>/`) | Renders the desk UI for each staff role; routing, forms, dashboards, print record sheets. |
| Client | TanStack Query + `useLiveQuery` | Caches server data, auto-refetches visible queries every 20 s on teacher desks, keeps previous page during pagination. |
| Client | Axios API client (`lib/api/client.ts`) | Attaches JWT + term headers, performs single-flight refresh on 401, handles logout and status overlay. |
| Client | Realtime channels (`lib/realtime/*Channel.ts`) | Subscribes to role-scoped `postgres_changes`; invalidates caches and triggers desk sounds/notifications. |
| Edge | Express router + middleware | Request parsing, rate limiting, JWT verification, role/band checks, term-scope resolution, Zod validation. |
| Logic | Auth service | Argon2id password hashing, JWT issue/refresh, Google OAuth exchange, registration approval, password reset. |
| Logic | Academic services | Grade components/assessments/scores, DepEd transmutation, finals lock, attendance (AM/PM + per-subject, no-class days), timetable, honor roll. |
| Logic | Welfare services | Anecdotal records (OCForm-01), referrals pipeline, counseling/clinic sessions, interventions, ADM case stages, live risk engine. |
| Logic | Records & system services | SF10 upload/OCR/verify/validate/release/auto-fill, registry desks, reports, notifications, audit log, admin aggregates. |
| Logic | Shared kernel | Term-scope resolution + cache, response cache with tag invalidation, `fanoutNotification`, `writeAudit`, pagination, mailer. |
| Data | PostgreSQL (Supabase) | System of record: 56 Prisma models, constraints, partial unique indexes, RLS policies, versioned migrations. |
| Data | Upstash Redis | Optional read-through GET cache (dashboards 15 s, lists 30 s, lookup 1 h) keyed by route+role+user+term; fail-open if absent. |
| Data | Supabase Storage | Stores uploaded files (documents, SF10 workbooks/PDFs, referral attachments) in public buckets, referenced by URL. |
| External | Supabase Realtime | Streams row changes for published tables to browser subscriptions, filtered by RLS. |
| External | Supabase Auth email / Gmail SMTP | Delivers 6-digit verification and password-reset codes. |
| External | LibreOffice headless | Converts filled SF10 XLSX templates into the printed PDF layout (with a drawn fallback). |
| Background | Hourly sweeps | Auto-absent marking, risk snapshot refresh, grade-flag escalation. |

## 1.5 How the Architecture Ensures Efficiency, Scalability and Data Security

**Efficiency**
- Redis read-through caching with tag invalidation removes repeated aggregate queries; ETags and `Cache-Control: private, no-store` avoid stale/leaky caching; a `x-zentra-fresh` header skips the cache right after realtime invalidation so boards never display pre-write data.
- Server-side pagination (15 rows/page, 16 for card-grid queue desks) keeps payloads small; TanStack Query keeps previous pages and prefetches the next.
- Realtime invalidation replaces aggressive polling; the 20 s live poll on teacher desks is a safety net only.
- Term-scope resolution is memoized in-process for 30 s (single-flight) to avoid a DB round trip on every request; Redis calls are raced against hard timeouts.
- Heavy work (OCR, PDF generation) is isolated in services and runs off the request's critical path where possible.

**Scalability**
- Stateless Express API instances (JWT + DB-backed refresh tokens) can be horizontally replicated behind a load balancer; no server session state exists.
- Managed PostgreSQL (Supabase pooler) absorbs connection pooling; Prisma is the single typed data-access layer.
- Redis cache and Supabase Storage/Realtime are external managed services, so web nodes stay light and can scale independently of the data tier.
- The client is a static/edge-deployable Next.js build (proposed Vercel; API on Railway/Render/VPS per `PLAN.md`) — the architecture separates static delivery from API compute.
- Background sweeps run per-instance on schedules and are safe to duplicate because their writes are idempotent/upsert-like.

**Data Security**
- Passwords stored as **argon2id** hashes; never returned by any API.
- Short-lived **JWT access tokens** + **httpOnly, path-scoped refresh cookie** with rotation/revocation on refresh and on password reset; email verification tokens are purpose-scoped so one flow's token cannot be reused in another.
- **Role-Based Access Control** enforced server-side (`requireAuth`, `requireRole`, `requireOwnershipOrRole`, `gradeBandGuard`) — the frontend only hides UI; the API remains the authority.
- **Row-Level Security (RLS)** in PostgreSQL restricts what each role can read/write, including what Realtime can deliver; the Realtime token keeps Supabase `authenticated` role plus an `app_role` claim that policies key off.
- Input validation with **Zod** on every route; Prisma parameterized queries; centralized error mapping (`AppError`, Prisma codes) that avoids leaking stack traces.
- Confidential data (ADM cases, health records, anecdotal records) carries confidentiality levels and is filtered by role; contact numbers are encrypted at rest with AES-256-GCM (`contact-crypto`).
- Full **audit trail** (`AuditLog` with old/new JSON values) on sensitive writes; login events and presence tracked separately.
- Transport secured by HTTPS/TLS; secrets live in environment variables (Zod-validated at boot, fail-fast); service-role keys never reach the browser.

---

# PART II — MOBILE SYSTEM (Zentra Mobile — `mobileDevice` branch)

## 2.1 Introduction — Architecture Type

Zentra Mobile employs a **mobile-based client–server architecture with an offline-first sync layer**:

- **Client** — a native **Flutter** application (Android / iOS) for advisers, subject teachers, coordinators, students and parents. UI is built with Riverpod state management, `go_router` navigation and a feature-first folder layout (`lib/features/*`).
- **Server** — it **reuses the same Express + Prisma REST API and the same PostgreSQL database** as the web system. The mobile app never connects to Prisma/PostgreSQL directly. Shared contracts mean one backend serves both web and mobile.
- **Communication** — a **Dio** HTTP client sends HTTPS REST/JSON requests to `/api/*`, attaching `Authorization: Bearer <JWT>` and the selected `x-school-year-id` / `x-term-id` headers. Since native apps have no cookie jar, the client captures the `zentra.refresh` cookie from `Set-Cookie` on login/refresh, stores it in `flutter_secure_storage`, and replays it as a `Cookie` header. A 401 triggers a single-flight refresh, otherwise logout.
- **Offline layer** — **Hive** (local NoSQL boxes) stores a query/document cache and an **outbox queue** (`zentra.outbox`) of pending writes (attendance bulk marks, grade scores, anecdotal filings) tagged with `opId`. When `connectivity_plus` reports no connection, writes are queued; on reconnect the outbox flushes FIFO and the server stays the authority (last-write-wins by `updated_at`, idempotent by `opId`).
- **Push channel** — the backend's `fanoutNotification()` writes a `Notification` row **and** calls `sendPushToUser()` → **Firebase Cloud Messaging (FCM)** multicast to the user's `DeviceToken` rows. `firebase_messaging` receives the message; `flutter_local_notifications` shows it in the foreground and `go_router` routes on tap. Push stays inert until `FIREBASE_*` / `FIREBASE_SERVICE_ACCOUNT_JSON` are configured.
- **Google sign-in** — handled through the same **Supabase Auth** project as the web app using an OAuth **PKCE** round trip in the system browser with the custom scheme `msat-zentra://login-callback`; the verified Supabase token is then exchanged at `/api/mobile/auth/google/exchange` (or `/complete` for sign-up).

## 2.2 System Architecture Diagram — High-Level (sample-style)

```mermaid
flowchart LR
    subgraph USERS["MOBILE USERS"]
        direction TB
        ADVISER["ADVISER / SUBJECT TEACHER"]
        STUD["STUDENT"]
        PARENT["PARENT / GUARDIAN"]
        COORD["ADM COORDINATOR /<br/>OTHER STAFF"]
    end

    subgraph DEVICE["MOBILE CLIENT — Flutter App (Android / iOS)"]
        APP["Screens + Riverpod<br/>go_router"]
        DIO["Dio API Client<br/>Bearer JWT · term headers<br/>single-flight refresh"]
        HIVE[("Hive local store<br/>query cache · outbox")]
        PUSH["FCM + Local Notifications"]
        APP <--> DIO
        DIO <--> HIVE
        PUSH --> APP
    end

    NET(("Internet<br/>HTTPS / TLS"))

    subgraph SERVER["SHARED WEB SERVER — Express 4 REST API"]
        API["/api/* REST + /api/mobile/auth/*<br/>+ /api/notifications/device-token"]
        PUSHSVC["sendPushToUser()<br/>FCM multicast"]
        API --> PUSHSVC
    end

    SUPA["Supabase Auth<br/>(Google OAuth PKCE)"]
    FCM["Firebase Cloud Messaging"]
    PG[("PostgreSQL (Supabase)<br/>same 56 Prisma models · RLS")]

    ADVISER & STUD & PARENT & COORD -->|"use the app"| APP
    APP -->|"HTTPS REST request<br/>(login, fetch, submit)"| NET
    NET --> API
    API -->|"JSON response<br/>(data / status)"| NET
    NET -->|"renders UI"| APP
    API <-->|"Prisma queries<br/>read / write"| PG
    PUSHSVC -->|"multicast push"| FCM
    FCM -->|"push notification"| PUSH
    APP <-->|"OAuth authorize + token"| SUPA
    SUPA -->|"Google auth"| APP
    APP -->|"exchange Supabase token"| API
```

## 2.3 System Architecture Diagram — Layered Component View

```mermaid
flowchart TB
    subgraph M1["① PRESENTATION LAYER — Flutter UI"]
        direction LR
        SCREENS["Feature screens<br/>adviser · teacher · coordinator · student · parent<br/>bama chat · referral · anecdotal · settings"]
        STATE["Riverpod state + go_router"]
        SCREENS --- STATE
    end

    subgraph M2["② LOCAL DATA & SYNC LAYER (on-device, Hive)"]
        direction LR
        QSEC["flutter_secure_storage<br/>access / refresh cookie"]
        QCACHE[("Query & document cache<br/>(Hive boxes)")]
        OUTBOX[("Outbox queue<br/>zentra.outbox · opId")]
        SYNC["auto_sync + connectivity_plus<br/>FIFO flush on reconnect"]
        OUTBOX --> SYNC
    end

    subgraph M3["③ NETWORK LAYER — Dio API Client"]
        direction LR
        INTER["Cache interceptor<br/>cache hit → serve; miss → network"]
        INTAUTH["Auth interceptor<br/>Bearer + x-term-id<br/>single-flight refresh on 401"]
        INTER --> INTAUTH
    end

    NET(("Internet — HTTPS / TLS"))

    subgraph M4["④ APPLICATION LAYER — Shared Express + Prisma Backend"]
        direction LR
        ROUTES["REST routes /api/*<br/>+ /api/mobile/auth/*<br/>+ /api/notifications/device-token"]
        SVCS["Auth · academic · welfare · records services<br/>(same logic as web)"]
        NOTIF["fanoutNotification()<br/>→ Notification row + push"]
        ROUTES --> SVCS --> NOTIF
    end

    subgraph M5["⑤ DATA & CLOUD SERVICES"]
        direction LR
        PG[("PostgreSQL (Supabase)<br/>Prisma ORM + RLS")]
        STOR[("Supabase Storage")]
        FCM["Firebase Cloud Messaging"]
        SUPA["Supabase Auth<br/>Google OAuth (PKCE)"]
    end

    M1 <-->|"repositories / providers"| M3
    M3 <--> QSEC
    M3 <-->|"cache read / write"| QCACHE
    SYNC -->|"replay queued writes with opId"| INTAUTH
    M3 <-->|"HTTPS REST/JSON"| NET
    NET <--> M4
    M4 <-->|"Prisma"| PG
    M4 --> STOR
    M4 -->|"push"| FCM
    FCM -->|"notification"| M1
    M1 <-->|"OAuth PKCE"| SUPA
    M1 -->|"Supabase token → /api/mobile/auth/google/exchange"| NET
```

## 2.4 Component Roles & Responsibilities

| Layer | Component | Role / Responsibility |
|---|---|---|
| Mobile UI | `lib/features/*` screens | Role-specific desks: adviser (advisory list, attendance, interventions, ADM cases, schedule), teacher (classes, gradebook, scores, attendance), coordinator, student, parent, Bama chat, referrals, anecdotal, settings. |
| Mobile UI | Riverpod + `go_router` | App state, dependency injection (`apiClientProvider`), deep-link routing for push notification taps. |
| Mobile logic | Repositories / `*_data.dart` | Fetch, map and cache domain data per feature; translate UI actions into API calls or outbox items. |
| Network | `lib/core/api_client.dart` (Dio) | Base URL from `--dart-define=API_BASE_URL`; attaches Bearer token and term headers; reuses the same refresh contract as web; enforces save-scope/owner guards so queued edits never post to the wrong account/term. |
| Network | Cache interceptor + `QueryCache` | Serves fresh Hive-cached GET responses when offline or within policy; caches documents (PDFs) locally. |
| Local data | Hive boxes | Persistent local store (`query cache`, `document cache`, `portal`, `term scope`, `outbox`). |
| Local data | `sync_outbox.dart` + `auto_sync.dart` | Queues offline writes with `opId`; flushes FIFO on reconnect; reconciles with server responses. |
| Security | `flutter_secure_storage` | Stores access token and refresh cookie material in the OS keystore/keychain. |
| Push | `push_service.dart` + `notifications.dart` | Requests FCM token, registers it via `POST /api/notifications/device-token`, shows foreground local notifications, routes on tap, unregisters on sign-out. |
| Auth | `google_auth.dart` + `native_google_sign_in.dart` | Supabase PKCE Google sign-in/sign-up (`msat-zentra://login-callback`) → `/api/mobile/auth/google/exchange|complete`. |
| Server | Express routes + services | Identical business logic as web — no mobile-specific database, one source of truth. Mobile-specific endpoints under `/api/mobile/auth`, device-token registration, and shared `/api/*`. |
| Server | `lib/push.ts` | Batches `DeviceToken`s (500 per multicast), prunes invalid tokens, maps notification type → push title, never fails the triggering write. |
| Data | PostgreSQL (Supabase) | Same 56-model schema and RLS policies as the web system. |
| Cloud | Supabase Auth | Google OAuth provider + token verification. |
| Cloud | Firebase Cloud Messaging | Delivers push notifications to Android/iOS devices. |
| Cloud | Supabase Storage | Hosts files the app opens/renders (PDFs via `pdfrx`, signature images, attachments). |

## 2.5 How the Architecture Ensures Efficiency, Scalability and Data Security

**Efficiency**
- Local Hive query/document cache answers repeated reads without network round trips; the cache interceptor short-circuits before token retrieval on a hit.
- Offline outbox batches writes (attendance, scores, anecdotal) and flushes them when connectivity returns, so field work never blocks on signal.
- Push notifications (FCM) replace background polling for alerts; the app only refreshes the screens the user is viewing.
- Image/PDF handling is native (`pdfrx`, `image_picker`, `file_picker`), and large lists/page sizes follow the backend's 15/page contract.

**Scalability**
- Because mobile uses the **same stateless Express + Prisma API**, adding mobile users adds no new database or service tier; API nodes scale horizontally and Supabase's pooler handles connections.
- Device tokens are stored per device (`DeviceToken` indexed by `userId`) so one account can be signed in on multiple devices; push delivery is batched in FCM multicasts.
- New mobile roles/features are added as Flutter feature modules and reuse existing `/api/*` endpoints; the `/api/mobile/auth` namespace isolates native token handling (tokens returned in the JSON body since native has no httpOnly cookie jar) from web flows.
- Offline-first behavior reduces peak server load: writes can land later and are deduplicated by `opId`.

**Data Security**
- Transport is HTTPS/TLS; tokens live in OS-level secure storage (`flutter_secure_storage`), not plain preferences.
- Native auth returns short-lived access tokens + refresh token in the body; refresh tokens are revocable DB rows, and a password reset revokes all sessions.
- Account-scope guards in the Dio interceptor reject queued saves if the signed-in account or selected term changed, preventing cross-account/cross-term data leaks from the outbox.
- Google OAuth uses PKCE with the custom scheme callback; only the verified Supabase token is exchanged for a Zentra session.
- The server enforces the same RBAC, Zod validation, RLS (including what Realtime/push-driven reads may return), argon2id hashing, audit logging and encrypted contact data as the web app — the mobile client is never trusted.
- On sign-out, the device token row is unregistered and local session material is cleared; FCM tokens rejected by Firebase are pruned server-side.

---

# PART III — ENTITY RELATIONSHIP DIAGRAM (SQL)

The system of record for **both** web and mobile is the same PostgreSQL database modelled with Prisma. It follows the **dual-identity pattern**: learner-owned rows (`StudentGrade`, `FinalGrade`, `AttendanceRecord`, `AnecdotalRecord`, `Referral`, `Intervention`, `RiskSnapshot`) carry either `studentId` (a `StudentProfile` with an account) or `rosterId` (a `StudentRoster` entry for an enlisted learner without an account), enforced by a database CHECK (`studentId XOR rosterId`). For readability the ERD is split into three domain views.

## 3.1 ERD 1 — Identity & Academic Core

```mermaid
erDiagram
    USER ||--o| STUDENT_PROFILE : "has (student)"
    USER ||--o| PARENT_PROFILE : "has (parent)"
    USER ||--o| STAFF_PROFILE : "has (staff)"
    PARENT_PROFILE ||--o{ PARENT_STUDENT_LINK : "links"
    STUDENT_PROFILE ||--o{ PARENT_STUDENT_LINK : "linked to"

    SCHOOL_YEAR ||--o{ TERM : "contains (3)"
    SCHOOL_YEAR ||--o{ SECTION : "offers"
    SECTION ||--o{ STUDENT_PROFILE : "enrolls"
    SECTION ||--o{ STUDENT_ROSTER : "enlists"
    SCHOOL_YEAR ||--o{ STUDENT_ROSTER : "covers"
    TERM ||--o{ STUDENT_ROSTER : "enlisted in"

    USER ||--o{ TEACHER_SUBJECT_ASSIGNMENT : "teaches"
    SUBJECT ||--o{ TEACHER_SUBJECT_ASSIGNMENT : "assigned in"
    SECTION ||--o{ TEACHER_SUBJECT_ASSIGNMENT : "has"
    TERM ||--o{ TEACHER_SUBJECT_ASSIGNMENT : "scheduled in"

    SUBJECT ||--o{ GRADE_COMPONENT : "weighted by"
    TERM ||--o{ GRADE_COMPONENT : "held in"
    GRADE_COMPONENT ||--o{ ASSESSMENT : "contains"
    ASSESSMENT ||--o{ STUDENT_GRADE : "scores"
    STUDENT_PROFILE ||--o{ STUDENT_GRADE : "receives"
    STUDENT_ROSTER ||--o{ STUDENT_GRADE : "receives"

    SUBJECT ||--o{ FINAL_GRADE : "summarised in"
    TERM ||--o{ FINAL_GRADE : "computed per"
    STUDENT_PROFILE ||--o{ FINAL_GRADE : "gets"
    STUDENT_ROSTER ||--o{ FINAL_GRADE : "gets"

    SUBJECT ||--o{ ATTENDANCE_RECORD : "records"
    TERM ||--o{ ATTENDANCE_RECORD : "dated in"
    SECTION ||--o{ ATTENDANCE_RECORD : "taken for"
    STUDENT_PROFILE ||--o{ ATTENDANCE_RECORD : "attends"
    STUDENT_ROSTER ||--o{ ATTENDANCE_RECORD : "attends"

    SECTION ||--o{ SECTION_TIMETABLE_ENTRY : "scheduled via"
    SUBJECT ||--o{ SECTION_TIMETABLE_ENTRY : "in"
    TERM ||--o{ SECTION_TIMETABLE_ENTRY : "in"
    USER ||--o{ SECTION : "advises"

    USER ||--o{ TEACHER_TERM_GRANT : "verified for"
    TERM ||--o{ TEACHER_TERM_GRANT : "grants"
    USER ||--o{ GRADE_FLAG : "raises / owns"
    STUDENT_PROFILE ||--o{ GRADE_FLAG : "flagged"
    SUBJECT ||--o{ GRADE_FLAG : "in"
    SECTION ||--o{ GRADE_FLAG : "in"
    TERM ||--o{ GRADE_FLAG : "in"

    USER {
        uuid id PK
        string email UK
        string passwordHash
        string role "enum Role"
        string status "enum UserStatus"
        string fullName
        string contactNumber "AES-256-GCM encrypted"
    }
    STUDENT_PROFILE {
        uuid userId PK,FK
        string lrn UK
        string gradeLevel "enum GradeLevel"
        uuid sectionId FK
    }
    PARENT_PROFILE {
        uuid userId PK,FK
        string address
        string occupation
    }
    STAFF_PROFILE {
        uuid userId PK,FK
        string department
        string signatureImageUrl
    }
    PARENT_STUDENT_LINK {
        uuid id PK
        uuid parentId FK
        uuid studentId FK
        string relationship
    }
    SCHOOL_YEAR {
        uuid id PK
        string name
        datetime startDate
        datetime endDate
        boolean isActive
    }
    TERM {
        uuid id PK
        uuid schoolYearId FK
        int termNumber
        datetime startDate
        datetime endDate
    }
    SECTION {
        uuid id PK
        uuid schoolYearId FK
        uuid adviserId FK
        string name
        string gradeLevel "enum GradeLevel"
    }
    STUDENT_ROSTER {
        uuid id PK
        string lrn
        string fullName
        string gradeLevel "enum GradeLevel"
        uuid sectionId FK
        uuid schoolYearId FK
        uuid enlistedTermId FK
    }
    SUBJECT {
        uuid id PK
        string name
        string code
        string gradeLevel "enum GradeLevel"
        string category
    }
    TEACHER_SUBJECT_ASSIGNMENT {
        uuid id PK
        uuid teacherId FK
        uuid subjectId FK
        uuid sectionId FK
        uuid termId FK
    }
    GRADE_COMPONENT {
        uuid id PK
        uuid subjectId FK
        uuid termId FK
        string componentType "enum ComponentType"
        int weightPercentage
    }
    ASSESSMENT {
        uuid id PK
        uuid gradeComponentId FK
        uuid sectionId FK
        string title
        float maxScore
        datetime dateGiven
        string audience "regular | adm"
    }
    STUDENT_GRADE {
        uuid id PK
        uuid assessmentId FK
        uuid studentId FK "XOR rosterId"
        uuid rosterId FK
        float rawScore
    }
    FINAL_GRADE {
        uuid id PK
        uuid subjectId FK
        uuid termId FK
        uuid studentId FK "XOR rosterId"
        uuid rosterId FK
        float computedAverage
        float transmutedGrade
        string lockStatus "unlocked | locked"
    }
    ATTENDANCE_RECORD {
        uuid id PK
        uuid sectionId FK
        uuid termId FK
        uuid subjectId FK
        uuid studentId FK "XOR rosterId"
        uuid rosterId FK
        datetime date
        string status "enum AttendanceStatus"
    }
    SECTION_TIMETABLE_ENTRY {
        uuid id PK
        uuid sectionId FK
        uuid subjectId FK
        uuid termId FK
        int day
        int period
        string status "enum TimetableStatus"
    }
    TEACHER_TERM_GRANT {
        uuid id PK
        uuid userId FK
        uuid termId FK
        string via
    }
    GRADE_FLAG {
        uuid id PK
        uuid studentId FK
        uuid subjectId FK
        uuid sectionId FK
        uuid termId FK
        string reason "enum GradeFlagReason"
        string status "enum GradeFlagStatus"
    }
```

## 3.2 ERD 2 — Student Welfare, Interventions & ADM Case Flow

```mermaid
erDiagram
    ANECDOTAL_RECORD }o--|| USER : "observed by"
    ANECDOTAL_RECORD }o--o| STUDENT_PROFILE : "about"
    ANECDOTAL_RECORD }o--o| STUDENT_ROSTER : "about"
    ANECDOTAL_RECORD }o--|| SECTION : "in"
    ANECDOTAL_RECORD }o--|| TERM : "filed in"
    ANECDOTAL_RECORD ||--o| REFERRAL : "spawns"
    ANECDOTAL_FOLDER ||--o{ ANECDOTAL_RECORD : "groups"
    ANECDOTAL_RECORD ||--o{ ANECDOTAL_RECORD_FOLLOWUP : "followed by"

    REFERRAL }o--|| USER : "referred by"
    REFERRAL }o--o| STUDENT_PROFILE : "about"
    REFERRAL }o--o| STUDENT_ROSTER : "about"
    REFERRAL }o--|| TERM : "filed in"
    REFERRAL ||--o{ COUNSELING_SESSION : "has sessions"
    REFERRAL ||--o{ HEALTH_RECORD : "clinic record"
    REFERRAL ||--o{ HOME_VISITATION_RECORD : "home visit"
    REFERRAL ||--o{ ADM_LEARNER_PROFILE : "ADM case"
    REFERRAL ||--o{ ADM_PARENT_MEETING : "meetings"

    INTERVENTION }o--o| STUDENT_PROFILE : "for"
    INTERVENTION }o--o| STUDENT_ROSTER : "for"
    INTERVENTION }o--|| TERM : "opened in"
    INTERVENTION }o--o| USER : "assigned to"
    INTERVENTION ||--o{ COUNSELING_SESSION : "has sessions"

    COUNSELING_SESSION }o--|| USER : "created by"
    COUNSELING_SESSION ||--o{ CLINIC_SESSION_ATTACHMENT : "evidence"
    CLINIC_SESSION_ATTACHMENT }o--|| USER : "uploaded by"

    ADM_LEARNER_PROFILE }o--|| STUDENT_PROFILE : "for"
    ADM_LEARNER_PROFILE }o--|| TERM : "opened in"
    ADM_LEARNER_PROFILE }o--|| USER : "prepared by"
    ADM_LEARNER_PROFILE }o--o| USER : "approved by (principal)"
    ADM_LEARNER_PROFILE ||--o{ ADM_PARENT_MEETING : "has"
    ADM_LEARNER_PROFILE ||--o{ ADM_MODULE : "releases"
    ADM_LEARNER_PROFILE ||--o{ ADM_DEVICE : "issues"
    ADM_LEARNER_PROFILE ||--o{ ADM_FORM : "collects"
    ADM_PARENT_MEETING ||--o{ ADM_MEETING_INVITEE : "invites"
    ADM_PARENT_MEETING ||--o{ ADM_MEETING_ATTACHMENT : "minutes files"

    STUDENT_PROFILE ||--o{ RISK_SNAPSHOT : "snapshot"
    STUDENT_ROSTER ||--o{ RISK_SNAPSHOT : "snapshot"
    TERM ||--o{ RISK_SNAPSHOT : "per term"

    ANECDOTAL_RECORD {
        uuid id PK
        uuid studentId FK "XOR rosterId"
        uuid rosterId FK
        uuid observerId FK
        uuid sectionId FK
        uuid termId FK
        uuid folderId FK
        datetime observationDatetime
        string descriptionOfIncident
        string signatureImageUrl
        datetime deletedAt "soft delete"
    }
    ANECDOTAL_FOLDER {
        uuid id PK
        uuid ownerId FK
        string name
    }
    ANECDOTAL_RECORD_FOLLOWUP {
        uuid id PK
        uuid anecdotalRecordId FK
        uuid createdBy FK
        string note
    }
    REFERRAL {
        uuid id PK
        uuid anecdotalRecordId FK
        string referredToRole "enum ReferralTarget"
        uuid referredBy FK
        uuid studentId FK "XOR rosterId"
        uuid rosterId FK
        uuid termId FK
        string status "enum ReferralStatus"
        string consultReviewer
        datetime resolvedAt
    }
    COUNSELING_SESSION {
        uuid id PK
        uuid referralId FK
        uuid interventionId FK
        uuid createdBy FK
        string sessionType
        datetime scheduledAt
        string status "scheduled | completed | cancelled"
        datetime completedAt
    }
    CLINIC_SESSION_ATTACHMENT {
        uuid id PK
        uuid sessionId FK
        uuid uploadedBy FK
        string fileUrl
        string fileName
    }
    INTERVENTION {
        uuid id PK
        uuid studentId FK "XOR rosterId"
        uuid rosterId FK
        uuid termId FK
        uuid assignedTo FK
        string riskLevelAtFlag "Low | Moderate | High"
        string approvalStatus "enum ApprovalStatus"
        string outcomeStatus "enum OutcomeStatus"
        string recommendedAction
    }
    HEALTH_RECORD {
        uuid id PK
        uuid referralId FK
        uuid studentId FK
        uuid termId FK
        string findings
    }
    HOME_VISITATION_RECORD {
        uuid id PK
        uuid referralId FK
        uuid studentId FK
        uuid termId FK
        datetime visitedAt
        string remarks
    }
    ADM_LEARNER_PROFILE {
        uuid id PK
        uuid studentId FK
        uuid referralId FK
        uuid termId FK
        uuid preparedBy FK
        uuid approvedBy FK
        string stage "enum AdmStage"
        string eligibilityStatus "enum AdmEligibility"
        datetime returnedAt
        string confidentialityLevel "enum Confidentiality"
    }
    ADM_PARENT_MEETING {
        uuid id PK
        uuid admLearnerProfileId FK
        uuid referralId FK
        uuid recordedBy FK
        datetime meetingDatetime
        boolean attended
        string minutesOfMeeting
    }
    ADM_MEETING_INVITEE {
        uuid id PK
        uuid meetingId FK
        string name
        string role
    }
    ADM_MEETING_ATTACHMENT {
        uuid id PK
        uuid meetingId FK
        uuid uploadedBy FK
        string fileUrl
    }
    ADM_MODULE {
        uuid id PK
        uuid admLearnerProfileId FK
        uuid recordedBy FK
        string moduleName
        boolean submitted
        string submissionUrl
    }
    ADM_DEVICE {
        uuid id PK
        uuid admLearnerProfileId FK
        uuid issuedBy FK
        string deviceType
        string deviceSerial
        datetime issuedDate
    }
    ADM_FORM {
        uuid id PK
        uuid admLearnerProfileId FK
        uuid uploadedBy FK
        string formType "enum AdmFormType"
        string fileUrl
        string status
    }
    RISK_SNAPSHOT {
        uuid id PK
        uuid studentId FK "XOR rosterId"
        uuid rosterId FK
        uuid termId FK
        string riskLevel "Low | Moderate | High"
        boolean academicFlag
        boolean attendanceFlag
        boolean behavioralFlag
        datetime snapshotDate
    }
```

## 3.3 ERD 3 — Records, Modules, Notifications & Platform Tables

```mermaid
erDiagram
    SF10_RECORD ||--o{ SF10_RECORD_VERSION : "versions"
    SF10_RECORD ||--o{ SF10_SUBMISSION : "adviser submissions"
    SF10_RECORD }o--o| USER : "verified / validated by"
    SF10_SUBMISSION }o--|| USER : "adviser"
    SF10_SUBMISSION }o--o| USER : "reviewer"
    ADVISER_SF10_ACCESS_REQUEST }o--|| USER : "adviser"
    ADVISER_SF10_ACCESS_REQUEST }o--|| SECTION : "for section"
    ADVISER_SF10_ACCESS_REQUEST }o--o| USER : "decided by"

    SECTION ||--o{ ADVISORY_MODULE : "releases"
    TERM ||--o{ ADVISORY_MODULE : "scoped to"
    USER ||--o{ ADVISORY_MODULE : "creates"
    ADVISORY_MODULE ||--o{ ADVISORY_MODULE_SUBMISSION : "submissions"
    STUDENT_PROFILE ||--o{ ADVISORY_MODULE_SUBMISSION : "submits"
    STUDENT_PROFILE ||--o{ SELF_REFLECTION : "writes"
    TERM ||--o{ SELF_REFLECTION : "in"

    USER ||--o{ NOTIFICATION : "receives"
    USER ||--o{ DEVICE_TOKEN : "registers (mobile push)"
    USER ||--o{ AUDIT_LOG : "performs"
    USER ||--o{ LOGIN_EVENT : "signs in"
    USER ||--o{ REFRESH_TOKEN : "holds sessions"
    SCHOOL_YEAR ||--o{ NO_CLASS_DAY : "has"
    SCHOOL_YEAR ||--o{ SCHEDULE_CONFIG : "configured by"
    USER ||--o{ REPORT_SNAPSHOT : "requested"

    SF10_RECORD {
        uuid id PK
        string lrn "business key (not a FK)"
        string learnerName
        string gradeLevel "enum GradeLevel"
        string desk "record_keeper | registrar"
        string status "attach → verified → validated → released"
        string source "upload | ocr | generated | autofill"
        string uploadedFileUrl
        string generatedFileUrl
        int currentVersion
        datetime archivedAt
    }
    SF10_RECORD_VERSION {
        uuid id PK
        uuid recordId FK
        int versionNumber
        string uploadedFileUrl
        string generatedFileUrl
        json snapshot
        uuid createdBy
    }
    SF10_SUBMISSION {
        uuid id PK
        uuid recordId FK
        uuid adviserId FK
        uuid reviewedBy FK
        string status
        string fileUrl
        json extraction
    }
    ADVISER_SF10_ACCESS_REQUEST {
        uuid id PK
        uuid adviserId FK
        uuid sectionId FK
        uuid decidedBy FK
        string status "enum AccessRequestStatus"
        string_list requestedLrns
        string_list approvedLrns
        string_list reportedMissingLrns
    }
    ADVISORY_MODULE {
        uuid id PK
        uuid sectionId FK
        uuid termId FK
        uuid createdBy FK
        string kind "general | adm"
        string moduleName
        string moduleUrl
    }
    ADVISORY_MODULE_SUBMISSION {
        uuid id PK
        uuid moduleId FK
        uuid studentId FK
        string status "pending | submitted | completed"
        string submissionKind "link | file | physical"
        string fileUrl
    }
    SELF_REFLECTION {
        uuid id PK
        uuid studentId FK
        uuid termId FK
        uuid sectionId FK
        string submissionKind
        string submissionUrl
    }
    NOTIFICATION {
        uuid id PK
        uuid userId FK
        string type
        string sourceTable
        string sourceId
        string message
        boolean isRead
        string channel "in-app / push"
    }
    DEVICE_TOKEN {
        uuid id PK
        uuid userId FK
        string token UK "FCM registration token"
        string platform "android | ios | web"
    }
    AUDIT_LOG {
        uuid id PK
        uuid userId FK
        string actionType "enum ActionType"
        string sourceTable
        string sourceId
        json oldValue
        json newValue
    }
    LOGIN_EVENT {
        uuid id PK
        uuid userId FK
        string kind
        string ip
        string city
        string country
    }
    REFRESH_TOKEN {
        uuid id PK
        uuid userId FK
        string tokenHash
        datetime expiresAt
        datetime revokedAt
    }
    NO_CLASS_DAY {
        uuid id PK
        uuid schoolYearId FK
        datetime date
        string reason
    }
    SCHEDULE_CONFIG {
        uuid id PK
        uuid schoolYearId FK
        json dayShape
    }
    REPORT_SNAPSHOT {
        uuid id PK
        uuid requestedBy FK
        uuid termId FK
        json payload
        datetime createdAt
    }
```

### 3.4 Remaining tables not drawn (to keep the diagrams readable)

| Domain | Tables |
|---|---|
| Auth & accounts | `EmailVerification`, `User`, `LoginEvent`, `RefreshToken` |
| Roster & term helpers | `TermRosterConfirmation`, `TeacherName`, `AdviserArchivedStudent`, `ScheduleConfig`, `SectionTimetableEntry`, `TeacherTermGrant` |
| Attendance helpers | `NoClassDay`, `AttendanceRecordLegacy` |
| Anecdotal | `AnecdotalFolder`, `AnecdotalRecordFollowup` |
| ADM helpers | `AdmMeetingInvitee`, `AdmMeetingAttachment` |
| SF10 helpers | `Sf10RecordVersion`, `Sf10Submission`, `AdviserSf10AccessRequest` |
| System | `Notification`, `DeviceToken`, `AuditLog`, `RiskSnapshot`, `ReportSnapshot`, `SelfReflection` |

## 3.5 Mobile local data model (NoSQL — Hive on-device)

The mobile app does not have its own server database; it keeps a lightweight client-side model in **Hive** boxes that mirrors a subset of the SQL schema for offline use, plus an outbox of pending mutations. `flutter_secure_storage` holds credentials outside Hive.

```mermaid
erDiagram
    SESSION_STATE ||--|| TERM_SCOPE : "remembers"
    SESSION_STATE ||--o{ QUERY_CACHE_ENTRY : "warms (GET cache)"
    SESSION_STATE ||--o{ DOCUMENT_CACHE_ENTRY : "caches files"
    SESSION_STATE ||--o{ OUTBOX_OP : "queues offline writes"
    SESSION_STATE ||--o{ DEVICE_TOKEN_LOCAL : "registers for push"

    SESSION_STATE {
        string userId
        string role
        string accessToken "secure storage"
        string refreshCookie "secure storage"
    }
    TERM_SCOPE {
        string schoolYearId
        string termId
    }
    QUERY_CACHE_ENTRY {
        string cacheKey "request path + query"
        json responseBody
        datetime cachedAt
        string owner "user + role + term"
    }
    DOCUMENT_CACHE_ENTRY {
        string url
        string localPath
        datetime cachedAt
    }
    OUTBOX_OP {
        string opId "idempotency key"
        string scope "schoolYearId:termId"
        string ownerToken
        string method
        string endpoint
        json payload
        datetime createdAt
    }
    DEVICE_TOKEN_LOCAL {
        string fcmToken
        string platform
        datetime lastSeenAt
    }
```

---

## Summary Table — Web vs Mobile Architecture

| Aspect | Zentra Web | Zentra Mobile (`mobileDevice`) |
|---|---|---|
| Architecture style | Three-tier client–server web app (cloud-backed) | Mobile-based client–server + offline-first sync |
| Client | Next.js 16 / React 19 in the browser | Flutter (Android / iOS), Riverpod + go_router |
| Server | Express 4 REST API (TypeScript), shared | Same Express 4 REST API (shared) |
| Communication | HTTPS REST/JSON + JWT + refresh cookie; term headers | HTTPS REST/JSON via Dio + Bearer JWT + refresh replay; term headers |
| Database | PostgreSQL (Supabase) via Prisma + RLS | Same PostgreSQL (Supabase) — no direct DB access; Hive cache/outbox locally |
| Realtime | Supabase Realtime `postgres_changes` | FCM push notifications + foreground local notifications |
| Auth | Email/password (argon2id), Google OAuth exchange | Same — native `/api/mobile/auth` + Supabase PKCE Google |
| Files | Supabase Storage | Same, cached locally for offline viewing |
| Offline support | None (always online) | Hive query/document cache + FIFO outbox with `opId` |
| Efficiency levers | Redis cache, pagination, realtime invalidation, memoized term scope | Local cache, outbox batching, push instead of polling |
| Scalability levers | Stateless API, managed Postgres/Redis/Storage | Shared backend scales for both; per-device token fan-out |
| Security levers | RBAC, RLS, Zod, argon2id, audit, AES-GCM contacts, HTTPS | Secure storage, scoped outbox guards, PKCE, same server-side controls |
