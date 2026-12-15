// Zentra mobile — environment / config.
// Mirrors frontend/.env (NEXT_PUBLIC_API_BASE_URL) + backend/.env (MOBILE_ORIGIN).
//
// The app never talks to Postgres/Prisma directly. All data goes through
// the Express API (backend/src/app.ts), which owns Prisma.

class AppConfig {
  /// Pass with `--dart-define=API_BASE_URL=http://10.0.2.2:4000`
  /// (Android emulator) or your LAN IP for physical devices.
  /// Falls back to localhost for desktop/web debugging.
  static const apiBaseUrl = String.fromEnvironment(
    'API_BASE_URL',
    defaultValue: 'http://localhost:4000',
  );

  static const appScheme = 'msat-zentra';

  /// OAuth callback registered in the Supabase dashboard's redirect allow list
  /// (`msat-zentra://login-callback`). The path/host must match the Android
  /// intent filter and the iOS URL scheme.
  static const googleRedirectUri = '$appScheme://login-callback';

  /// Supabase Auth project shared with the web app. These are public client
  /// values (the web bundles equivalents), injected at build time:
  ///   --dart-define=SUPABASE_URL=... --dart-define=SUPABASE_ANON_KEY=...
  static const supabaseUrl = String.fromEnvironment(
    'SUPABASE_URL',
    defaultValue: '',
  );
  static const supabaseAnonKey = String.fromEnvironment(
    'SUPABASE_ANON_KEY',
    defaultValue: '',
  );
  static const googleAuthConfigured =
      supabaseUrl != '' && supabaseAnonKey != '';

  /// Web OAuth client ID (the one already configured in the Supabase Google
  /// provider). Android's Credential Manager needs it as `serverClientId`, and
  /// the ID token it returns is audienced to this client. Empty keeps the
  /// browser PKCE flow. See docs/guides/google-sign-in.md.
  static const googleWebClientId = String.fromEnvironment(
    'GOOGLE_WEB_CLIENT_ID',
    defaultValue: '',
  );

  /// iOS OAuth client ID, only needed for the iOS native flow. Android ignores
  /// it. The reversed client ID must also be a URL scheme in Info.plist.
  static const googleIosClientId = String.fromEnvironment(
    'GOOGLE_IOS_CLIENT_ID',
    defaultValue: '',
  );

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
