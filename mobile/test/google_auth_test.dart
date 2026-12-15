import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:crypto/crypto.dart';
import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:hive_flutter/hive_flutter.dart';
import 'package:zentra_mobile/core/api_client.dart';
import 'package:zentra_mobile/core/config.dart';
import 'package:zentra_mobile/features/auth/google_auth.dart';
import 'package:zentra_mobile/features/auth/native_google_sign_in.dart';

class _GoogleApi extends ApiClient {
  _GoogleApi() {
    dio.interceptors.clear();
    dio.interceptors.add(
      InterceptorsWrapper(
        onRequest: (request, handler) {
          requests.add(request);
          final data = request.path.endsWith('/complete')
              ? {'status': 'pending'}
              : Map<String, dynamic>.from(exchangeResponse);
          handler.resolve(
            Response(
              requestOptions: request,
              statusCode: 200,
              data: data,
            ),
          );
        },
      ),
    );
  }

  Map<String, dynamic> exchangeResponse = const {};
  final requests = <RequestOptions>[];
}

class _SupabaseApi {
  _SupabaseApi() {
    dio.interceptors.add(
      InterceptorsWrapper(
        onRequest: (request, handler) {
          requests.add(request);
          handler.resolve(
            Response(
              requestOptions: request,
              statusCode: 200,
              data: {'access_token': 'supabase-token'},
            ),
          );
        },
      ),
    );
  }

  final dio = Dio(BaseOptions(baseUrl: 'https://example.supabase.co'));
  final requests = <RequestOptions>[];
}

class _FakeNative implements NativeGoogleSignIn {
  @override
  bool available = false;
  Object? error;
  NativeGoogleCredential credential = const NativeGoogleCredential(
    idToken: 'google-id-token',
    accessToken: 'google-access-token',
  );
  int calls = 0;

  @override
  Future<NativeGoogleCredential> authenticate() async {
    calls++;
    final failure = error;
    if (failure != null) throw failure;
    return credential;
  }
}

class _Harness {
  _Harness({bool nativeAvailable = false}) {
    native.available = nativeAvailable;
    gateway = GoogleAuthGateway(
      api,
      linkStream: links.stream,
      launch: (url) async {
        launched.add(url);
        return true;
      },
      supabaseDio: supabase.dio,
      supabaseUrl: 'https://example.supabase.co',
      supabaseAnonKey: 'anon-key',
      native: native,
    );
  }

  final api = _GoogleApi();
  final supabase = _SupabaseApi();
  final links = StreamController<Uri>.broadcast();
  final launched = <Uri>[];
  final native = _FakeNative();
  late final GoogleAuthGateway gateway;

  Future<GoogleAuthResult> callback(String query) async {
    final result = gateway.results.first;
    links.add(Uri.parse('${AppConfig.googleRedirectUri}?$query'));
    return result.timeout(const Duration(seconds: 2));
  }

  Future<GoogleAuthResult> nextResult() =>
      gateway.results.first.timeout(const Duration(seconds: 2));

  Future<void> close() async {
    await links.close();
    await gateway.dispose();
    api.dio.close();
    supabase.dio.close();
  }
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  late Directory temp;

  setUpAll(() async {
    temp = await Directory('/tmp/opencode').createTemp('zentra-google-');
    Hive.init(temp.path);
    await Hive.openBox(AppConfig.portalBox);
  });

  tearDownAll(() async {
    await Hive.close();
    await temp.delete(recursive: true);
  });

  setUp(() async {
    await Hive.box(AppConfig.portalBox).clear();
  });

  test('PKCE verifier and challenge follow RFC 7636 S256', () {
    final verifier = generateCodeVerifier();
    expect(verifier, hasLength(43));
    expect(RegExp(r'^[A-Za-z0-9_-]+$').hasMatch(verifier), isTrue);

    expect(
      codeChallengeFor('abc'),
      'ungWv48Bz-pBQUDeXa4iI7ADYaOWF3qctBD_YfIAFa0',
    );
    expect(codeChallengeFor('abc'), isNot(contains('=')));
    expect(
      base64UrlEncode(sha256.convert(utf8.encode('abc')).bytes)
          .replaceAll('=', ''),
      codeChallengeFor('abc'),
    );
  });

