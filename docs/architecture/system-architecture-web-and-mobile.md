# System Architecture — Zentra Web System & Zentra Mobile System

> Scope: **Web system** = Zentra Web (Next.js 16 + Express/Prisma, this repository `main` branch).
> **Mobile system** = Zentra Mobile, Flutter app on branch `origin/mobileDevice`, which reuses the same backend.
> All diagrams below are **Mermaid** — GitHub, GitLab, VS Code (Markdown Preview Mermaid Support), Notion, Obsidian and mermaid.live render them automatically as images. To embed them in a Word/PDF paper, open the file in VS Code or paste a block into <https://mermaid.live> and use **Actions → PNG/SVG** to export the image.

---

# PART I — WEB SYSTEM (Zentra Web)

## 1.1 Introduction — Architecture Type

Zentra Web employs a **three-tier client–server architecture** deployed as a **cloud-backed web application**:

1. **Presentation tier (client)** — a Next.js 16 (App Router) + React 19 single-page-style web application running in the user's browser. It renders the role-specific desks (Admin, Principal, Registrar, Record Keeper, Guidance, Nurse, ADM Coordinator, Teacher/Adviser) and holds no business rules of its own beyond UI state and the query cache.
2. **Application tier (server)** — an Express 4 REST API (`/api/`*) written in TypeScript, layered into routes → services/repositories → Prisma ORM. All authorization, validation (Zod), grading math, risk computation, notification fan-out and audit logging happen here.
3. **Data tier** — a managed **PostgreSQL** database hosted on Supabase, accessed through Supabase's connection pooler. Supporting cloud services are **Supabase Storage** (documents/SF10/referral files), **Supabase Realtime** (row-change events for live desks), **Upstash Redis** (optional read-through GET cache) and Gmail/Supabase Auth SMTP (email verification and password-reset codes).

The client communicates with the server **only through HTTPS REST/JSON APIs** (`fetch`/Axios to `/api/...`). The browser never talks to PostgreSQL directly. Authentication uses a short-lived JWT access token (kept in `localStorage` / `zentra.access`) plus an httpOnly refresh cookie (`zentra.refresh`, path `/api/auth`); a 401 triggers a single-flight refresh and retry. Every request carries the user's role inside the JWT, and staff desks additionally send the selected school year / term via `x-school-year-id` and `x-term-id` headers, which the backend resolves and validates against the requester's role.

A second, push-style channel complements the request/response API: **Supabase Realtime** streams `postgres_changes` on published tables (`Notification`, `Referral`, the `Adm`* set, `Section`, `Intervention`, `CounselingSession`, `RiskSnapshot`) to per-role channels, and the frontend invalidates its TanStack Query caches so desks refresh instantly without polling. Row-Level Security (RLS) policies in PostgreSQL decide which of those rows each role may receive.

## 1.2 System Architecture Diagram — Unified (Web + Mobile)

Both systems are two presentation fronts over one shared backend: the **Next.js web client** and the **Flutter mobile client** both call the same Express + Prisma REST API and read/write the same PostgreSQL database. The single architecture diagram below therefore covers both platforms; the only differences are the client-local layer (browser cache + Realtime subscriptions on web, Hive cache + offline outbox + FCM push on mobile).

```mermaid
flowchart TB
    subgraph ACTORS["USERS"]
        direction LR
        WUSERS["Web desk users<br/>Admin · Principal · Registrar / Record Keeper<br/>Guidance · Nurse · ADM Coordinator · Teacher / Adviser"]
        MUSERS["Mobile users<br/>Adviser · Subject Teacher · ADM Coordinator<br/>Student · Parent"]
    end

    subgraph CLIENT["CLIENT LAYER — Presentation"]
        direction LR
        WEB["WEB CLIENT — Browser<br/>Next.js 16 · React 19 · TypeScript<br/>TanStack Query · Supabase Realtime client"]
        MOB["MOBILE CLIENT — Flutter (Android / iOS)<br/>Riverpod · go_router · Dio API client<br/>Hive query cache + outbox · FCM push"]
    end

    NET(("INTERNET<br/>HTTPS / TLS · REST / JSON"))

    subgraph SERVER["APPLICATION LAYER — Shared Express 4 REST API (TypeScript)"]
        direction TB
        MW["API gateway & middleware<br/>helmet · CORS · rate-limit · requireAuth (JWT)<br/>requireRole · gradeBandGuard · termScope · Zod validation<br/>/api/* · /api/mobile/auth/* · /api/notifications/device-token"]
        SVC["Domain services<br/>Auth & accounts · Academic (grading, attendance, timetable, honor roll)<br/>Welfare (anecdotal, referrals, sessions, interventions, ADM, risk)<br/>Records (SF10, registry desks, reports, audit) · shared kernel"]
        PUSH["Notification fan-out<br/>fanoutNotification() → Notification row<br/>+ sendPushToUser()"]
        JOBS["Background sweeps (hourly)<br/>auto-absent · risk snapshots · grade-flag escalation"]
        MW --> SVC
        SVC --> PUSH
    end

    subgraph DATA["DATA LAYER"]
        direction LR
        PG[("PostgreSQL (Supabase)<br/>Prisma ORM · 56 models · RLS")]
        REDIS[("Upstash Redis<br/>optional GET response cache")]
        STOR[("Supabase Storage<br/>docs · images · SF10 files")]
    end

    subgraph CLOUD["CLOUD / THIRD-PARTY SERVICES"]
        direction LR
        RT["Supabase Realtime<br/>postgres_changes (RLS-scoped)"]
        SUPA["Supabase Auth + Email<br/>Google OAuth (PKCE) · OTP codes"]
        FCM["Firebase Cloud Messaging"]
        LO["LibreOffice headless<br/>SF10 XLSX → PDF"]
    end

    WUSERS -->|"use desks"| WEB
    MUSERS -->|"use app"| MOB
    WEB <-->|"HTTPS REST/JSON<br/>Bearer JWT + refresh cookie<br/>+ x-term-id headers"| NET
    MOB <-->|"HTTPS REST/JSON via Dio<br/>Bearer JWT + replayed refresh cookie<br/>+ x-term-id headers"| NET
    NET <-->|"request / JSON response"| MW
    SVC <-->|"Prisma read / write"| PG
    SVC <-->|"GET cache + tag invalidation"| REDIS
    SVC <-->|"upload / download"| STOR
    SVC -->|"verification / reset codes"| SUPA
    SVC -->|"generate SF10 PDF"| LO
    PUSH -->|"multicast push"| FCM
    FCM -->|"push notification"| MOB
    SVC -->|"row writes + fan-out"| RT
    RT -->|"live row events → cache invalidation"| WEB
    JOBS -->|"scheduled writes"| PG
    WEB -.->|"Google OAuth exchange"| SUPA
    MOB -.->|"Google OAuth PKCE<br/>msat-zentra://login-callback"| SUPA
```

## 1.3 Component Roles & Responsibilities

| Layer | Component | Role / Responsibility |
|---|---|---|
| Client (Web) | Next.js 16 role shells (`app/<role>/`) | Renders the desk UI for each staff role; routing, forms, dashboards, print record sheets. |
| Client (Web) | TanStack Query + `useLiveQuery` | Caches server data, auto-refetches visible queries every 20 s on teacher desks, keeps previous page during pagination. |
| Client (Web) | Axios API client (`lib/api/client.ts`) | Attaches JWT + term headers, performs single-flight refresh on 401, handles logout and status overlay. |
| Client (Web) | Realtime channels (`lib/realtime/*Channel.ts`) | Subscribes to role-scoped `postgres_changes`; invalidates caches and triggers desk sounds/notifications. |
| Client (Mobile) | Flutter screens + Riverpod + `go_router` | Role desks (adviser, teacher, coordinator, student, parent, Bama chat, referrals, anecdotal, settings) and push-tap routing. |
| Client (Mobile) | Dio API client + cache interceptor | Same REST contract as web with Bearer JWT and term headers; serves Hive-cached reads; single-flight refresh via replayed refresh cookie. |
| Client (Mobile) | Hive boxes + `sync_outbox` / `auto_sync` | Offline query/document cache and FIFO queue of pending writes tagged with `opId`, flushed on reconnect (server remains authority). |
| Client (Mobile) | `flutter_secure_storage` + push service | Stores tokens in OS keystore/keychain; registers FCM device token, shows foreground local notifications, unregisters on sign-out. |
| Edge | Express router + middleware | Request parsing, rate limiting, JWT verification, role/band checks, term-scope resolution, Zod validation. |
| Logic | Auth & accounts service | Argon2id password hashing, JWT issue/refresh, Google OAuth exchange, `/api/mobile/auth` native tokens, registration approval, password reset. |
| Logic | Academic services | Grade components/assessments/scores, DepEd transmutation, finals lock, attendance (AM/PM + per-subject, no-class days), timetable, honor roll. |
| Logic | Welfare services | Anecdotal records (OCForm-01), referrals pipeline, counseling/clinic sessions, interventions, ADM case stages, live risk engine. |
| Logic | Records & system services | SF10 upload/OCR/verify/validate/release/auto-fill, registry desks, reports, notifications, audit log, admin aggregates. |
| Logic | Notification fan-out (`fanoutNotification`) | Writes `Notification` rows for in-app inboxes and calls `sendPushToUser()` to multicast FCM pushes to every registered `DeviceToken`. |
| Logic | Shared kernel | Term-scope resolution + cache, response cache with tag invalidation, `writeAudit`, pagination, mailer. |
| Data | PostgreSQL (Supabase) | System of record for both clients: 56 Prisma models, constraints, partial unique indexes, RLS policies, versioned migrations. |
| Data | Upstash Redis | Optional read-through GET cache (dashboards 15 s, lists 30 s, lookup 1 h) keyed by route+role+user+term; fail-open if absent. |
| Data | Supabase Storage | Stores uploaded files (documents, SF10 workbooks/PDFs, referral attachments) in public buckets, referenced by URL. |
| External | Supabase Realtime | Streams row changes for published tables to web subscriptions, filtered by RLS. |
| External | Supabase Auth / Gmail SMTP | Google OAuth provider (web + mobile PKCE) and delivers 6-digit verification and password-reset codes. |
| External | Firebase Cloud Messaging | Delivers push notifications to Android/iOS devices. |
| External | LibreOffice headless | Converts filled SF10 XLSX templates into the printed PDF layout (with a drawn fallback). |
| Background | Hourly sweeps | Auto-absent marking, risk snapshot refresh, grade-flag escalation. |

