# Zentra Mobile — Adviser + Subject Teacher

Flutter app that reuses the **same Express + Prisma API** as the Next.js web app.
Mobile never queries Prisma/Postgres directly.

## Run

```bash
# backend must be running (default http://localhost:4000)
# Android emulator:
flutter run --dart-define=API_BASE_URL=http://10.0.2.2:4000
# Physical device (same WiFi):
flutter run --dart-define=API_BASE_URL=http://192.168.1.10:4000
```

`mobile/.env.example` is the preferred recipe once you also need Firebase and
Google auth:

```bash
cp .env.example .env   # fill API_BASE_URL + FIREBASE_* + SUPABASE_*
flutter run --dart-define-from-file=.env
```

A `--dart-define` flag still wins over the file, so
`flutter run --dart-define-from-file=.env --dart-define=API_BASE_URL=http://10.0.2.2:4000`
works on the emulator.

### Linux desktop device preview

`flutter run -d linux` opens the app inside the `device_preview` emulator: pick a
phone or tablet from the toolbar to see the app in that device's frame and
screen size. The preview is Linux-only and off in release builds; opt out with
`--dart-define=DEVICE_PREVIEW=false`.

### Google sign-in / sign-up

Students and guardians can sign in or request an account with Google. The app
uses the same Supabase Auth project and Google OAuth client as the web app; the
only extra setup is the mobile redirect URL:

1. Fill `SUPABASE_URL` and `SUPABASE_ANON_KEY` from the web project
   (`NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY`).
2. In the Supabase dashboard → Authentication → URL Configuration → Additional
   Redirect URLs, add exactly `msat-zentra://login-callback`.
3. Build with `--dart-define-from-file=.env` so the values are compiled in.

The app performs the PKCE round-trip itself (`/auth/v1/authorize` → system
browser → `msat-zentra://login-callback` → `/auth/v1/token`) and then posts the
Supabase access token to the existing `/api/mobile/auth/google/exchange` and
`/api/mobile/auth/google/complete` endpoints. No Google Cloud changes are
needed. Sign-up offers **Student** and **Parent/Guardian** only; students add
their LRN before the registrar reviews the account. Full setup and
troubleshooting: `docs/guides/google-sign-in.md`.

### Push notifications

FCM is wired end-to-end but stays inert until the `FIREBASE_*` values are
present. Setup, delivery flow and the tap-routing table live in
`docs/guides/push-notifications.md`. Backend readiness:

- boot log line `Push notifications enabled|disabled`
- `GET /health` → `{ "status": "ok", "push": true|false }`
- `POST /api/notifications/device-token` requires a real
  `FIREBASE_SERVICE_ACCOUNT_JSON` on the backend to deliver anything

## Structure

- `lib/core/config.dart` — API base URL, Hive box names
- `lib/core/api_client.dart` — Dio port of `frontend/src/lib/api/client.ts` (Bearer + x-school-year-id/x-term-id, single-flight refresh). Refresh is cookie-based (`zentra.refresh`, httpOnly, `Path=/api/auth`): the client captures it from `Set-Cookie` on login/refresh and replays it as a `Cookie` header, since native has no cookie jar.
- `lib/core/session.dart` — login, school-years, term scope, overview role gate
- `lib/core/sync_outbox.dart` — Hive offline queue (PLAN.md O9: LWW + idempotent by opId)
- `lib/features/auth/` — login, Google sign-in/sign-up (student + guardian), term select, first-time claim/verify gate. The Google flow uses Supabase PKCE in the system browser and posts the verified token to `/api/mobile/auth/google/*`; see `docs/guides/google-sign-in.md`.
- `lib/features/adviser/` — advisory list (Name/LRN/Risk/Factor), student detail, per-subject attendance, section schedule
- `lib/features/teacher/` — my classes, gradebook workspace (components/assessments/scores), attendance
- `lib/features/bama/` — Chat with Bama guided wizard (port of `bama-flow.ts` + `useAnecdotalFlow.ts`), Hive draft resume
- `lib/features/referral/` — refer composer + timeline

## Backend contract (verified)

- `POST /api/auth/login {email,password,role:'staff'}` → concrete `adviser|subject_teacher`
- `GET /api/academics/school-years`, `GET /api/teacher/overview?scope=critical`
- `GET/POST /api/teacher/schedule/teachers/me|claim|verify-attendance|term-grant`
- Adviser: `GET /api/teacher/advisory/students`, `.../students/:id`, `GET /api/attendance/subjects`, `GET /api/teacher/advisory/attendance`, `POST /api/attendance/bulk`, `GET /api/teacher/schedule/my-slots`, `POST /api/anecdotal`, `POST /api/anecdotal/:id/refer`
- Teacher: `GET /api/teacher/grading/classes/:id`, `POST .../assessments`, `POST /api/grades/assessments/:id/score`

## Offline

Attendance bulk, grade scores, anecdotal filing queue in Hive `zentra.outbox` with `opId` when `connectivity_plus` reports no connection. Flush FIFO on reconnect. Server remains authority (LWW by `updated_at`).

## Small backend additions allowed (Phase 5, not yet implemented)

1. `POST /api/notifications/device-token` for FCM push
2. Idempotent `POST /api/sync` deduped by `opId`
3. Pagination on advisory/gradebook lists (currently full lists)
