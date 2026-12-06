// Zentra mobile — Dio API client.
// Direct Dart port of frontend/src/lib/api/client.ts:
// - baseURL from --dart-define API_BASE_URL
// - attaches Bearer + x-school-year-id / x-term-id on every request
// - single-flight refresh on 401 via POST /api/auth/refresh, else logout.

import 'dart:async';

import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:hive_flutter/hive_flutter.dart';

import 'config.dart';
import 'network_status.dart';
import 'save_history.dart';
import 'cache/cache_interceptor.dart';
import 'cache/query_cache.dart';
import '../shared/models.dart';

final apiClientProvider = Provider<ApiClient>((ref) => ApiClient());

class ApiClient {
  late final Dio dio;
  final _storage = const FlutterSecureStorage();
  Future<String?>? _refreshFlight;

  ApiClient() {
    dio = Dio(BaseOptions(
      baseUrl: AppConfig.apiBaseUrl,
      headers: {'Content-Type': 'application/json'},
      connectTimeout: const Duration(seconds: 20),
      // Render's free plan sleeps after ~15 min idle; a cold start can hold the
      // connection for 30-60s before the first byte, so keep this generous.
      receiveTimeout: const Duration(seconds: 60),
    ));
    // First in the chain: a cache hit is answered before the secure-storage
    // token read, and a miss continues into the auth interceptor.
    final cache = QueryCache.active;
    if (cache != null) {
      dio.interceptors.add(CacheInterceptor(cache, dio));
    }
    dio.interceptors.add(InterceptorsWrapper(
      onRequest: (opts, handler) async {
        // Secure-storage failures (a stale Keystore key after an app update is
        // the common one) must not abort the interceptor before it calls the
        // handler: that leaves the request pending forever, so a restored
        // session would sit on a blank screen instead of falling back to login.
        final token = await accessToken();
        final expectedOwner =
            opts.extra['saveOwner'] ?? Zone.current[#saveTaskOwner];
        if (expectedOwner != null && saveHistoryOwner(token) != expectedOwner) {
          return handler.reject(DioException(
            requestOptions: opts,
            type: DioExceptionType.cancel,
            message: 'The account changed. Review your changes before saving.',
          ));
        }
        if (token != null && token.isNotEmpty) {
          opts.headers['Authorization'] = 'Bearer $token';
        }
        final role = Hive.isBoxOpen(AppConfig.portalBox)
            ? Hive.box(AppConfig.portalBox).get('role') : null;
        if (opts.extra['outboxScope'] != true &&
            role != 'adm_coordinator' && Hive.isBoxOpen(AppConfig.termScopeBox)) {
          final box = Hive.box(AppConfig.termScopeBox);
          final sy = box.get('schoolYearId') as String?;
          final term = box.get('termId') as String?;
          final expectedScope = Zone.current[#saveTaskScope];
          if (expectedScope != null && '$sy:$term' != expectedScope) {
            return handler.reject(DioException(
              requestOptions: opts,
              type: DioExceptionType.cancel,
              message: 'The selected term changed. Review your changes before saving.',
            ));
          }
          if (sy != null) opts.headers['x-school-year-id'] = sy;
          if (term != null) opts.headers['x-term-id'] = term;
        }
        handler.next(opts);
      },
      onResponse: (res, handler) {
        // Any answered request proves the API is reachable. The offline gate
        // folds this in to clear itself as soon as traffic flows again.
        NetworkSignal.reportReachable();
        handler.next(res);
      },
      onError: (err, handler) async {
        final req = err.requestOptions;
        // The request died on the wire (dead Wi-Fi, no data, captive portal):
        // show the offline screen now instead of waiting for the next probe.
        if (networkStatusForDioError(err) == NetworkStatus.offline) {
          NetworkSignal.reportFailure();
        }
        if (err.response?.statusCode == 401 && req.extra['retry'] != true) {
          req.extra['retry'] = true;
          try {
            final token = await (_refreshFlight ??= _refresh());
            _refreshFlight = null;
            if (token != null) {
              req.headers['Authorization'] = 'Bearer $token';
              // The retry must test the fresh token against the server, not a
              // cached payload from before the refresh.
              req.extra[CacheInterceptor.bypassKey] = true;
              final res = await dio.fetch(req);
              return handler.resolve(res);
            }
          } catch (_) {
            _refreshFlight = null;
          }
          await logout();
        }
        handler.next(err);
      },
    ));
  }

  /// Reads the refresh token out of a `Set-Cookie` header.
  ///
  /// The backend sends the refresh token as an httpOnly cookie and never in
  /// the JSON body, so the native client has to capture it here and replay it
  /// manually on `/api/auth/refresh`.
  String? refreshCookieFrom(Response res) {
    final headers = res.headers.map['set-cookie'];
    if (headers == null) return null;
    for (final header in headers) {
      for (final part in header.split(';')) {
        final idx = part.indexOf('=');
        if (idx < 0) continue;
        final name = part.substring(0, idx).trim();
        if (name == AppConfig.refreshCookieName) {
          final value = part.substring(idx + 1).trim();
          return value.isEmpty ? null : value;
        }
      }
    }
    return null;
  }

  Future<String?> _refresh() async {
    // A refresh must never hold a screen hostage: without timeouts a cold or
    // unreachable API leaves the original 401 request pending forever, which
    // looks like a blank/loading screen and blocks every desk behind it.
    final refresh = await _read(AppConfig.refreshTokenKey);
    if (refresh == null || refresh.isEmpty) return null;
    try {
      final res = await Dio(BaseOptions(
        baseUrl: AppConfig.apiBaseUrl,
        connectTimeout: const Duration(seconds: 20),
        receiveTimeout: const Duration(seconds: 60),
      )).post(
        '/api/auth/refresh',
        options: Options(headers: {
          'Cookie': '${AppConfig.refreshCookieName}=$refresh',
        }),
      );
      final access = res.data['accessToken'] as String?;
      final next = refreshCookieFrom(res) ?? res.data['refreshToken'] as String?;
      if (access != null) await _write(AppConfig.accessTokenKey, access);
      if (next != null && next.isNotEmpty) {
        await _write(AppConfig.refreshTokenKey, next);
      }
      return access;
    } catch (_) {
      return null;
    }
  }

  Future<void> saveSession({required String access, String? refresh}) async {
    await _storage.write(key: AppConfig.accessTokenKey, value: access);
    if (refresh != null && refresh.isNotEmpty) {
      await _storage.write(key: AppConfig.refreshTokenKey, value: refresh);
    }
  }

  Future<void> logout() async {
    try {
      await _storage.delete(key: AppConfig.accessTokenKey);
      await _storage.delete(key: AppConfig.refreshTokenKey);
    } catch (_) {
      // Signing out must still clear the in-memory session; a Keystore failure
      // is handled by the next restore falling back to the login screen.
    }
  }

  Future<String?> accessToken() => _read(AppConfig.accessTokenKey);

  /// Secure-storage reads fail on some devices after an app update or a Keystore
  /// reset. Treat that as "no session" instead of letting the exception escape
  /// into a GoRouter redirect or a Dio interceptor (both leave the app blank).
  Future<String?> _read(String key) async {
    try {
      return await _storage.read(key: key);
    } catch (_) {
      return null;
    }
  }

  Future<void> _write(String key, String value) async {
    try {
      await _storage.write(key: key, value: value);
    } catch (_) {
      // The refresh still answers this request; the next cold start signs in
      // again instead of failing every request.
    }
  }

  Never throwApi(DioException e) => throw toApiException(e);

  ApiException toApiException(DioException e) {
    final data = e.response?.data;
    if (data is Map && data['error'] is Map) {
      final err = data['error'] as Map;
      return ApiException(err['code']?.toString() ?? 'UNKNOWN', err['message']?.toString() ?? 'Request failed', statusCode: e.response?.statusCode, cause: e);
    }
    return ApiException(e.response == null ? 'NETWORK' : 'UNKNOWN', e.message ?? 'Request failed', statusCode: e.response?.statusCode, cause: e);
  }
}