## 1.4 How the Architecture Ensures Efficiency, Scalability and Data Security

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

- **Client** — a native **Flutter** application (Android / iOS) for advisers, subject teachers, coordinators, students and parents. UI is built with Riverpod state management, `go_router` navigation and a feature-first folder layout (`lib/features/`*).
- **Server** — it **reuses the same Express + Prisma REST API and the same PostgreSQL database** as the web system. The mobile app never connects to Prisma/PostgreSQL directly. Shared contracts mean one backend serves both web and mobile.
- **Communication** — a **Dio** HTTP client sends HTTPS REST/JSON requests to `/api/`*, attaching `Authorization: Bearer <JWT>` and the selected `x-school-year-id` / `x-term-id` headers. Since native apps have no cookie jar, the client captures the `zentra.refresh` cookie from `Set-Cookie` on login/refresh, stores it in `flutter_secure_storage`, and replays it as a `Cookie` header. A 401 triggers a single-flight refresh, otherwise logout.
- **Offline layer** — **Hive** (local NoSQL boxes) stores a query/document cache and an **outbox queue** (`zentra.outbox`) of pending writes (attendance bulk marks, grade scores, anecdotal filings) tagged with `opId`. When `connectivity_plus` reports no connection, writes are queued; on reconnect the outbox flushes FIFO and the server stays the authority (last-write-wins by `updated_at`, idempotent by `opId`).
- **Push channel** — the backend's `fanoutNotification()` writes a `Notification` row **and** calls `sendPushToUser()` → **Firebase Cloud Messaging (FCM)** multicast to the user's `DeviceToken` rows. `firebase_messaging` receives the message; `flutter_local_notifications` shows it in the foreground and `go_router` routes on tap. Push stays inert until `FIREBASE_`* / `FIREBASE_SERVICE_ACCOUNT_JSON` are configured.
- **Google sign-in** — handled through the same **Supabase Auth** project as the web app using an OAuth **PKCE** round trip in the system browser with the custom scheme `msat-zentra://login-callback`; the verified Supabase token is then exchanged at `/api/mobile/auth/google/exchange` (or `/complete` for sign-up).

## 2.2 Mobile-Specific Flow (shown in the unified diagram, §1.2)

Zentra Mobile is the Flutter client in the single architecture diagram in **§1.2**. Its platform-specific behaviour:

1. **Online request** — a screen calls a repository → Dio attaches the Bearer JWT, replays the refresh cookie, adds `x-school-year-id` / `x-term-id` → HTTPS `/api/`* → shared Express API → Prisma → PostgreSQL → JSON back to the UI.
2. **Offline** — `connectivity_plus` reports no connection; attendance marks, grade scores and anecdotal filings are written to the Hive `zentra.outbox` with an `opId`; on reconnect `auto_sync` flushes them FIFO with the same account/term guards, and the server deduplicates by `opId`.
3. **Push** — a backend write calls `fanoutNotification()` → `Notification` row + `sendPushToUser()` → FCM multicast to the user's `DeviceToken` rows → `firebase_messaging` → foreground local notification or `go_router` destination on tap.
4. **Auth** — email/password uses `POST /api/mobile/auth/login` (tokens in the JSON body since native has no httpOnly cookie jar); Google uses Supabase PKCE in the system browser with `msat-zentra://login-callback` → `/api/mobile/auth/google/exchange`.

Everything else — endpoints, RBAC, validation, risks, grading logic, database and RLS — is the same shared backend shown in the unified diagram.

## 2.3 Component Roles & Responsibilities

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

## 2.4 How the Architecture Ensures Efficiency, Scalability and Data Security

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

The system of record for **both** web and mobile is the same PostgreSQL database modelled with Prisma. It follows the **dual-identity pattern**: learner-owned rows (`StudentGrade`, `FinalGrade`, `AttendanceRecord`, `AnecdotalRecord`, `Referral`, `Intervention`, `RiskSnapshot`) carry either `studentId` (a `StudentProfile` with an account) or `rosterId` (a `StudentRoster` entry for an enlisted learner without an account), enforced by a database CHECK (`studentId XOR rosterId`). For readability the ERD is also split into three domain views (§3.1–3.3); §3.0 shows the complete schema in one diagram.

## 3.0 Full ERD — Overall & Breakdown

**Overall.** Zentra uses a single normalized PostgreSQL schema of 56 Prisma models, with model and field names matching table and column names exactly. Its core design choice is a **dual-identity pattern**: a learner is either an enrolled account holder (`User` with `StudentProfile`) or a roster-only learner with no account (`StudentRoster`), and every learner-linked table (`StudentGrade`, `FinalGrade`, `AttendanceRecord`, `AnecdotalRecord`, `Referral`, `Intervention`, `RiskSnapshot`) carries a mutually exclusive `studentId` or `rosterId` pair enforced by a database `CHECK` constraint. This allows the school to record data before a learner signs in and attach it to an account later without rewriting history. Relationships are otherwise conventional: configuration entities fan out into transactional entities, which fan out into outcome entities, and every consequential write is shadowed by an append-only `AuditLog` row. Cardinality is mostly one-to-many downward, one-to-one between a `User` and its role profile, and many-to-many only through explicit join tables such as `ParentStudentLink`, `TeacherSubjectAssignment`, and `StudentGrade`.

**Breakdown.** The **identity cluster** centers on `User` with three optional one-to-one profiles (`StudentProfile`, `ParentProfile`, `StaffProfile`), bridged to learners by `ParentStudentLink` and extended by `RefreshToken` for sessions. The **academic cluster** descends from `SchoolYear` to three `Term` rows, which scope `Section`, `Subject`, and `TeacherSubjectAssignment`, supported by `SectionTimetableEntry`, `ScheduleConfig`, and `NoClassDay`. The **grading cluster** chains `GradeComponent` (weights) to `Assessment` (individual task, tagged `regular` or `adm`), to `StudentGrade` (raw score per learner and assessment), while `FinalGrade` (the transmuted subject grade) is computed per learner, subject, and term with lock status, and `GradeFlag` sits alongside as a side entity. The **attendance cluster** centers on `AttendanceRecord` alongside retained legacy AM/PM tables, which feed the derived attendance rate. The **welfare cluster** is the longest chain: `AnecdotalRecord` may spawn a `Referral`, which branches into `CounselingSession`, `HealthRecord`, and `HomeVisitationRecord`, and is summarized by `Intervention` and `RiskSnapshot`. The **ADM cluster** extends `Referral` through `AdmLearnerProfile` (stage, eligibility, principal approval) into `AdmParentMeeting`, `AdmModule`, `AdmDevice`, and `AdmForm`. The **records cluster** is deliberately decoupled, keying `Sf10Record` by LRN rather than a profile relation and holding append-only `Sf10RecordVersion` snapshots so released forms are never mutated. The **cross-cutting cluster** consists of `Notification`, `DeviceToken`, `AuditLog`, `ReportSnapshot`, `TeacherTermGrant`, `AdviserSf10AccessRequest`, `AdviserArchivedStudent`, `AdvisoryModule` with `AdvisoryModuleSubmission`, `SelfReflection`, and `EmailVerification` with `LoginEvent`. On the mobile side, the app keeps no separate server database; §3.5 describes its local **Hive** model (session state, term scope, query/document cache entries, outbox operations, and device token) that mirrors a subset of this SQL schema for offline use, with credentials held in `flutter_secure_storage`.

### Full erDiagram