  test('authorize URL uses the same Supabase PKCE endpoint as the web', () {
    final url = buildGoogleAuthorizeUrl(
      supabaseUrl: 'https://example.supabase.co/',
      redirectUri: AppConfig.googleRedirectUri,
      codeVerifier: 'verifier',
    );
    expect(url.origin, 'https://example.supabase.co');
    expect(url.path, '/auth/v1/authorize');
    expect(url.queryParameters['provider'], 'google');
    expect(
      url.queryParameters['redirect_to'],
      'msat-zentra://login-callback',
    );
    expect(url.queryParameters['code_challenge_method'], 's256');
    expect(
      url.queryParameters['code_challenge'],
      codeChallengeFor('verifier'),
    );
  });

  test('active sign-in exchanges the code and returns the app session', () async {
    final harness = _Harness();
    addTearDown(harness.close);
    harness.api.exchangeResponse = {
      'status': 'active',
      'accessToken': 'app-access',
      'refreshToken': 'app-refresh',
      'role': 'student',
    };

    await harness.gateway.startSignIn();
    expect(harness.launched, hasLength(1));
    expect(
      harness.launched.single.queryParameters['provider'],
      'google',
    );

    final result = await harness.callback('code=auth-code');
    expect(result.status, GoogleAuthStatus.active);
    expect(result.role, 'student');
    expect(result.accessToken, 'app-access');
    expect(result.refreshToken, 'app-refresh');

    final supabaseRequest = harness.supabase.requests.single;
    expect(supabaseRequest.path, endsWith('/auth/v1/token'));
    expect(supabaseRequest.queryParameters['grant_type'], 'pkce');
    expect(supabaseRequest.data['auth_code'], 'auth-code');
    expect(supabaseRequest.data['code_verifier'], isNotEmpty);
    expect(
      supabaseRequest.headers['apikey'],
      'anon-key',
    );

    final exchange = harness.api.requests.single;
    expect(exchange.path, '/api/mobile/auth/google/exchange');
    expect(exchange.data['supabaseAccessToken'], 'supabase-token');
    expect(exchange.data['intent'], 'login');
    expect(exchange.data.containsKey('role'), isFalse);
    expect(Hive.box(AppConfig.portalBox).get('google.pending'), isNull);
  });

  test('student sign-up keeps the Supabase token for the LRN step', () async {
    final harness = _Harness();
    addTearDown(harness.close);
    harness.api.exchangeResponse = {
      'status': 'needsProfile',
      'role': 'student',
    };

    await harness.gateway.startSignUp(portal: 'student');
    final result = await harness.callback('code=signup-code');
    expect(result.status, GoogleAuthStatus.needsProfile);
    expect(result.role, 'student');
    expect(harness.api.requests.single.data['role'], 'student');
    expect(harness.api.requests.single.data['intent'], 'signup');

    await harness.gateway.completeStudentSignup(
      lrn: ' 209123456789 ',
      contactNumber: '09171234567',
    );
    final complete = harness.api.requests.last;
    expect(complete.path, '/api/mobile/auth/google/complete');
    expect(complete.data, {
      'supabaseAccessToken': 'supabase-token',
      'lrn': '209123456789',
      'contactNumber': '09171234567',
    });
  });

  test('parent sign-up creates a pending request without an LRN step', () async {
    final harness = _Harness();
    addTearDown(harness.close);
    harness.api.exchangeResponse = {'status': 'pending'};

    await harness.gateway.startSignUp(portal: 'parent');
    final result = await harness.callback('code=parent-code');
    expect(result.status, GoogleAuthStatus.pending);
    expect(harness.api.requests.single.data['role'], 'parent');
    expect(harness.api.requests.single.data['intent'], 'signup');
  });

  test('an unknown Google account maps to noAccount', () async {
    final harness = _Harness();
    addTearDown(harness.close);
    harness.api.exchangeResponse = {
      'status': 'noAccount',
      'portal': 'student',
    };

    await harness.gateway.startSignIn();
    final result = await harness.callback('code=unknown');
    expect(result.status, GoogleAuthStatus.noAccount);
    expect(result.portal, 'student');
  });

  test('an OAuth error is reported instead of hanging', () async {
    final harness = _Harness();
    addTearDown(harness.close);
    await harness.gateway.startSignIn();
    final result = await harness.callback(
      'error=access_denied&error_description=User+denied+access',
    );
    expect(result.status, GoogleAuthStatus.cancelled);
    expect(harness.api.requests, isEmpty);
    expect(Hive.box(AppConfig.portalBox).get('google.pending'), isNull);
  });

