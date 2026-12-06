// Zentra mobile — auth + term session stores (Riverpod).
// Mirrors frontend TermContext + useSession: login -> pick SY/term -> gate.

import 'dart:async';
import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:hive_flutter/hive_flutter.dart';

import 'api_client.dart';
import 'config.dart';
import 'push_service.dart';
import 'cache/cache_warmup.dart';
import 'cache/document_cache.dart';
import 'cache/query_cache.dart';
import '../shared/models.dart';
import '../shared/user_messages.dart';

class AuthState {
  final bool loading;
  final String?
  role; // adviser | subject_teacher | adm_coordinator | student | parent
  final String? portal; // staff | student | parent
  final String? error;
  final bool loggedIn;
  const AuthState({
    this.loading = false,
    this.role,
    this.portal,
    this.error,
    this.loggedIn = false,
  });
}

// These are the roles with mobile workspaces. Do not route other staff roles
// into the teacher desk merely because they authenticated successfully.
String? mobilePortalForRole(String? role) => switch (role) {
  'student' => 'student',
  'parent' => 'parent',
  'adviser' || 'subject_teacher' || 'adm_coordinator' => 'staff',
  _ => null,
};

String mobileLoginDestination(String? role) => switch (role) {
  'student' => '/student/overview',
  'parent' => '/parent/overview',
  'adm_coordinator' => '/coordinator/overview',
  'adviser' || 'subject_teacher' => '/term',
  _ => '/login',
};

// Only a local routing hint. API authorization always verifies the JWT server-side.
String? sessionRoleHint(String? cached, String? token) {
  if (cached != null && cached.isNotEmpty) return cached;
  return _claim(token, 'role');
}

/// The account id embedded in the access token. The read cache scopes every
/// key by it, so it is persisted in Hive at sign-in/restore (the token itself
/// lives in secure storage and can only be read asynchronously).
String? sessionSubject(String? token) => _claim(token, 'sub');

String? _claim(String? token, String name) {
  try {
    final parts = token?.split('.') ?? [];
    if (parts.length != 3) return null;
    final claims = jsonDecode(
      utf8.decode(base64Url.decode(base64Url.normalize(parts[1]))),
    );
    if (claims is! Map) return null;
    final value = claims[name]?.toString();
    return value == null || value.isEmpty ? null : value;
  } catch (_) {
    return null;
  }
}

/// Account hand-off points clear every read store: cached JSON payloads and
/// saved PDFs must never survive into another account's session.
void purgeReadStores() {
  QueryCache.active?.purgeAll();
  final documents = DocumentCache.active;
  if (documents != null) unawaited(documents.purgeAll());
}

final authProvider = StateNotifierProvider<AuthNotifier, AuthState>((ref) {
  return AuthNotifier(ref.watch(apiClientProvider));
});

class AuthNotifier extends StateNotifier<AuthState> {
  final ApiClient api;
  int _sessionRevision = 0;
  int get sessionRevision => _sessionRevision;
  AuthNotifier(this.api) : super(const AuthState()) {
    _restore();
  }

  Future<void> _restore() async {
    final revision = _sessionRevision;
    try {
      // `accessToken()` already treats a broken secure-storage read as "no
      // session"; this outer guard also covers a closed/unreadable Hive box so
      // a restore failure can never leave the app without a route.
      final token = await api.accessToken();
      if (token == null || revision != _sessionRevision || !mounted) return;
      final box = Hive.box(AppConfig.portalBox);
      final role = sessionRoleHint(box.get('role') as String?, token);
      // Cache identity is best-effort; a Hive failure must not block a session
      // restore (the API still authorizes every request server-side).
      try {
        final userId = sessionSubject(token);
        if (role != null && box.get('role') != role) {
          // Keep the cache key (and the coordinator header check) in sync even
          // when an older install only stored the role inside the token.
          await box.put('role', role);
        }
        if (userId != null && box.get('userId') != userId) {
          await box.put('userId', userId);
          // A token minted for another account is an account hand-off.
          purgeReadStores();
        }
      } catch (_) {
        // The read cache simply stays scoped by the previous identity.
      }
      // Role is re-hydrated lazily via overview for staff; portal sessions
      // persist both values so cold-start redirects land in the right shell.
      if (!mounted || revision != _sessionRevision) return;
      state = AuthState(
        loggedIn: true,
        portal:
            mobilePortalForRole(role) ??
            box.get('portal') as String? ??
            'staff',
        role: role,
      );
    } catch (_) {
      // Fall back to the login screen instead of an unhandled async error.
      if (mounted && revision == _sessionRevision) state = const AuthState();
    }
  }