```mermaid
erDiagram
    %% =====================================================================
    %% IDENTITY, AUTH & ACCOUNTS (shared PostgreSQL)
    %% =====================================================================
    User ||--o| StudentProfile : "has (student)"
    User ||--o| ParentProfile : "has (parent)"
    User ||--o| StaffProfile : "has (staff)"
    User ||--o| TeacherName : "claims catalog name"
    User ||--o{ LoginEvent : "signs in / out"
    User ||--o{ RefreshToken : "holds sessions"
    User ||--o{ AuditLog : "performs"
    User ||--o{ Notification : "receives"
    User ||--o{ DeviceToken : "registers (mobile push)"

    ParentProfile ||--o{ ParentStudentLink : "parent linked"
    StudentProfile ||--o{ ParentStudentLink : "linked to"

    User {
        uuid id PK
        string email UK
        string passwordHash
        string role "enum Role"
        string fullName
        string contactNumber "AES-256-GCM encrypted"
        string lrn "claimed at sign-up"
        string status "enum UserStatus"
        string approvedBy
        datetime approvedAt
        datetime createdAt
        datetime lastActiveAt
        string lastIp
        string lastCity
        string lastCountry
        float lastLat
        float lastLng
    }
    StudentProfile {
        uuid userId PK,FK
        string lrn UK
        string gradeLevel "enum GradeLevel"
        uuid sectionId FK
        datetime birthdate
        string gender
        string address
        string photoUrl
        string mascot
        int riskCount
        string riskLevel "enum RiskLevel"
        boolean academicFlag
        boolean attendanceFlag
        boolean behavioralFlag
        datetime createdAt
    }
    ParentProfile {
        uuid userId PK,FK
        string address
        string occupation
    }
    ParentStudentLink {
        uuid id PK
        uuid parentId FK
        uuid studentId FK
        string relationship
        string approvedBy
        datetime createdAt
    }
    StaffProfile {
        uuid userId PK,FK
        string employeeId UK
        string department
        boolean isAdviser
        string_list handledGradeLevels "enum GradeLevel[]"
        string signatureImageUrl
        string photoUrl
        string mascot
        string primaryColor
        string secondaryColor
        boolean shareStudentData
        datetime shareUpdatedAt
    }
    LoginEvent {
        uuid id PK
        uuid userId FK
        string ip
        string kind "login | logout"
        datetime occurredAt
    }
    EmailVerification {
        uuid id PK
        string email
        string purpose
        string codeHash
        int attempts
        datetime expiresAt
        datetime consumedAt
        datetime createdAt
    }
    RefreshToken {
        uuid id PK
        uuid userId FK
        string tokenHash UK
        datetime expiresAt
        datetime createdAt
    }

    %% =====================================================================
    %% ACADEMIC STRUCTURE
    %% =====================================================================
    SchoolYear ||--o{ Term : "contains (3)"
    SchoolYear ||--o{ Section : "offers"
    SchoolYear ||--o{ StudentRoster : "covers"
    SchoolYear ||--o{ ScheduleConfig : "presets"
    SchoolYear ||--o{ NoClassDay : "has"

    Term ||--o{ StudentRoster : "enlisted in"
    Term ||--o{ TermRosterConfirmation : "confirmed in"
    Term ||--o{ TeacherSubjectAssignment : "scheduled in"
    Term ||--o{ SectionTimetableEntry : "in"
    Term ||--o{ TeacherTermGrant : "grants"
    Term ||--o{ GradeComponent : "held in"
    Term ||--o{ FinalGrade : "computed per"
    Term ||--o{ AttendanceRecord : "dated in"
    Term ||--o{ GradeFlag : "in"
    Term ||--o{ AnecdotalRecord : "filed in"
    Term ||--o{ Referral : "filed in"
    Term ||--o{ Intervention : "opened in"
    Term ||--o{ HealthRecord : "in"
    Term ||--o{ HomeVisitationRecord : "in"
    Term ||--o{ AdmLearnerProfile : "opened in"
    Term ||--o{ RiskSnapshot : "per term"
    Term ||--o{ ReportSnapshot : "requested per"
    Term ||--o{ AdvisoryModule : "scoped to"
    Term ||--o{ SelfReflection : "in"

    User |o--o{ Section : "advises (adviserId)"
    User ||--o{ TeacherSubjectAssignment : "teaches"
    User ||--o{ TermRosterConfirmation : "confirms"
    User |o--o{ SectionTimetableEntry : "submits / reviews"
    TeacherName ||--o{ SectionTimetableEntry : "taught by"
    TeacherName ||--o{ TeacherTermGrant : "named in"
    User ||--o{ TeacherTermGrant : "verified for"
    User ||--o{ AdviserArchivedStudent : "hides advisee"

    Section ||--o{ StudentProfile : "enrolls"
    Section ||--o{ StudentRoster : "enlists"
    Section ||--o{ TeacherSubjectAssignment : "has"
    Section ||--o{ SectionTimetableEntry : "scheduled via"
    Section ||--o{ Assessment : "taken by"
    Section ||--o{ AttendanceRecord : "taken for"
    Section ||--o{ GradeFlag : "in"
    Section ||--o{ AnecdotalRecord : "in"
    Section ||--o{ AdvisoryModule : "releases"
    Section ||--o{ AdviserSf10AccessRequest : "for section"

    Subject ||--o{ TeacherSubjectAssignment : "assigned in"
    Subject ||--o{ SectionTimetableEntry : "in"
    Subject ||--o{ GradeComponent : "weighted by"
    Subject ||--o{ FinalGrade : "summarised in"
    Subject ||--o{ AttendanceRecord : "records"
    Subject ||--o{ GradeFlag : "in"
    Subject |o--o{ AdvisoryModule : "tagged with"

    SchoolYear {
        uuid id PK
        string name
        datetime startDate
        datetime endDate
        boolean isActive
        string createdBy
        datetime createdAt
        boolean scheduleSharedAcrossTerms
    }
    Term {
        uuid id PK
        uuid schoolYearId FK
        int termNumber
        datetime startDate
        datetime endDate
    }
    Section {
        uuid id PK
        string name
        string gradeLevel "enum GradeLevel"
        uuid schoolYearId FK
        uuid adviserId FK
        string adviserLabel
        string adviserCode UK
    }
    StudentRoster {
        uuid id PK
        string lrn
        string fullName
        string gradeLevel "enum GradeLevel"
        uuid sectionId FK
        uuid schoolYearId FK
        string mascot
        string learnerType "regular | transferee"
        int riskCount
        string riskLevel "enum RiskLevel"
        boolean academicFlag
        boolean attendanceFlag
        boolean behavioralFlag
        datetime createdAt
        uuid enlistedTermId FK
        string linkCode UK
        datetime linkCodeIssuedAt
        datetime linkCodeRevokedAt
    }
    TermRosterConfirmation {
        uuid id PK
        uuid userId FK
        uuid termId FK
        string kind "roster | classes"
        string rosterFingerprint
        boolean sameAsPrevious
        datetime acknowledgedAt
    }
    Subject {
        uuid id PK
        string name
        string code
        string gradeLevel "enum GradeLevel"
        string category "CORE | APPLIED | SPECIALIZED"
    }
    TeacherSubjectAssignment {
        uuid id PK
        uuid teacherId FK
        uuid subjectId FK
        uuid sectionId FK
        uuid termId FK
    }
    ScheduleConfig {
        uuid id PK
        uuid schoolYearId FK
        string name
        boolean isActive
        string startTime
        int periodMins
        int lunchAfter
        int lunchMins
        boolean recessAmOn
        int recessAmAfter
        int recessAmMins
        boolean recessPmOn
        int recessPmAfter
        int recessPmMins
    }
    SectionTimetableEntry {
        uuid id PK
        uuid sectionId FK
        uuid subjectId FK
        uuid termId FK
        int day
        int period
        uuid teacherNameId FK
        string status "DRAFT | SUBMITTED | APPROVED"
        uuid submittedBy FK
        datetime submittedAt
        uuid reviewedBy FK
        datetime reviewedAt
        string reviewNote
    }
    TeacherName {
        uuid id PK
        string name UK
        string code UK
        uuid userId FK
        datetime attendanceVerifiedAt
    }
    TeacherTermGrant {
        uuid id PK
        uuid userId FK
        uuid termId FK
        string via
        uuid teacherNameId FK
        datetime attendanceVerifiedAt
        datetime createdAt
    }
    AdviserArchivedStudent {
        uuid id PK
        uuid teacherId FK
        uuid studentId "XOR rosterId (raw, no FK)"
        uuid rosterId "XOR studentId (raw, no FK)"
        datetime createdAt
    }
    NoClassDay {
        uuid id PK
        datetime date UK
        string scope "whole_day | am | pm"
        string reason
        uuid schoolYearId FK
        string createdBy
        datetime createdAt
        datetime updatedAt
    }

    %% =====================================================================
    %% GRADING & ATTENDANCE
    %% =====================================================================
    GradeComponent ||--o{ Assessment : "contains"
    Section |o--o{ Assessment : "scoped to"
    Assessment ||--o{ StudentGrade : "scores"
    StudentProfile |o--o{ StudentGrade : "receives"
    StudentRoster |o--o{ StudentGrade : "receives"

    StudentProfile |o--o{ FinalGrade : "gets"
    StudentRoster |o--o{ FinalGrade : "gets"

    StudentProfile |o--o{ AttendanceRecord : "attends"
    StudentRoster |o--o{ AttendanceRecord : "attends"
    TeacherSubjectAssignment ||--o{ AttendanceRecord : "taken under"

    StudentProfile ||--o{ GradeFlag : "flagged"
    User ||--o{ GradeFlag : "raises / owns / resolves"

    GradeComponent {
        uuid id PK
        uuid subjectId FK
        uuid termId FK
        string componentType "enum ComponentType"
        int weightPercentage
    }
    Assessment {
        uuid id PK
        uuid gradeComponentId FK
        uuid sectionId FK
        string title
        float maxScore
        datetime dateGiven
        string audience "regular | adm"
        string createdBy
        datetime createdAt
    }
    StudentGrade {
        uuid id PK
        uuid assessmentId FK
        uuid studentId FK "XOR rosterId"
        uuid rosterId FK "XOR studentId"
        float rawScore
        float percentageScore
    }
    FinalGrade {
        uuid id PK
        uuid studentId FK "XOR rosterId"
        uuid rosterId FK "XOR studentId"
        uuid subjectId FK
        uuid termId FK
        float computedAverage
        float transmutedGrade
        string remarks
        string lockStatus "unlocked | locked"
        string lockedBy
        datetime lockedAt
        string adviserApprovedBy
        datetime adviserApprovedAt
        string finalizedBy
        datetime finalizedAt
    }
    GradeFlag {
        uuid id PK
        uuid studentId FK
        uuid subjectId FK
        uuid sectionId FK
        uuid termId FK
        string reason "enum GradeFlagReason"
        string note
        string status "enum GradeFlagStatus"
        uuid raisedBy FK
        uuid ownerId FK
        uuid resolvedBy FK
        datetime resolvedAt
        string resolutionNote
        datetime escalatedAt
        datetime createdAt
        datetime updatedAt
    }
    AttendanceRecord {
        uuid id PK
        uuid studentId FK "XOR rosterId"
        uuid rosterId FK "XOR studentId"
        uuid sectionId FK
        datetime date
        string session "AM | PM (legacy)"
        string status "enum AttendanceStatus"
        string recordedBy
        uuid termId FK
        uuid subjectId FK
        uuid assignmentId FK
        int slot
    }
    AttendanceRecordLegacy {
        uuid id PK
        uuid studentId "raw, no FK"
        uuid rosterId "raw, no FK"
        uuid sectionId
        datetime date
        string session "AM | PM"
        string status "enum AttendanceStatus"
        string recordedBy
        uuid termId
        datetime archivedAt
    }

    %% =====================================================================
    %% STUDENT WELFARE: ANECDOTAL -> REFERRAL -> SESSIONS / INTERVENTIONS
    %% =====================================================================
    User ||--o{ AnecdotalFolder : "owns"
    User ||--o{ AnecdotalRecord : "observes"
    User ||--o{ AnecdotalRecordFollowup : "writes"
    StudentProfile |o--o{ AnecdotalRecord : "about"
    StudentRoster |o--o{ AnecdotalRecord : "about"
    AnecdotalFolder ||--o{ AnecdotalRecord : "groups"
    AnecdotalRecord ||--o{ AnecdotalRecordFollowup : "followed by"
    AnecdotalRecord ||--o{ Referral : "spawns"

    User ||--o{ Referral : "referred by"
    StudentProfile |o--o{ Referral : "about"
    StudentRoster |o--o{ Referral : "about"
    Referral ||--o{ CounselingSession : "has sessions"
    Referral ||--o{ HealthRecord : "clinic record"
    Referral ||--o{ HomeVisitationRecord : "home visit"
    Referral ||--o{ AdmLearnerProfile : "ADM case"
    Referral ||--o{ AdmParentMeeting : "meetings"

    Intervention ||--o{ CounselingSession : "has sessions"
    StudentProfile |o--o{ Intervention : "for (XOR roster)"
    StudentRoster |o--o{ Intervention : "for (XOR student)"
    User ||--o{ Intervention : "assigned to"
    User ||--o{ CounselingSession : "created by"
    User ||--o{ ClinicSessionAttachment : "uploaded by"
    CounselingSession ||--o{ ClinicSessionAttachment : "evidence"

    User ||--o{ HealthRecord : "recorded by"
    User ||--o{ HomeVisitationRecord : "certified by"

    AnecdotalFolder {
        uuid id PK
        uuid ownerId FK
        string name
        datetime createdAt
    }
    AnecdotalRecord {
        uuid id PK
        uuid studentId FK "XOR rosterId"
        uuid rosterId FK "XOR studentId"
        uuid observerId FK
        uuid sectionId FK
        datetime observationDatetime
        string descriptionOfIncident
        string descriptionOfLocation
        string notesRecommendationsActions
        string classPerformance
        string attendanceSummary
        string attachmentUrl
        uuid termId FK
        string category "enum AnecdotalCategory"
        string confidentialityLevel "enum Confidentiality"
        uuid folderId FK
        string signedBy
        datetime signedAt
        string signatureImageUrl
        datetime deletedAt "soft delete"
        string deletedBy
    }
    AnecdotalRecordFollowup {
        uuid id PK
        uuid anecdotalRecordId FK
        uuid followupBy FK
        datetime followupDate
        string notes
    }
    Referral {
        uuid id PK
        uuid anecdotalRecordId FK
        string referredToRole "enum ReferralTarget"
        uuid referredBy FK
        string reason
        string consultReviewer
        datetime consultReviewedAt
        boolean referralFormReady
        string status "enum ReferralStatus"
        string notes
        string escalationReason
        datetime followUpDate
        string escalatedTo
        string priority
        string intakeNotes
        datetime acceptedAt
        string resolutionSummary
        datetime resolvedAt
        uuid studentId FK "XOR rosterId"
        uuid rosterId FK "XOR studentId"
        uuid termId FK
    }
    CounselingSession {
        uuid id PK
        uuid referralId FK "XOR interventionId"
        uuid interventionId FK "XOR referralId"
        string sessionType "individual | parent_conference | group | home_visit"
        datetime scheduledAt
        string venue
        string status "scheduled | completed | cancelled"
        string sessionNotes
        string outcome
        string cancelReason
        uuid createdBy FK
        datetime createdAt
        datetime completedAt
    }
    ClinicSessionAttachment {
        uuid id PK
        uuid sessionId FK
        string fileUrl
        string fileName
        string mimeType
        int fileSize
        uuid uploadedBy FK
        datetime uploadedAt
    }
    Intervention {
        uuid id PK
        uuid studentId FK "XOR rosterId"
        uuid rosterId FK "XOR studentId"
        string riskLevelAtFlag "enum RiskLevel"
        string recommendedAction
        uuid assignedTo FK
        datetime assignedAt
        string approvalStatus "enum ApprovalStatus"
        string outcomeStatus "enum OutcomeStatus"
        string outcomeNotes
        string priority
        string intakeNotes
        uuid termId FK
    }
    HealthRecord {
        uuid id PK
        uuid studentId FK
        uuid referralId FK
        datetime visitDatetime
        string complaint
        string diagnosis
        string treatmentGiven
        uuid recordedBy FK
        uuid termId FK
        string confidentialityLevel "enum Confidentiality"
    }
    HomeVisitationRecord {
        uuid id PK
        uuid studentId FK
        uuid referralId FK
        string personVisited
        string homeCondition
        string familyCondition
        string agreements
        string parentSignature
        string studentSignature
        uuid certificationBy FK
        uuid termId FK
        string confidentialityLevel "enum Confidentiality"
    }

    %% =====================================================================
    %% ADM CASE FLOW
    %% =====================================================================
    StudentProfile ||--o{ AdmLearnerProfile : "for"
    User ||--o{ AdmLearnerProfile : "prepared by"
    User |o--o{ AdmLearnerProfile : "approved by (principal)"
    AdmLearnerProfile ||--o{ AdmParentMeeting : "has"
    AdmLearnerProfile ||--o{ AdmModule : "releases"
    AdmLearnerProfile ||--o{ AdmDevice : "issues"
    AdmLearnerProfile ||--o{ AdmForm : "collects"
    User ||--o{ AdmParentMeeting : "recorded by"
    AdmParentMeeting ||--o{ AdmMeetingInvitee : "invites"
    User ||--o{ AdmMeetingInvitee : "invited user"
    AdmParentMeeting ||--o{ AdmMeetingAttachment : "minutes files"
    User ||--o{ AdmMeetingAttachment : "uploaded by"
    User ||--o{ AdmModule : "recorded by"
    User ||--o{ AdmDevice : "issued by"
    User ||--o{ AdmForm : "uploaded by"

    AdmLearnerProfile {
        uuid id PK
        uuid studentId FK
        uuid referralId FK
        datetime createdAt
        string eligibilityStatus "enum AdmEligibility"
        string stage "enum AdmStage"
        uuid preparedBy FK
        uuid approvedBy FK
        datetime approvedAt
        datetime returnedAt
        string returnReason
        json certificationDetails
        uuid termId FK
        string confidentialityLevel "enum Confidentiality"
    }
    AdmParentMeeting {
        uuid id PK
        uuid admLearnerProfileId FK "XOR referralId"
        uuid referralId FK "XOR profile"
        uuid recordedBy FK
        datetime meetingDatetime
        string venue "school | home"
        boolean attended
        datetime parentConfirmedAt
        string minutesOfMeeting
        string attendanceLogbookRef
        json attendees
    }
    AdmMeetingInvitee {
        uuid id PK
        uuid meetingId FK
        uuid userId FK
        datetime invitedAt
    }
    AdmMeetingAttachment {
        uuid id PK
        uuid meetingId FK
        string fileUrl
        string fileName
        string mimeType
        int fileSize
        uuid uploadedBy FK
        datetime uploadedAt
    }
    AdmModule {
        uuid id PK
        uuid admLearnerProfileId FK
        string moduleName
        datetime releaseDate
        datetime dueDate
        boolean submitted
        datetime submissionDate
        string submissionUrl
        string studentSubmissionUrl
        string remarks
        uuid recordedBy FK
        datetime createdAt
        datetime updatedAt
    }
    AdmDevice {
        uuid id PK
        uuid admLearnerProfileId FK
        string deviceType
        string deviceSerial
        uuid issuedBy FK
        datetime issuedDate
        datetime returnedDate
        string conditionNotes
    }
    AdmForm {
        uuid id PK
        uuid admLearnerProfileId FK
        string formType "enum AdmFormType"
        string title
        string fileUrl
        string status "pending | submitted | verified"
        uuid uploadedBy FK
        datetime uploadedAt
        string notes
    }

    %% =====================================================================
    %% ADVISORY MODULES, SELF-REFLECTION & RISK
    %% =====================================================================
    User ||--o{ AdvisoryModule : "creates"
    AdvisoryModule ||--o{ AdvisoryModuleSubmission : "submissions"
    StudentProfile |o--o{ AdvisoryModuleSubmission : "submits"
    StudentRoster |o--o{ AdvisoryModuleSubmission : "submits"
    User ||--o{ AdvisoryModuleSubmission : "records"
    StudentProfile ||--o{ SelfReflection : "writes"

    StudentProfile |o--o{ RiskSnapshot : "snapshot"
    StudentRoster |o--o{ RiskSnapshot : "snapshot"

    AdvisoryModule {
        uuid id PK
        uuid sectionId FK
        uuid termId FK
        string kind "general | adm"
        string moduleName
        uuid subjectId FK
        string moduleUrl
        string description
        datetime releaseDate
        datetime dueDate
        uuid createdBy FK
        datetime createdAt
        datetime updatedAt
    }
    AdvisoryModuleSubmission {
        uuid id PK
        uuid moduleId FK
        uuid studentId FK "XOR rosterId"
        uuid rosterId FK "XOR studentId"
        string submissionUrl
        string submissionKind "link | file | physical"
        string fileUrl
        string fileName
        string fileMimeType
        int fileSize
        boolean submitted
        datetime submittedAt
        string remarks
        uuid recordedBy FK
        datetime createdAt
        datetime updatedAt
    }
    SelfReflection {
        uuid id PK
        uuid studentId FK
        uuid termId FK
        uuid sectionId "raw, no relation field"
        string submissionKind "link | file | physical"
        string submissionUrl
        string fileUrl
        string fileName
        string fileMimeType
        int fileSize
        string remarks
        datetime submittedAt
        datetime createdAt
        datetime updatedAt
    }
    RiskSnapshot {
        uuid id PK
        uuid studentId FK "XOR rosterId"
        uuid rosterId FK "XOR studentId"
        string riskLevel "enum RiskLevel"
        string riskLevelRaw "enum RiskLevel"
        string riskLevelFinal "enum RiskLevel"
        boolean academicFlag
        boolean attendanceFlag
        boolean behavioralFlag
        boolean academicFlagRaw
        boolean attendanceFlagRaw
        boolean behavioralFlagRaw
        int riskCount
        datetime snapshotDate
        uuid termId FK
    }

    %% =====================================================================
    %% RECORDS, REPORTS & ACCESS (SF10, audit, snapshots)
    %% =====================================================================
    Sf10Record ||--o{ Sf10RecordVersion : "versions"
    Sf10Record ||--o{ Sf10Submission : "adviser submissions"
    User |o--o{ Sf10Record : "verified / validated by"
    User ||--o{ Sf10RecordVersion : "changed by"
    User ||--o{ Sf10Submission : "adviser"
    User |o--o{ Sf10Submission : "reviewer"
    User ||--o{ AdviserSf10AccessRequest : "adviser"
    User |o--o{ AdviserSf10AccessRequest : "decided by"

    Sf10Record {
        uuid id PK
        string lrn "business key, not a FK"
        string learnerName
        string gradeLevel "enum GradeLevel"
        string desk "record_keeper | registrar"
        string source "upload | ocr | generated | autofill"
        string status "attach → verified → validated → released"
        string uploadedFileUrl
        json ocrExtractedData
        uuid verifiedBy FK
        datetime verifiedAt
        uuid validatedBy FK
        datetime validatedAt
        datetime releasedAt
        datetime archivedAt
        datetime uploadedAt
        datetime updatedAt
        int currentVersion
    }
    Sf10RecordVersion {
        uuid id PK
        uuid sf10RecordId FK
        int versionNumber
        json dataSnapshot
        uuid changedBy FK
        string changeReason
        datetime changedAt
    }
    Sf10Submission {
        uuid id PK
        uuid recordId FK
        int versionNumber
        string lrn
        string learnerName
        string gradeLevel "enum GradeLevel"
        string desk "record_keeper | registrar"
        uuid sectionId
        string sectionName
        int termNumber
        string schoolYearName
        uuid adviserId FK
        string fileUrl
        json extraction
        string status "pending | approved | rejected"
        string note
        uuid reviewedBy FK
        datetime reviewedAt
        datetime createdAt
        datetime updatedAt
    }
    AdviserSf10AccessRequest {
        uuid id PK
        uuid adviserId FK
        uuid sectionId FK
        string gradeLevel "enum GradeLevel"
        string reason
        string_list requestedLrns
        datetime checkedAt
        string checkedBy
        json checkSummary
        string_list reportedMissingLrns
        json reportedLrnAt
        string_list approvedLrns
        json approvedLrnAt
        string status "enum AccessRequestStatus"
        uuid decidedBy FK
        datetime decidedAt
        string decisionReason
        datetime requestedAt
        datetime createdAt
    }
    AuditLog {
        uuid id PK
        uuid userId FK
        string actionType "enum ActionType"
        string sourceTable
        string sourceId
        string reason
        json oldValue
        json newValue
        datetime createdAt
    }
    ReportSnapshot {
        uuid id PK
        string reportType "trends | intervention_success | heat_map | honor_roll"
        string scope "school | grade | section"
        string scopeId
        uuid termId FK
        json payload
        datetime generatedAt
    }

    %% =====================================================================
    %% SYSTEM / NOTIFICATIONS
    %% =====================================================================
    Notification {
        uuid id PK
        uuid userId FK
        string type
        string sourceTable
        string sourceId
        string_list channel
        string message
        boolean isRead
        datetime createdAt
    }
    DeviceToken {
        uuid id PK
        uuid userId FK
        string token UK "FCM registration token"
        string platform "android | ios | web"
        datetime createdAt
        datetime lastSeenAt
    }
```

