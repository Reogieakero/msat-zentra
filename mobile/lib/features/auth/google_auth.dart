// Google sign-in/sign-up for the mobile app.
//
// Primary path (Android/iOS): the in-app Google account picker returns a
// Google ID token, which is swapped for a Supabase session at
// `/auth/v1/token?grant_type=id_token`, then for the app's own JWT. See
// `native_google_sign_in.dart`.
//
// Fallback path (web/desktop, no GOOGLE_WEB_CLIENT_ID, or a native client
// configuration error): the same Supabase OAuth round-trip the web uses, run
// from this client:
//
//   1. build the same Supabase `/auth/v1/authorize` URL with PKCE,
//   2. open it in the system browser,
//   3. receive the `msat-zentra://login-callback?code=…` deep link,
//   4. exchange the code for a Supabase access token with `/auth/v1/token`,
//   5. post that token to `/api/mobile/auth/google/exchange` (or `/complete`).
//
// The backend remains the authority: it verifies the Supabase token, decides
// whether the account is active/pending/needs a profile, and issues the app
// JWT. The Google OAuth client itself is the same one the web uses.

import 'dart:async';
import 'dart:convert';
import 'dart:math';

import 'package:app_links/app_links.dart';
import 'package:crypto/crypto.dart';
import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:hive_flutter/hive_flutter.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../core/api_client.dart';
import '../../core/config.dart';
import '../../shared/user_messages.dart';
import 'native_google_sign_in.dart';

enum GoogleAuthStatus { active, pending, needsProfile, noAccount, cancelled, error }

/// Normalized result of a Google round-trip. Only [active] carries app tokens.
class GoogleAuthResult {
  const GoogleAuthResult({
    required this.status,
    this.role,
    this.accessToken,
    this.refreshToken,
    this.portal,
    this.message,
  });

  const GoogleAuthResult.active({
    required String role,
    required String accessToken,
    String? refreshToken,
  }) : this(
         status: GoogleAuthStatus.active,
         role: role,
         accessToken: accessToken,
         refreshToken: refreshToken,
       );

  const GoogleAuthResult.pending()
    : this(status: GoogleAuthStatus.pending);

  const GoogleAuthResult.cancelled()
    : this(status: GoogleAuthStatus.cancelled);

  const GoogleAuthResult.failure(String message)
    : this(status: GoogleAuthStatus.error, message: message);

  final GoogleAuthStatus status;
  final String? role;
  final String? accessToken;
  final String? refreshToken;
  final String? portal;
  final String? message;

  bool get isActive => status == GoogleAuthStatus.active;
}

/// A user-facing Google auth failure (not a raw transport exception).
class GoogleAuthException implements Exception {
  const GoogleAuthException(this.message);
  final String message;

  @override
  String toString() => message;
}

/// The two Google flows the mobile app offers. Sign-in is role-agnostic (the
/// verified account decides); sign-up always creates a student or a guardian.
abstract class GoogleAuthService {
  bool get configured;

  /// Results of a completed round-trip. Pages listen while they are mounted.
  Stream<GoogleAuthResult> get results;

  /// A result may finish before a page subscribes (cold-start deep link), so the
  /// first page to mount consumes it once. Cleared by the next flow.
  GoogleAuthResult? consumeBufferedResult();

  Future<void> startSignIn();

  /// [portal] is `student` or `parent`.
  Future<void> startSignUp({required String portal});

  /// Second half of a student sign-up, proven by the Supabase token obtained
  /// during [startSignUp].
  Future<void> completeStudentSignup({
    required String lrn,
    String? contactNumber,
  });

  Future<void> cancel();
}

final appLinksProvider = Provider<AppLinks>((ref) => AppLinks());

/// Native picker implementation; tests override it with a fake.
final nativeGoogleSignInProvider = Provider<NativeGoogleSignIn>(
  (ref) => PluginGoogleSignIn(),
);

final googleAuthServiceProvider = Provider<GoogleAuthService>((ref) {
  final gateway = GoogleAuthGateway(
    ref.watch(apiClientProvider),
    linkStream: ref.watch(appLinksProvider).uriLinkStream,
    native: ref.watch(nativeGoogleSignInProvider),
  );
  ref.onDispose(() {
    unawaited(gateway.dispose());
  });
  return gateway;
});