  Future<bool> login({required String email, required String password}) async {
    ++_sessionRevision;
    state = const AuthState(loading: true);
    try {
      // The authenticated server response, not a local role picker, determines
      // which workspace this account can open.
      final res = await api.dio.post(
        '/api/auth/login',
        data: {'email': email, 'password': password},
      );
      final data = res.data is Map ? res.data as Map : const {};
      // The backend only sets the refresh token as an httpOnly cookie, so fall
      // back to the Set-Cookie header when the body has no refreshToken.
      return await _adoptSession(
        access: data['accessToken']?.toString(),
        refresh:
            api.refreshCookieFrom(res) ?? data['refreshToken']?.toString(),
        role: data['role']?.toString(),
      );
    } on DioException catch (e) {
      try {
        api.throwApi(e);
      } on ApiException catch (ae) {
        state = AuthState(error: userMessage(ae));
      }
      return false;
    } catch (e) {
      state = AuthState(error: userMessage(e));
      return false;
    }
  }

  /// Completes a Google sign-in whose account was verified by the backend.
  /// Same persisted session/cache/push hand-off as a password sign-in.
  Future<bool> adoptGoogleSession({
    required String accessToken,
    required String role,
    String? refreshToken,
  }) async {
    ++_sessionRevision;
    state = const AuthState(loading: true);
    try {
      return await _adoptSession(
        access: accessToken,
        refresh: refreshToken,
        role: role,
      );
    } catch (e) {
      state = AuthState(error: userMessage(e));
      return false;
    }
  }

  Future<bool> _adoptSession({
    required String? access,
    required String? refresh,
    required String? role,
  }) async {
    if (access == null || access.isEmpty) {
      state = const AuthState(
        error: 'We couldn’t complete your sign-in. Please try again shortly.',
      );
      return false;
    }
    final portal = mobilePortalForRole(role);
    if (portal == null) {
      state = AuthState(
        error: role == null
            ? 'We couldn’t complete your sign-in. Please try again shortly.'
            : 'This account does not have a mobile workspace. Please use the web app.',
      );
      return false;
    }
    await api.saveSession(access: access, refresh: refresh);
    final box = Hive.box(AppConfig.portalBox);
    final userId = sessionSubject(access);
    if (userId != null) await box.put('userId', userId);
    await box.put('portal', portal);
    await box.put('role', role!);
    if (portal != 'staff') {
      // Staff term headers never apply to portals; clear stale scope.
      await Hive.box(AppConfig.termScopeBox).clear();
    }
    // A new sign-in never inherits the previous account's read cache.
    purgeReadStores();
    CacheWarmup.reset();
    state = AuthState(loggedIn: true, role: role, portal: portal);
    // Register this device for push notifications now that a session exists.
    // Force a re-send: signing in on a device that already held a token must
    // re-point that token to this account (multi-device / account switch).
    PushService.instance.register(force: true);
    return true;
  }

  Future<void> logout() async {
    ++_sessionRevision;
    // Stop pushes to this device before the access token is discarded.
    await PushService.instance.unregister();
    purgeReadStores();
    CacheWarmup.reset();
    await api.logout();
    await Hive.box(AppConfig.portalBox).clear();
    state = const AuthState();
  }

  void setRole(String role) {
    final portal = state.portal ?? 'staff';
    final box = Hive.box(AppConfig.portalBox);
    if (box.get('role') != role) box.put('role', role);
    // The overview restores the role on every refresh. Re-emitting an
    // identical state would make every authProvider watcher rebuild (and
    // refetch) on each poll for no reason.
    if (state.loggedIn && state.role == role && state.portal == portal) return;
    state = AuthState(loggedIn: true, role: role, portal: portal);
  }
}

// --- Term scope: persisted in Hive, sent as headers by ApiClient ---

final termProvider = StateNotifierProvider<TermNotifier, Term?>(
  (ref) => TermNotifier(),
);