## 3.1 ERD 1 — Identity & Academic Core [https://mermaid.live/edit#pako:eNq1WNtu4zYQ_RVCTy2QbONc7NRvWkfOuuvYgaQA3cKAwYhjmV2KFEjK2TTJvxeSLFsXyla6aZ4ics5w5syFHL9YgSBgDS2QNxSHEkcLueAIIfTgOS56fT09Fa_I8x9unJm_vHfn48nUQUO0sNZYoV-UTghw_evCMsHubdeIirFsB3m-PR6bTsKrVQlS052BX4rVwt7pZPY1U8Eo_6724Lo_HdBAkBa5hp2W0Zf5fLr85thuocF33LsMEgiuMeUK_XJRMtqA8JyRP5nPMpBYrUCWzdzuFaKGKACXgrHjGHfu-Y67hTCqtDpsVRMWiE3FuMzVY6cAQZRXWdvHOqXLHn1x3KX38PkPZ-Qvbc-b3M7unJmf6dCAgzWULc3lOsKxUjTkJRMM_BxRscYtHh_BqWANJGEG92su3Lr2jbMcze_u57MC_AQ0XKfUPT6bDzeB1sCqjtaFtljb8xzP2xla5OkeVxKoRTfTuHVPSDheT02ghADoxgTdpk5HZAub48nMnpbtTKIIS6pqOVDmsg4JRBQnKfkxyKMO1sEh6KOutWNanLJ935nd2LORs3Sd0dy9KfgQkrRkpxlCsD5cDGaYxt-Bo5U4TocZj7UGTo7y0gHc1uPyz6U_uXN8-_PUWToz3_1WK8QNxa2N5JCGtsTpiin3u3Kzx2RDVT2fTc0xPTTNl23FbkDSFQVSjYipN9WAocS8nJ7ls_JmMZ7at3ly4dQ09BsST_x4mdfAK4bDEEgr2TXxA_l4QLLZDhtiFT9fiq_0L0koQZSg-6_lVaUl5SGCCFOGHkxbMVbqSUjyBau1YVsKBtnNl0TIFQz21paElMY6UYXYgwLpZStG4VXC2AxHYNjKGnegZ0n0CBItLNvxTs-v-qe3ozsEPJDPsS7H4K0thk1iEgVykpJzMjaRwCQ3sxNKTGAKG2CFd7e7lap32TEKAk0FnxC0P-at5XX3biMxIRKUMuyIIEhinJ5soKb88nz3mQRiLHUEXJvCTkOOdSJhEuEQHiRrc7ny-OyQtdlq_qCuULnnOX-iNzaLpAWWsaHWNG4yUnoZdq8gXsvY9N7RNII096W-wdq8C5zU9x6FYIA5osoONN1Aw8CsDXRlSQVrIdg3wLJBBuUaaZBRXk4_b_xbvaN9gI3Zfn5ryLZocnOz6Faaby0XdPfIM8nf18U-oGd0pq6YSHyQkbnrFBfVf0_1XXMmP-dtoQdrCIV8NuR96_jRNdPy4aqFK5U8_g1BW0c5FAXdym59IOlcEodsaRxXiUIUCw5c-8_x7mIelRerpKdNIJ-97kEGwDUOmwVdGo-6OpCFfXfu-zjduqKpZpWMWjGBNYrwDy8dxYwtKf3nlm7AVJI4IRR4ANkgESYMS_SKMIkONIN8YunqM1YKlIo63UpoYf05d5EUSqf5aKj7YqumKSdB4qcKCTvLy5PW_5dsH-1OMYDaG5ClBNwLaIm5ilKRrHuY2rAIvnvFOzPh6ScQ9Iryfwwxbs5enfl6Vy_o2F8-gsxKGRx9h9vZmIl5APXXeP0mb8x7H8LU-9MubVYEP9eXYpBUkKP--jQCjR9Zu7uGIbKrp4lqu1YOdet0PjdfGdlk15nmlufuR19rlSc0VoJXrvQxw6GbLXcYAneIRjCsEyuUlFhDLRM4sSKQEU4_rZdUYGHpNUSwsLIfd2CFE6YX1oKnsBjzv4SICqQUSbi2hivMFJxYSZwWxfb3_p0IcAJyJBKurWHvPFNhDV-sH9awNxh86p9d9_pXZ_3B5fVl_8R6toanF72LT4Pe4GJw8fvZ9eCsd_52Yv2THdr7dHl2cdnrD67Or3tX55f9_tu_oLVkYQ](https://mermaid.live/edit#pako:eNq1WNtu4zYQ_RVCTy2QbONc7NRvWkfOuuvYgaQA3cKAwYhjmV2KFEjK2TTJvxeSLFsXyla6aZ4ics5w5syFHL9YgSBgDS2QNxSHEkcLueAIIfTgOS56fT09Fa_I8x9unJm_vHfn48nUQUO0sNZYoV-UTghw_evCMsHubdeIirFsB3m-PR6bTsKrVQlS052BX4rVwt7pZPY1U8Eo_6724Lo_HdBAkBa5hp2W0Zf5fLr85thuocF33LsMEgiuMeUK_XJRMtqA8JyRP5nPMpBYrUCWzdzuFaKGKACXgrHjGHfu-Y67hTCqtDpsVRMWiE3FuMzVY6cAQZRXWdvHOqXLHn1x3KX38PkPZ-Qvbc-b3M7unJmf6dCAgzWULc3lOsKxUjTkJRMM_BxRscYtHh_BqWANJGEG92su3Lr2jbMcze_u57MC_AQ0XKfUPT6bDzeB1sCqjtaFtljb8xzP2xla5OkeVxKoRTfTuHVPSDheT02ghADoxgTdpk5HZAub48nMnpbtTKIIS6pqOVDmsg4JRBQnKfkxyKMO1sEh6KOutWNanLJ935nd2LORs3Sd0dy9KfgQkrRkpxlCsD5cDGaYxt-Bo5U4TocZj7UGTo7y0gHc1uPyz6U_uXN8-_PUWToz3_1WK8QNxa2N5JCGtsTpiin3u3Kzx2RDVT2fTc0xPTTNl23FbkDSFQVSjYipN9WAocS8nJ7ls_JmMZ7at3ly4dQ09BsST_x4mdfAK4bDEEgr2TXxA_l4QLLZDhtiFT9fiq_0L0koQZSg-6_lVaUl5SGCCFOGHkxbMVbqSUjyBau1YVsKBtnNl0TIFQz21paElMY6UYXYgwLpZStG4VXC2AxHYNjKGnegZ0n0CBItLNvxTs-v-qe3ozsEPJDPsS7H4K0thk1iEgVykpJzMjaRwCQ3sxNKTGAKG2CFd7e7lap32TEKAk0FnxC0P-at5XX3biMxIRKUMuyIIEhinJ5soKb88nz3mQRiLHUEXJvCTkOOdSJhEuEQHiRrc7ny-OyQtdlq_qCuULnnOX-iNzaLpAWWsaHWNG4yUnoZdq8gXsvY9N7RNII096W-wdq8C5zU9x6FYIA5osoONN1Aw8CsDXRlSQVrIdg3wLJBBuUaaZBRXk4_b_xbvaN9gI3Zfn5ryLZocnOz6Faaby0XdPfIM8nf18U-oGd0pq6YSHyQkbnrFBfVf0_1XXMmP-dtoQdrCIV8NuR96_jRNdPy4aqFK5U8_g1BW0c5FAXdym59IOlcEodsaRxXiUIUCw5c-8_x7mIelRerpKdNIJ-97kEGwDUOmwVdGo-6OpCFfXfu-zjduqKpZpWMWjGBNYrwDy8dxYwtKf3nlm7AVJI4IRR4ANkgESYMS_SKMIkONIN8YunqM1YKlIo63UpoYf05d5EUSqf5aKj7YqumKSdB4qcKCTvLy5PW_5dsH-1OMYDaG5ClBNwLaIm5ilKRrHuY2rAIvnvFOzPh6ScQ9Iryfwwxbs5enfl6Vy_o2F8-gsxKGRx9h9vZmIl5APXXeP0mb8x7H8LU-9MubVYEP9eXYpBUkKP--jQCjR9Zu7uGIbKrp4lqu1YOdet0PjdfGdlk15nmlufuR19rlSc0VoJXrvQxw6GbLXcYAneIRjCsEyuUlFhDLRM4sSKQEU4_rZdUYGHpNUSwsLIfd2CFE6YX1oKnsBjzv4SICqQUSbi2hivMFJxYSZwWxfb3_p0IcAJyJBKurWHvPFNhDV-sH9awNxh86p9d9_pXZ_3B5fVl_8R6toanF72LT4Pe4GJw8fvZ9eCsd_52Yv2THdr7dHl2cdnrD67Or3tX55f9_tu_oLVkYQ)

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