class GoogleAuthGateway implements GoogleAuthService {
  GoogleAuthGateway(
    this._api, {
    required Stream<Uri> linkStream,
    Future<bool> Function(Uri url)? launch,
    Dio? supabaseDio,
    String? supabaseUrl,
    String? supabaseAnonKey,
    NativeGoogleSignIn? native,
  }) : _launch =
           launch ??
           ((url) => launchUrl(url, mode: LaunchMode.externalApplication)),
       _native = native ?? PluginGoogleSignIn(),
       _supabaseUrl = supabaseUrl ?? AppConfig.supabaseUrl,
       _supabaseAnonKey = supabaseAnonKey ?? AppConfig.supabaseAnonKey,
       _supabaseDio =
           supabaseDio ??
           Dio(
             BaseOptions(
               connectTimeout: const Duration(seconds: 15),
               receiveTimeout: const Duration(seconds: 20),
             ),
           ) {
    _linkSub = linkStream.listen(
      _onLink,
      onError: (Object _) {
        // A malformed platform event must not take the app's auth stream down.
      },
    );
  }

  static const _pendingKey = 'google.pending';
  static const _pendingTtl = Duration(minutes: 15);

  final ApiClient _api;
  final Future<bool> Function(Uri url) _launch;
  final NativeGoogleSignIn _native;
  final String _supabaseUrl;
  final String _supabaseAnonKey;
  final Dio _supabaseDio;

  final _results = StreamController<GoogleAuthResult>.broadcast();
  StreamSubscription<Uri>? _linkSub;
  GoogleAuthResult? _buffered;
  String? _supabaseAccessToken;
  bool _starting = false;
  int _flow = 0;
  Future<void>? _processing;

  @override
  bool get configured =>
      _supabaseUrl.trim().isNotEmpty && _supabaseAnonKey.trim().isNotEmpty;

  @override
  Stream<GoogleAuthResult> get results => _results.stream;

  @override
  GoogleAuthResult? consumeBufferedResult() {
    final result = _buffered;
    _buffered = null;
    return result;
  }

  @override
  Future<void> startSignIn() => _start(intent: 'login', portal: null);

  @override
  Future<void> startSignUp({required String portal}) {
    if (portal != 'student' && portal != 'parent') {
      throw const GoogleAuthException('Choose a student or parent account.');
    }
    return _start(intent: 'signup', portal: portal);
  }

  Future<void> _start({required String intent, required String? portal}) async {
    if (!configured) {
      throw const GoogleAuthException(
        'Google sign-in is not configured in this build. Use your email and password.',
      );
    }
    if (_starting) return;
    _starting = true;
    _buffered = null;
    final flow = ++_flow;
    try {
      if (_native.available) {
        await _startNative(intent: intent, portal: portal, flow: flow);
      } else {
        await _startBrowser(intent: intent, portal: portal);
      }
    } finally {
      _starting = false;
    }
  }

  /// In-app Google account picker → Supabase ID-token grant → app JWT.
  Future<void> _startNative({
    required String intent,
    required String? portal,
    required int flow,
  }) async {
    final NativeGoogleCredential credential;
    try {
      credential = await _native.authenticate();
    } on NativeGoogleSignInCancelled {
      if (flow == _flow) _emit(const GoogleAuthResult.cancelled());
      return;
    } on NativeGoogleSignInException catch (e) {
      if (flow != _flow) return;
      if (e.configurationError) {
        // The native OAuth client is missing or wrong for this build. Do not
        // strand the user: the browser PKCE flow still works.
        await _startBrowser(intent: intent, portal: portal);
        return;
      }
      _emit(GoogleAuthResult.failure(e.message));
      return;
    } catch (e) {
      if (flow == _flow) _emit(GoogleAuthResult.failure(userMessage(e)));
      return;
    }
    if (flow != _flow) return;

    try {
      final supabaseToken = await _exchangeIdTokenForSupabaseToken(credential);
      final result = await _exchangeWithBackend(
        supabaseToken,
        intent: intent,
        portal: portal,
      );
      if (flow != _flow) return;
      // A pending student still owes us the LRN; keep the Supabase token so
      // the complete step can prove ownership again.
      _supabaseAccessToken = result.status == GoogleAuthStatus.needsProfile
          ? supabaseToken
          : null;
      _emit(result);
    } catch (e) {
      if (flow != _flow) return;
      _supabaseAccessToken = null;
      _emit(GoogleAuthResult.failure(_messageFor(e)));
    }
  }

  /// Existing browser PKCE round-trip, kept as the fallback.
  Future<void> _startBrowser({
    required String intent,
    required String? portal,
  }) async {
    try {
      final verifier = generateCodeVerifier();
      await _savePending(
        _PendingOAuth(
          intent: intent,
          portal: portal,
          verifier: verifier,
          startedAt: DateTime.now(),
        ),
      );
      final url = buildGoogleAuthorizeUrl(
        supabaseUrl: _supabaseUrl,
        redirectUri: AppConfig.googleRedirectUri,
        codeVerifier: verifier,
      );
      final launched = await _launch(url);
      if (!launched) {
        await _clearPending();
        throw const GoogleAuthException(
          'Could not open the Google sign-in page. Please try again.',
        );
      }
    } catch (e) {
      if (e is! GoogleAuthException) {
        await _clearPending();
        throw GoogleAuthException(
          e is Exception ? userMessage(e) : 'Could not start Google sign-in.',
        );
      }
      rethrow;
    }
  }