class TermNotifier extends StateNotifier<Term?> {
  TermNotifier() : super(null) {
    final box = Hive.box(AppConfig.termScopeBox);
    final cached = box.get('scope');
    if (cached is Map) {
      state = Term.fromCache(Map<String, dynamic>.from(cached));
    }
  }

  Future<void> select(Term t) async {
    final box = Hive.box(AppConfig.termScopeBox);
    await box.put('schoolYearId', t.schoolYearId);
    await box.put('termId', t.id);
    await box.put('scope', t.toJson());
    state = t;
    // Keys are term-scoped, so the previous term's reads can never be hit
    // again. Drop them instead of letting them occupy the bounded box.
    QueryCache.active?.onTermChanged();
  }

  Future<void> clear() async {
    await Hive.box(AppConfig.termScopeBox).clear();
    state = null;
    purgeReadStores();
  }
}

final schoolYearsProvider = FutureProvider<List<SchoolYear>>((ref) async {
  final api = ref.watch(apiClientProvider);
  try {
    final res = await api.dio.get('/api/academics/school-years');
    final list =
        (res.data['schoolYears'] ?? res.data['school_years'] ?? []) as List;
    return [
      for (final s in list) SchoolYear.fromJson(s as Map<String, dynamic>),
    ];
  } on DioException catch (e) {
    throw api.toApiException(e);
  }
});

// Secondary overview: assessments + standings for the Gradebook dashboard.
// GET /api/teacher/overview?scope=secondary — mirrors web
// useTeacherOverviewSecondary (teacher/grading/page.tsx).
final overviewSecondaryProvider = FutureProvider<Map<String, dynamic>>((
  ref,
) async {
  final api = ref.watch(apiClientProvider);
  final term = ref.watch(termProvider);
  if (term == null) {
    throw ApiException('NO_TERM', 'Select a school year and term first.');
  }
  try {
    final res = await api.dio.get(
      '/api/teacher/overview',
      queryParameters: {'scope': 'secondary'},
    );
    return Map<String, dynamic>.from(res.data as Map);
  } on DioException catch (e) {
    throw api.toApiException(e);
  }
});

// Attention counts for the mobile overview header. Deliberately its own small
// scope: the secondary payload loads the whole gradebook (assessments + every
// score + finals) for one number, which made the overview the slowest screen.
// GET /api/teacher/overview?scope=attention
final overviewAttentionCountProvider = FutureProvider<Map<String, dynamic>>((
  ref,
) async {
  final api = ref.watch(apiClientProvider);
  final term = ref.watch(termProvider);
  if (term == null) {
    throw ApiException('NO_TERM', 'Select a school year and term first.');
  }
  try {
    final res = await api.dio.get(
      '/api/teacher/overview',
      queryParameters: {'scope': 'attention'},
    );
    return Map<String, dynamic>.from(res.data as Map);
  } on DioException catch (e) {
    throw api.toApiException(e);
  }
});

// Overview decides Adviser vs Subject Teacher home + first-time gates.
// GET /api/teacher/overview?scope=critical (light) — see teacher.routes.ts.
final overviewProvider = FutureProvider<Map<String, dynamic>>((ref) async {
  final session = ref.read(authProvider);
  final auth = ref.read(authProvider.notifier);
  final revision = auth.sessionRevision;
  if (session.role == 'adm_coordinator') {
    throw ApiException('FORBIDDEN', 'Use the ADM coordinator workspace.');
  }
  final api = ref.watch(apiClientProvider);
  final term = ref.watch(termProvider);
  if (term == null) {
    throw ApiException('NO_TERM', 'Select a school year and term first.');
  }
  try {
    final res = await api.dio.get(
      '/api/teacher/overview',
      queryParameters: {'scope': 'critical'},
    );
    final data = Map<String, dynamic>.from(res.data as Map);
    // Lazy role restoration is not an account hand-off; login/logout is.
    if (!identical(auth, ref.read(authProvider.notifier)) ||
        auth.sessionRevision != revision ||
        ref.read(authProvider).role == 'adm_coordinator') {
      throw ApiException(
        'SESSION_CHANGED',
        'Your session changed. Reopen the workspace.',
      );
    }
    final role = data['isAdviser'] == true ? 'adviser' : 'subject_teacher';
    ref.read(authProvider.notifier).setRole(role);
    return data;
  } on DioException catch (e) {
    throw api.toApiException(e);
  }
});