[https://mermaid.live/edit#pako:eNrNWW1P6zYU_itWPm0S94oCl7J-y9r0Et02QUlg01SpcpPT1ppjR7ZTxij_fXKahDR1SkFoG5_APs_xeX8Jz1bME7AGFogRwSuB05mYMYQQsj1nOPIjezIPnKEfjNAL__Jlu0X3oROgAZpZfCFBbCBBi6eZdRTFtyiM7keOF83vAn_sTpyCAV7wXJ0ODfwwKp8-BbndotAZRq7vFRDC3qaPnGBaEC8JhQQdhWy3hXCBM3aCwJ4UMJnhRyZNoLE_GTnBDvR8yEyDV4LnmXzrxUOw5j3xf7u_20nOKeWPDadU7GpB224UsAQhWm7coz7NfV2Qbre1RTpi_pq0NMLQv_dCZ-J63-ehE4aVk9dYIglSEt50Qxt869iT6LZp-5gSRmIkIOYiOQL0p878wQ3dyNZx1eSw5imgDZFEdcPt0XQ-cezAc4I9Q9qjKYqxhOPIOzvQ5pw6TuR63wtgCqAIW8l9T7te5AQPjleE_hH_Lbl4ffEYqOHB45imD3kGrOVE0xt1GGIpyUojFO9AvNf1FRMDoJ0DsQCsWilggFUSTFzPHVanczuK7OHt1PGighdsSAIsbnizm74tR55RjhND9ppCpypyb7n2CPaYt47AankzARlu144u4J63s0zwXe9AP2WCsJhkmP58nMnxZFhjeTJ86o_uS1MJoIAlnI4dOQ_ucIclUubvQI790toxpxRi1UK2dGqKuzuau96DGznl22xDFLybRStYU8JyBRLpittKm3ZclcwCN_wxDz37Lrz1dzwkw5lc80bhaxWOdyCLgOykz0AgBSJt5Ua7UT5XN_onz0mCSILufhycSpUnwJSboPEPNLN-9wMkuFQg3EYPqKmrKzQ-5FSOQh23EmJFODNfan3MN0tOEwPLBCtQJIXyUaxZj8qzJp1UgrAVSkDGgmSayl-6LNbFSRnodPXFKhfgpngF94Ia30yAgoLEVtp7fKnKg1dzvXTOPqd6hT8yg9allAy_KvnSFQCvE9Gpb2IGccIVpkExAZj9UTaJX586ROPqULS6kX-WJOVj1dAW8YBT0F2H5SkKilNMIyxWoEwxXMIOdPjkfDAGdRVoCqtctkUOi9P9Z0pAzJnMqQpgQ-ARhDEuBUhONzowD1xg6OOnOkOUwpmVJEzppGfduf1GxJTjSvSUgVEpGa8hyWlTK5MdazK0RTFPsyJD9e-YxUAptJxXs69pTUbrHFlOLq475cyGqeacLsvodtQqQY0bz1QE9kbFf78DdJfxarCNeEcqE_nnBDZAbTWmeIVm1oQ_oi2a8gQEVoC26Jas1sbU2I1RVfZUOWXvnRqBPFcxT2Ef5zcPjTC9IKUpsAQSu-hpB27Y360-J9GaXnpXqVkSlhT70YGU5kXuvxK3TsligezIdwEpFn8e6mIaOj8S_-_Usjvgq6XA3GSqyb-zKCq8qhuanaSh_tsYjEDJiiwIJeqpFf9J6rzedVQ_ASoXrMPWMWfLYlAiWLMo0rPiPty_M40-h5P4ye0_SSeABQNxJ7iudR9xze4zhsHEtfLlhwPT2LjgnAJmCCtV5LnBOuXS4C-nOzZGA7R3llMtUIp2ygDYTA5O4agYH-hgXZJ8pIPty7TbPj89Jjq8XnmN6yHBw2Z3y3yREqWM_i7uim7epVG5E3-yRsV63alPAhsSQ3t42rsMQRBsXmR2vHUCGBUqVvVPVufNkOEi1eo0yti4PDLWv-4haTcaHi4jewv1_2RGak9Bp80_dZWKcQIpifXk1F3F9CDcRbGANd4QLjBtU7zO4eVnir1osc6slSCJNVAihzMrBZFi_af1rAlmllpDCjNLf7ZIYIlzqvcxpmEZZn9wnlZIwfPV2hosMZVwZuWZfrb8V0xNoiuxGPKcKWvQuyhYWINn6y9r0Ov3v16f3_Suv51f969urq7PrCdr8OWyd_m13-tf9i9_Ob_pn_cuXs6sv4tHe1-vzi-vetf9bxc3vW8XV9fXL_8A2Gv57A](https://mermaid.live/edit#pako:eNrNWW1P6zYU_itWPm0S94oCl7J-y9r0Et02QUlg01SpcpPT1ppjR7ZTxij_fXKahDR1SkFoG5_APs_xeX8Jz1bME7AGFogRwSuB05mYMYQQsj1nOPIjezIPnKEfjNAL__Jlu0X3oROgAZpZfCFBbCBBi6eZdRTFtyiM7keOF83vAn_sTpyCAV7wXJ0ODfwwKp8-BbndotAZRq7vFRDC3qaPnGBaEC8JhQQdhWy3hXCBM3aCwJ4UMJnhRyZNoLE_GTnBDvR8yEyDV4LnmXzrxUOw5j3xf7u_20nOKeWPDadU7GpB224UsAQhWm7coz7NfV2Qbre1RTpi_pq0NMLQv_dCZ-J63-ehE4aVk9dYIglSEt50Qxt869iT6LZp-5gSRmIkIOYiOQL0p878wQ3dyNZx1eSw5imgDZFEdcPt0XQ-cezAc4I9Q9qjKYqxhOPIOzvQ5pw6TuR63wtgCqAIW8l9T7te5AQPjleE_hH_Lbl4ffEYqOHB45imD3kGrOVE0xt1GGIpyUojFO9AvNf1FRMDoJ0DsQCsWilggFUSTFzPHVanczuK7OHt1PGighdsSAIsbnizm74tR55RjhND9ppCpypyb7n2CPaYt47AankzARlu144u4J63s0zwXe9AP2WCsJhkmP58nMnxZFhjeTJ86o_uS1MJoIAlnI4dOQ_ucIclUubvQI790toxpxRi1UK2dGqKuzuau96DGznl22xDFLybRStYU8JyBRLpittKm3ZclcwCN_wxDz37Lrz1dzwkw5lc80bhaxWOdyCLgOykz0AgBSJt5Ua7UT5XN_onz0mCSILufhycSpUnwJSboPEPNLN-9wMkuFQg3EYPqKmrKzQ-5FSOQh23EmJFODNfan3MN0tOEwPLBCtQJIXyUaxZj8qzJp1UgrAVSkDGgmSayl-6LNbFSRnodPXFKhfgpngF94Ia30yAgoLEVtp7fKnKg1dzvXTOPqd6hT8yg9allAy_KvnSFQCvE9Gpb2IGccIVpkExAZj9UTaJX586ROPqULS6kX-WJOVj1dAW8YBT0F2H5SkKilNMIyxWoEwxXMIOdPjkfDAGdRVoCqtctkUOi9P9Z0pAzJnMqQpgQ-ARhDEuBUhONzowD1xg6OOnOkOUwpmVJEzppGfduf1GxJTjSvSUgVEpGa8hyWlTK5MdazK0RTFPsyJD9e-YxUAptJxXs69pTUbrHFlOLq475cyGqeacLsvodtQqQY0bz1QE9kbFf78DdJfxarCNeEcqE_nnBDZAbTWmeIVm1oQ_oi2a8gQEVoC26Jas1sbU2I1RVfZUOWXvnRqBPFcxT2Ef5zcPjTC9IKUpsAQSu-hpB27Y360-J9GaXnpXqVkSlhT70YGU5kXuvxK3TsligezIdwEpFn8e6mIaOj8S_-_Usjvgq6XA3GSqyb-zKCq8qhuanaSh_tsYjEDJiiwIJeqpFf9J6rzedVQ_ASoXrMPWMWfLYlAiWLMo0rPiPty_M40-h5P4ye0_SSeABQNxJ7iudR9xze4zhsHEtfLlhwPT2LjgnAJmCCtV5LnBOuXS4C-nOzZGA7R3llMtUIp2ygDYTA5O4agYH-hgXZJ8pIPty7TbPj89Jjq8XnmN6yHBw2Z3y3yREqWM_i7uim7epVG5E3-yRsV63alPAhsSQ3t42rsMQRBsXmR2vHUCGBUqVvVPVufNkOEi1eo0yti4PDLWv-4haTcaHi4jewv1_2RGak9Bp80_dZWKcQIpifXk1F3F9CDcRbGANd4QLjBtU7zO4eVnir1osc6slSCJNVAihzMrBZFi_af1rAlmllpDCjNLf7ZIYIlzqvcxpmEZZn9wnlZIwfPV2hosMZVwZuWZfrb8V0xNoiuxGPKcKWvQuyhYWINn6y9r0Ov3v16f3_Suv51f969urq7PrCdr8OWyd_m13-tf9i9_Ob_pn_cuXs6sv4tHe1-vzi-vetf9bxc3vW8XV9fXL_8A2Gv57A)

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

[https://mermaid.live/edit#pako:eNqtWN1y6jYQfhWNrtqZ5JyQ5EDKHQfMCROCUxsyk45nPMJaQMWWXEkmh4bc9gH6iH2Sjn9wDMiE04YrrP39dle7a7_gQFDAbQyyx8hcksiTHkcIIbffuPAdq2s7PbTZnJ-Ll-qR_2g57sAeoTby8AqkYoIrD78n7E6-3g_cUpDQFVMgkUqmEVNHdLyK83OxQRPXcrYW2YwBRZ_RioSMEg0UTdd7whVrqYJNRUFh-bhA1aKEFYPnqkSn9zhwLcfPJDvdruW6vmP9OrHc8fvmThB2re54G6iZkEhBoJngp-uouk8hYLQSoxJ2YaRIUqbSdp78e7s3GVoF8hCIgkpmxpZzf0xCBSIGirR4E8kcOSISSCC6amOfySy7X1DmQhpPetZo7D84dn_wY6r0-2pca9j3Has_rKTrWTJdFzATP-O7WalGa2SPB_1Bt1MySwiArarqq-w963HQtfyxfWdt2edMaZAK_RSJKQsBxYla_FyTmklvMPaH9rdMNAY5EzKqsTS0vw1GvvVojcZ5wNicK8S4mdux-o7l3lYcW4iQKqTgIF3dW9se-k9WpxIDvzvsuK7f6zzlsuS4gNu9tbKkdu1Rf5CjCQSfsXki9zrFrpMPtjP23VHnwb21x0X8_khAaaB7F6fSnV62h-kvSRhFjKKHu-qp0pLxOQolRx6eJopxUAotYY1-4kIjgvp3lZRUJYBIDnJEIjBQ55JQGMIKQuRh4EmEvpUnRnUU1DKvISGpvwSIQaINyotEEmkUUproRKVtTGsSLNA_f_2Nyg6cPZQ9OH0qGgY16xKJDAB5OIlDQSjaIBGkHsyBg8xUbBBJtJix0IwglwPaZyFMZGgKylaVgYVxjYJESuD6MZ9aVWqKQbMIEJHBgq2AdvSW_GpIfDkETyiA7DQP-4Ci_t2-U8UMHSXRFOSHw_5dCY4UJ7FaCH3gVt586de1GWylMf5PoBmtmIVmYjFm6df1HnWnFA2EWQ1o-K4lyQfnPrhj8_NUoEfBFBPbTCwm8nGg21vdCQJQyslbkZvHwHA5_JApjcqONZRc1TGROJZidZxHQiykBnqfjlQ-r7K-1s3pUwN3NDYaZGSmlKVqjtqScYo8nF-FMG0lNDJ2kUjQJISarpoTK9VUh_a_XI1ceU3B6IQC1wfE_ZqIgdP0YJNvzjpvm4GI4hB0XeMtV6O7PEgh40u0yS4O2qB4sVYsIOaeu3e53trD3i5zcvJrcL6T_LqaMSI8ymACs7NonYokMV3-wpxex1A7AcdkGtZTByb3I1CKzHeEpkKEQDhiygFikgkWhPNsO2D8nMQx-pytf29ZLuHvLI4fAl8sgaPJHfJwv3tfrhhpBnOasdTikOh06Uy3DU6lYGllM6HQBj3D1OD328r6EU7no2K8juGt9W5PjuwzP5LNbCyJkD6SMIEDAofnHUKJs7pufwTSpfmOsNhURUyvTcci4Voebg27u_6H1dItUQvjtgbfYyZBdbSRKmEllsZVbue14uTeFSyECJ-AHDpbmkz_GFBIIMqwh-y_rHyAJ1kpUbJ2FyQGQ352X3NO3-qKxeJg_NY37syTmKzT7dUYq2KiV9KDz_BcMorbWiZwhiOQEUkf8UvK4GG9gAg8nH_WmJEk1B72eCoWE_6bENFWUopkvsDtGQkVnOEkTm0WX7lKFuAUZDctZNxuXGYqcPsFf8ftRqv1qXlx02h-uWi2rm-um2d4jdvnV42rT61G66p19cvFTeuicfl6hv_MjDY-XV9cXTearS-XN40vl9fN5uu_Vur4pg](https://mermaid.live/edit#pako:eNqtWN1y6jYQfhWNrtqZ5JyQ5EDKHQfMCROCUxsyk45nPMJaQMWWXEkmh4bc9gH6iH2Sjn9wDMiE04YrrP39dle7a7_gQFDAbQyyx8hcksiTHkcIIbffuPAdq2s7PbTZnJ-Ll-qR_2g57sAeoTby8AqkYoIrD78n7E6-3g_cUpDQFVMgkUqmEVNHdLyK83OxQRPXcrYW2YwBRZ_RioSMEg0UTdd7whVrqYJNRUFh-bhA1aKEFYPnqkSn9zhwLcfPJDvdruW6vmP9OrHc8fvmThB2re54G6iZkEhBoJngp-uouk8hYLQSoxJ2YaRIUqbSdp78e7s3GVoF8hCIgkpmxpZzf0xCBSIGirR4E8kcOSISSCC6amOfySy7X1DmQhpPetZo7D84dn_wY6r0-2pca9j3Has_rKTrWTJdFzATP-O7WalGa2SPB_1Bt1MySwiArarqq-w963HQtfyxfWdt2edMaZAK_RSJKQsBxYla_FyTmklvMPaH9rdMNAY5EzKqsTS0vw1GvvVojcZ5wNicK8S4mdux-o7l3lYcW4iQKqTgIF3dW9se-k9WpxIDvzvsuK7f6zzlsuS4gNu9tbKkdu1Rf5CjCQSfsXki9zrFrpMPtjP23VHnwb21x0X8_khAaaB7F6fSnV62h-kvSRhFjKKHu-qp0pLxOQolRx6eJopxUAotYY1-4kIjgvp3lZRUJYBIDnJEIjBQ55JQGMIKQuRh4EmEvpUnRnUU1DKvISGpvwSIQaINyotEEmkUUproRKVtTGsSLNA_f_2Nyg6cPZQ9OH0qGgY16xKJDAB5OIlDQSjaIBGkHsyBg8xUbBBJtJix0IwglwPaZyFMZGgKylaVgYVxjYJESuD6MZ9aVWqKQbMIEJHBgq2AdvSW_GpIfDkETyiA7DQP-4Ci_t2-U8UMHSXRFOSHw_5dCY4UJ7FaCH3gVt586de1GWylMf5PoBmtmIVmYjFm6df1HnWnFA2EWQ1o-K4lyQfnPrhj8_NUoEfBFBPbTCwm8nGg21vdCQJQyslbkZvHwHA5_JApjcqONZRc1TGROJZidZxHQiykBnqfjlQ-r7K-1s3pUwN3NDYaZGSmlKVqjtqScYo8nF-FMG0lNDJ2kUjQJISarpoTK9VUh_a_XI1ceU3B6IQC1wfE_ZqIgdP0YJNvzjpvm4GI4hB0XeMtV6O7PEgh40u0yS4O2qB4sVYsIOaeu3e53trD3i5zcvJrcL6T_LqaMSI8ymACs7NonYokMV3-wpxex1A7AcdkGtZTByb3I1CKzHeEpkKEQDhiygFikgkWhPNsO2D8nMQx-pytf29ZLuHvLI4fAl8sgaPJHfJwv3tfrhhpBnOasdTikOh06Uy3DU6lYGllM6HQBj3D1OD328r6EU7no2K8juGt9W5PjuwzP5LNbCyJkD6SMIEDAofnHUKJs7pufwTSpfmOsNhURUyvTcci4Voebg27u_6H1dItUQvjtgbfYyZBdbSRKmEllsZVbue14uTeFSyECJ-AHDpbmkz_GFBIIMqwh-y_rHyAJ1kpUbJ2FyQGQ352X3NO3-qKxeJg_NY37syTmKzT7dUYq2KiV9KDz_BcMorbWiZwhiOQEUkf8UvK4GG9gAg8nH_WmJEk1B72eCoWE_6bENFWUopkvsDtGQkVnOEkTm0WX7lKFuAUZDctZNxuXGYqcPsFf8ftRqv1qXlx02h-uWi2rm-um2d4jdvnV42rT61G66p19cvFTeuicfl6hv_MjDY-XV9cXTearS-XN40vl9fN5uu_Vur4pg)

```mermaid
adviser
reviewer
adviser
for section
decided by
releases
scoped to
creates
submissions
submits
writes
in
receives
registers (mobile push)
performs
signs in
holds sessions
has
configured by
requested
SF10_RECORD
uuid
id
PK
string
lrn
business key (not a FK)
string
learnerName
string
gradeLevel
enum GradeLevel
string
desk
record_keeper | registrar
string
status
attach → verified → validated → released
string
source
upload | ocr | generated | autofill
string
uploadedFileUrl
string
generatedFileUrl
int
currentVersion
datetime
archivedAt
SF10_RECORD_VERSION
uuid
id
PK
uuid
recordId
FK
int
versionNumber
string
uploadedFileUrl
string
generatedFileUrl
json
snapshot
uuid
createdBy
SF10_SUBMISSION
uuid
id
PK
uuid
recordId
FK
uuid
adviserId
FK
uuid
reviewedBy
FK
string
status
string
fileUrl
json
extractionerDiagram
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

### 3.4 Remaining tables not drawn in the split views (§3.1–3.3)

These tables are drawn in the full ERD (§3.0) but omitted from the three domain views to keep them readable.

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

[https://mermaid.live/edit#pako:eNqNVF1vm0AQ_Cure2oVJzK2Ay5vDkGtlcSkMamaCsm6wmJouFtydyihdv57BflylUtTnmD3ZmZ3Z48NSylD5jNUxyVfKy4SlUgAgGW4XM6jxWoZz-IQttv9_e0W4vDibLUMovMQfEiYQoHiJyqdsLdhtIGvl-HF1SqYBV_CVbiIL6569C1XQsOHz2EMKU8L_PgOy3EUXJ6Fi_gVUY_WkJcVvldJdBkfRd9X0XkPvGmwQQ2U51UpEW5Vad5lOA6_zYNwFUcn4WJ1GgWz08dRrEttUGnISUHd6OKBx861eQp3jzaqlGtoNKp5ZkkoqtAS5mmKWsd0jRISpjFtFII2pPgaX3rY5cFcoS4CousS_wG5f3rZcdtWsE4LouoKub1sg0q8JJ5JX--Cjbu39ATbfrI3DWoDNTcF7MFNg6r9u79fmiQo1DVJjUeUtbvJjBs0pcAHymxmLGp0K1FBwjoLYK8fOOz1DVimYl1Dq6GqskQrSnl1zk3xX0U-q74srk2K6nkGCSszFDUZlGkL19hat0CnVPfu77jnP3rF3ppNv2WWpEBTkM18lFlNpTSvbKp5WxHP7M0r5MbaveXS2caQp-KtSuuKm5yUsApXXJslotxRZgO2VmXGfKMaHDCBSvDuk226AwkzBQpMWHf1M8x5U5mEJbKD1Vz-IBJPSEXNumB-ziuNA9bUnejjr_b5CMoMVUCNNMx3Rj0F8zfsjvmO5x24w6njHg5dbzKduAPWMn9_7IwPPMcbe-NPw6k3dEb3A_a7F3UOJsPxxHG9w9HUORxNXPf-DwYw1XY](https://mermaid.live/edit#pako:eNqNVF1vm0AQ_Cure2oVJzK2Ay5vDkGtlcSkMamaCsm6wmJouFtydyihdv57BflylUtTnmD3ZmZ3Z48NSylD5jNUxyVfKy4SlUgAgGW4XM6jxWoZz-IQttv9_e0W4vDibLUMovMQfEiYQoHiJyqdsLdhtIGvl-HF1SqYBV_CVbiIL6569C1XQsOHz2EMKU8L_PgOy3EUXJ6Fi_gVUY_WkJcVvldJdBkfRd9X0XkPvGmwQQ2U51UpEW5Vad5lOA6_zYNwFUcn4WJ1GgWz08dRrEttUGnISUHd6OKBx861eQp3jzaqlGtoNKp5ZkkoqtAS5mmKWsd0jRISpjFtFII2pPgaX3rY5cFcoS4CousS_wG5f3rZcdtWsE4LouoKub1sg0q8JJ5JX--Cjbu39ATbfrI3DWoDNTcF7MFNg6r9u79fmiQo1DVJjUeUtbvJjBs0pcAHymxmLGp0K1FBwjoLYK8fOOz1DVimYl1Dq6GqskQrSnl1zk3xX0U-q74srk2K6nkGCSszFDUZlGkL19hat0CnVPfu77jnP3rF3ppNv2WWpEBTkM18lFlNpTSvbKp5WxHP7M0r5MbaveXS2caQp-KtSuuKm5yUsApXXJslotxRZgO2VmXGfKMaHDCBSvDuk226AwkzBQpMWHf1M8x5U5mEJbKD1Vz-IBJPSEXNumB-ziuNA9bUnejjr_b5CMoMVUCNNMx3Rj0F8zfsjvmO5x24w6njHg5dbzKduAPWMn9_7IwPPMcbe-NPw6k3dEb3A_a7F3UOJsPxxHG9w9HUORxNXPf-DwYw1XY)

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