  void _onLink(Uri uri) {
    if (uri.scheme != AppConfig.appScheme || uri.host != 'login-callback') {
      return;
    }
    _processing ??= _handleCallback(uri)
        .catchError((Object error) {
          _emit(GoogleAuthResult.failure(userMessage(error)));
        })
        .whenComplete(() {
          _processing = null;
        });
  }

  Future<void> _handleCallback(Uri uri) async {
    final pending = await _readPending();
    if (pending == null) return;

    final oauthErrorCode = uri.queryParameters['error'];
    final oauthError =
        uri.queryParameters['error_description'] ??
        oauthErrorCode;
    if (oauthError != null && oauthError.isNotEmpty) {
      await _clearPending();
      if (oauthErrorCode == 'access_denied' ||
          (oauthErrorCode == null && oauthError.contains('denied'))) {
        _emit(const GoogleAuthResult.cancelled());
      } else {
        _emit(
          const GoogleAuthResult.failure(
            'Google sign-in was not completed. Please try again.',
          ),
        );
      }
      return;
    }

    final code = uri.queryParameters['code'];
    if (code == null || code.isEmpty) return;

    try {
      final supabaseToken = await _exchangeCodeForSupabaseToken(
        code,
        pending.verifier,
      );
      final result = await _exchangeWithBackend(
        supabaseToken,
        intent: pending.intent,
        portal: pending.portal,
      );
      // A pending student still owes us the LRN; keep the Supabase token so
      // the complete step can prove ownership again.
      _supabaseAccessToken = result.status == GoogleAuthStatus.needsProfile
          ? supabaseToken
          : null;
      await _clearPending();
      _emit(result);
    } catch (e) {
      await _clearPending();
      _supabaseAccessToken = null;
      _emit(GoogleAuthResult.failure(_messageFor(e)));
    }
  }

  @override
  Future<void> completeStudentSignup({
    required String lrn,
    String? contactNumber,
  }) async {
    final token = _supabaseAccessToken;
    if (token == null) {
      throw const GoogleAuthException(
        'Your Google sign-up expired. Start again.',
      );
    }
    try {
      final data = <String, dynamic>{
        'supabaseAccessToken': token,
        'lrn': lrn.trim(),
      };
      if (contactNumber != null && contactNumber.trim().isNotEmpty) {
        data['contactNumber'] = contactNumber.trim();
      }
      await _api.dio.post(
        '/api/mobile/auth/google/complete',
        data: data,
      );
      _supabaseAccessToken = null;
    } on DioException catch (e) {
      throw GoogleAuthException(userMessage(e));
    }
  }

  @override
  Future<void> cancel() async {
    _flow++;
    await _clearPending();
    _supabaseAccessToken = null;
    _emit(const GoogleAuthResult.cancelled());
  }

  Future<String> _exchangeCodeForSupabaseToken(
    String code,
    String verifier,
  ) async {
    final base = _supabaseUrl.replaceAll(RegExp(r'/+$'), '');
    try {
      final res = await _supabaseDio.post(
        '$base/auth/v1/token',
        queryParameters: {'grant_type': 'pkce'},
        options: Options(
          headers: {
            'apikey': _supabaseAnonKey,
            'Authorization': 'Bearer $_supabaseAnonKey',
          },
        ),
        data: {'auth_code': code, 'code_verifier': verifier},
      );
      final token = res.data is Map ? res.data['access_token'] : null;
      if (token is! String || token.isEmpty) {
        throw const GoogleAuthException(
          'Google sign-in could not be completed. Please try again.',
        );
      }
      return token;
    } on DioException {
      throw const GoogleAuthException(
        'Google sign-in could not be completed. Please try again.',
      );
    }
  }

  Future<String> _exchangeIdTokenForSupabaseToken(
    NativeGoogleCredential credential,
  ) async {
    final base = _supabaseUrl.replaceAll(RegExp(r'/+$'), '');
    final accessToken = credential.accessToken;
    try {
      final res = await _supabaseDio.post(
        '$base/auth/v1/token',
        queryParameters: {'grant_type': 'id_token'},
        options: Options(
          headers: {
            'apikey': _supabaseAnonKey,
            'Authorization': 'Bearer $_supabaseAnonKey',
          },
        ),
        data: {
          'provider': 'google',
          'id_token': credential.idToken,
          if (accessToken != null && accessToken.isNotEmpty)
            'access_token': accessToken,
        },
      );
      final token = res.data is Map ? res.data['access_token'] : null;
      if (token is! String || token.isEmpty) {
        throw const GoogleAuthException(
          'Google sign-in could not be completed. Please try again.',
        );
      }
      return token;
    } on DioException {
      throw const GoogleAuthException(
        'Google sign-in could not be completed. Please try again.',
      );
    }
  }