  test('cancel clears the pending round-trip', () async {
    final harness = _Harness();
    addTearDown(harness.close);
    await harness.gateway.startSignIn();
    expect(Hive.box(AppConfig.portalBox).get('google.pending'), isNotNull);

    await harness.gateway.cancel();
    expect(Hive.box(AppConfig.portalBox).get('google.pending'), isNull);
  });

  test('native picker availability is limited to configured mobile builds', () {
    expect(
      PluginGoogleSignIn(
        webClientId: '',
        platform: TargetPlatform.android,
      ).available,
      isFalse,
    );
    expect(
      PluginGoogleSignIn(
        webClientId: 'web-client',
        platform: TargetPlatform.android,
      ).available,
      isTrue,
    );
    expect(
      PluginGoogleSignIn(
        webClientId: 'web-client',
        platform: TargetPlatform.iOS,
      ).available,
      isTrue,
    );
    expect(
      PluginGoogleSignIn(
        webClientId: 'web-client',
        platform: TargetPlatform.linux,
      ).available,
      isFalse,
    );
  });

  test('native sign-in exchanges the Google ID token for a Supabase session', () async {
    final harness = _Harness(nativeAvailable: true);
    addTearDown(harness.close);
    harness.api.exchangeResponse = {
      'status': 'active',
      'accessToken': 'app-access',
      'refreshToken': 'app-refresh',
      'role': 'student',
    };

    final resultFuture = harness.nextResult();
    await harness.gateway.startSignIn();
    final result = await resultFuture;

    expect(result.status, GoogleAuthStatus.active);
    expect(result.role, 'student');
    expect(result.accessToken, 'app-access');
    expect(harness.launched, isEmpty, reason: 'no browser round-trip');

    final supabaseRequest = harness.supabase.requests.single;
    expect(supabaseRequest.path, endsWith('/auth/v1/token'));
    expect(supabaseRequest.queryParameters['grant_type'], 'id_token');
    expect(supabaseRequest.data, {
      'provider': 'google',
      'id_token': 'google-id-token',
      'access_token': 'google-access-token',
    });
    expect(supabaseRequest.headers['apikey'], 'anon-key');

    final exchange = harness.api.requests.single;
    expect(exchange.path, '/api/mobile/auth/google/exchange');
    expect(exchange.data['supabaseAccessToken'], 'supabase-token');
    expect(exchange.data['intent'], 'login');
    expect(exchange.data.containsKey('role'), isFalse);
  });

  test('native sign-up keeps the Supabase token for the LRN step', () async {
    final harness = _Harness(nativeAvailable: true);
    addTearDown(harness.close);
    harness.api.exchangeResponse = {
      'status': 'needsProfile',
      'role': 'student',
    };

    final resultFuture = harness.nextResult();
    await harness.gateway.startSignUp(portal: 'student');
    final result = await resultFuture;

    expect(result.status, GoogleAuthStatus.needsProfile);
    expect(result.role, 'student');
    expect(harness.api.requests.single.data['role'], 'student');
    expect(harness.api.requests.single.data['intent'], 'signup');

    await harness.gateway.completeStudentSignup(lrn: '209123456789');
    final complete = harness.api.requests.last;
    expect(complete.path, '/api/mobile/auth/google/complete');
    expect(complete.data['supabaseAccessToken'], 'supabase-token');
    expect(complete.data['lrn'], '209123456789');
  });

  test('native cancellation is not reported as an error', () async {
    final harness = _Harness(nativeAvailable: true);
    addTearDown(harness.close);
    harness.native.error = const NativeGoogleSignInCancelled();

    final resultFuture = harness.nextResult();
    await harness.gateway.startSignIn();
    final result = await resultFuture;

    expect(result.status, GoogleAuthStatus.cancelled);
    expect(harness.supabase.requests, isEmpty);
    expect(harness.api.requests, isEmpty);
    expect(harness.launched, isEmpty);
  });

  test('a native client-configuration error falls back to the browser', () async {
    final harness = _Harness(nativeAvailable: true);
    addTearDown(harness.close);
    harness.native.error = const NativeGoogleSignInException(
      'not configured',
      configurationError: true,
    );

    await harness.gateway.startSignIn();

    expect(harness.native.calls, 1);
    expect(harness.launched, hasLength(1));
    expect(
      harness.launched.single.queryParameters['provider'],
      'google',
    );
    expect(harness.supabase.requests, isEmpty);
    expect(harness.api.requests, isEmpty);
  });
}
