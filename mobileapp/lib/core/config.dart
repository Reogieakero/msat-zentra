// Zentra mobile — environment / config.
// Mirrors frontend/.env (NEXT_PUBLIC_API_BASE_URL) + backend/.env (MOBILE_ORIGIN).
//
// The app never talks to Postgres/Prisma directly. All data goes through
// the Express API (backend/src/app.ts), which owns Prisma.

class AppConfig {
  /// Builds default to the deployed API
  /// (https://zentra-api-g286.onrender.com). Override for local work with
  /// `--dart-define=API_BASE_URL=http://10.0.2.2:4000` (Android emulator),
  /// `http://127.0.0.1:4000` (after `adb reverse tcp:4000 tcp:4000`), or your
  /// LAN IP for a physical device.
  static const apiBaseUrl = String.fromEnvironment(
    'API_BASE_URL',
    defaultValue: 'https://zentra-api-g286.onrender.com',
  );

  static const appScheme = 'msat-zentra';

  /// OAuth callback registered in the Supabase dashboard's redirect allow list
  /// (`msat-zentra://login-callback`). The path/host must match the Android
  /// intent filter and the iOS URL scheme.
  static const googleRedirectUri = '$appScheme://login-callback';

  /// Supabase Auth project shared with the web app. Both values are public
  /// client config (the web app bundles the same pair); the anon key is
  /// RLS-scoped, never the service-role key.
  ///
  /// Override at build time when needed:
  ///   --dart-define=SUPABASE_URL=... --dart-define=SUPABASE_ANON_KEY=...
  ///
  /// The defaults below keep Google sign-in working in builds that did not
  /// pass `--dart-define-from-file=.env` (which used to fail with "Google
  /// sign-in is not configured in this build").
  static const supabaseUrl = String.fromEnvironment(
    'SUPABASE_URL',
    defaultValue: 'https://fqqhezpdniohylybujhp.supabase.co',
  );
  static const supabaseAnonKey = String.fromEnvironment(
    'SUPABASE_ANON_KEY',
    defaultValue:
        'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImZxcWhlenBkbmlvaHlseWJ1amhwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTQ5Njc3MTQsImV4cCI6MjExMDU0MzcxNH0.sKIpQDDNcZVG37M4x3KiZXqneE22u-Z4sCeow_Kn_xk',
  );
  static const googleAuthConfigured =
      supabaseUrl != '' && supabaseAnonKey != '';

  /// Matches backend JWT TTLs (see backend/.env.example).
  static const accessTokenKey = 'zentra.access';
  static const refreshTokenKey = 'zentra.refresh';

  /// httpOnly cookie name set by the backend (`backend/src/lib/cookies.ts`).
  /// The native client can't rely on a cookie jar, so it captures this from
  /// the login/refresh `Set-Cookie` header and replays it as a Cookie header.
  static const refreshCookieName = 'zentra.refresh';
  static const termScopeBox = 'zentra.term';
  static const portalBox = 'zentra.portal';
  static const outboxBox = 'zentra.outbox';
  static const cacheBox = 'zentra.cache';
  static const bamaBox = 'zentra.bama';
  static const saveHistoryBox = 'zentra.save-history';

  /// Read-cache store (raw GET payloads). Separate from [cacheBox], which is
  /// the attendance draft box and must never be wiped by cache housekeeping.
  static const queryCacheBox = 'zentra.query';
  /// Bumped when the stored key/value shape changes. Version 2 bounds long
  /// keys to Hive's 255-byte limit (older boxes could be corrupted by a long
  /// attendance key) and drops every pre-fix payload on the next launch.
  static const queryCacheSchema = 2;

  /// Offline document store (generated PDFs) index. The files themselves live
  /// in `<app support>/zentra-docs`; this box only remembers when each one was
  /// fetched. Gated by the same kill switch as the read cache.
  static const documentCacheBox = 'zentra.documents';
  static const documentCacheSchema = 1;

  /// Compile-time kill switch: `--dart-define=ZENTRA_QUERY_CACHE=false`.
  static const queryCacheEnabled = bool.fromEnvironment(
    'ZENTRA_QUERY_CACHE',
    defaultValue: true,
  );
}