  Future<GoogleAuthResult> _exchangeWithBackend(
    String supabaseAccessToken, {
    required String intent,
    required String? portal,
  }) async {
    try {
      final payload = <String, dynamic>{
        'supabaseAccessToken': supabaseAccessToken,
        'intent': intent,
      };
      if (portal != null) payload['role'] = portal;
      final res = await _api.dio.post(
        '/api/mobile/auth/google/exchange',
        data: payload,
      );
      final data = res.data is Map
          ? Map<String, dynamic>.from(res.data as Map)
          : const <String, dynamic>{};
      switch (data['status']) {
        case 'active':
          final access = data['accessToken']?.toString();
          final role = data['role']?.toString();
          if (access == null || access.isEmpty || role == null) {
            throw const GoogleAuthException(
              'We couldn’t complete your sign-in. Please try again shortly.',
            );
          }
          return GoogleAuthResult.active(
            role: role,
            accessToken: access,
            refreshToken: data['refreshToken']?.toString(),
          );
        case 'pending':
          return const GoogleAuthResult.pending();
        case 'needsProfile':
          return GoogleAuthResult(
            status: GoogleAuthStatus.needsProfile,
            role: data['role']?.toString(),
          );
        case 'noAccount':
          return GoogleAuthResult(
            status: GoogleAuthStatus.noAccount,
            portal: data['portal']?.toString(),
          );
        default:
          throw const GoogleAuthException(
            'We couldn’t complete your sign-in. Please try again shortly.',
          );
      }
    } on DioException catch (e) {
      throw GoogleAuthException(userMessage(e));
    }
  }

  void _emit(GoogleAuthResult result) {
    _buffered = result;
    if (!_results.isClosed) _results.add(result);
  }

  Future<_PendingOAuth?> _readPending() async {
    if (!Hive.isBoxOpen(AppConfig.portalBox)) return null;
    final raw = Hive.box(AppConfig.portalBox).get(_pendingKey);
    if (raw is! Map) return null;
    final verifier = raw['verifier']?.toString();
    final intent = raw['intent']?.toString();
    final startedAt = DateTime.tryParse(raw['startedAt']?.toString() ?? '');
    if (verifier == null || verifier.isEmpty || intent == null) return null;
    if (startedAt == null ||
        DateTime.now().difference(startedAt) > _pendingTtl) {
      await _clearPending();
      return null;
    }
    return _PendingOAuth(
      intent: intent,
      portal: raw['portal']?.toString(),
      verifier: verifier,
      startedAt: startedAt,
    );
  }

  Future<void> _savePending(_PendingOAuth pending) async {
    if (!Hive.isBoxOpen(AppConfig.portalBox)) return;
    await Hive.box(AppConfig.portalBox).put(_pendingKey, {
      'intent': pending.intent,
      if (pending.portal != null) 'portal': pending.portal,
      'verifier': pending.verifier,
      'startedAt': pending.startedAt.toIso8601String(),
    });
  }

  Future<void> _clearPending() async {
    if (!Hive.isBoxOpen(AppConfig.portalBox)) return;
    await Hive.box(AppConfig.portalBox).delete(_pendingKey);
  }

  String _messageFor(Object error) {
    if (error is GoogleAuthException) return error.message;
    return userMessage(error);
  }

  Future<void> dispose() async {
    await _linkSub?.cancel();
    _linkSub = null;
    await _results.close();
  }
}

class _PendingOAuth {
  const _PendingOAuth({
    required this.intent,
    required this.portal,
    required this.verifier,
    required this.startedAt,
  });

  final String intent;
  final String? portal;
  final String verifier;
  final DateTime startedAt;
}

// --- PKCE helpers (unit-tested) ---

/// A 43-character base64url verifier (32 random bytes), per RFC 7636.
String generateCodeVerifier() {
  final random = Random.secure();
  final bytes = List<int>.generate(32, (_) => random.nextInt(256));
  return base64UrlEncode(bytes).replaceAll('=', '');
}

/// S256 challenge: base64url(sha256(verifier)) without padding.
String codeChallengeFor(String verifier) {
  final digest = sha256.convert(utf8.encode(verifier));
  return base64UrlEncode(digest.bytes).replaceAll('=', '');
}

Uri buildGoogleAuthorizeUrl({
  required String supabaseUrl,
  required String redirectUri,
  required String codeVerifier,
}) {
  final base = supabaseUrl.replaceAll(RegExp(r'/+$'), '');
  return Uri.parse('$base/auth/v1/authorize').replace(
    queryParameters: {
      'provider': 'google',
      'redirect_to': redirectUri,
      'code_challenge': codeChallengeFor(codeVerifier),
      'code_challenge_method': 's256',
    },
  );
}
