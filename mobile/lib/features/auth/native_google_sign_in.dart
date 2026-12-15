// Native Google sign-in seam.
//
// Android (and iOS when configured) uses the Google Sign-In SDK instead of a
// browser round-trip: the in-app account picker returns a Google ID token,
// which `google_auth.dart` swaps for a Supabase session and then for the app's
// own JWT. The gateway only talks to this interface, so the exchange logic can
// be unit-tested without platform channels.
//
// Browser PKCE stays available (and is still the default when
// `GOOGLE_WEB_CLIENT_ID` is empty or the platform has no native flow).

import 'package:flutter/foundation.dart';
import 'package:google_sign_in/google_sign_in.dart';

import '../../core/config.dart';

/// Tokens returned by the native Google account picker.
class NativeGoogleCredential {
  const NativeGoogleCredential({required this.idToken, this.accessToken});

  final String idToken;

  /// OAuth2 access token for the `email profile` scopes, when granted. Supabase
  /// needs it when the ID token carries an `at_hash` claim.
  final String? accessToken;
}

/// The user dismissed the Google account picker (not an error).
class NativeGoogleSignInCancelled implements Exception {
  const NativeGoogleSignInCancelled();
}

/// A real sign-in failure; [configurationError] means the OAuth client is not
/// set up for this build and the browser flow should take over.
class NativeGoogleSignInException implements Exception {
  const NativeGoogleSignInException(
    this.message, {
    this.configurationError = false,
  });

  final String message;
  final bool configurationError;

  @override
  String toString() => message;
}

abstract class NativeGoogleSignIn {
  /// True when this platform can run the in-app picker and a web client ID is
  /// configured. Otherwise the gateway keeps the browser PKCE flow.
  bool get available;

  Future<NativeGoogleCredential> authenticate();
}

/// `google_sign_in` implementation. Initialized lazily on the first tap so the
/// plugin never touches a platform channel on unsupported platforms or tests.
class PluginGoogleSignIn implements NativeGoogleSignIn {
  PluginGoogleSignIn({
    String? webClientId,
    String? iosClientId,
    TargetPlatform? platform,
  }) : _webClientId = (webClientId ?? AppConfig.googleWebClientId).trim(),
       _iosClientId = (iosClientId ?? AppConfig.googleIosClientId).trim(),
       _platform = platform ?? defaultTargetPlatform;

  final String _webClientId;
  final String _iosClientId;
  final TargetPlatform _platform;

  /// `GoogleSignIn.instance` is a process-wide singleton and `initialize` must
  /// run exactly once. The gateway can be recreated (logout → login), so the
  /// future is cached across instances. A failed init is retried on the next
  /// tap.
  static Future<void>? _initFuture;

  @override
  bool get available =>
      !kIsWeb &&
      (_platform == TargetPlatform.android ||
          _platform == TargetPlatform.iOS) &&
      _webClientId.isNotEmpty;

  @override
  Future<NativeGoogleCredential> authenticate() async {
    await _ensureInitialized();

    final GoogleSignInAccount account;
    try {
      account = await GoogleSignIn.instance.authenticate(
        scopeHint: const ['email', 'profile'],
      );
    } on GoogleSignInException catch (e) {
      if (e.code == GoogleSignInExceptionCode.canceled) {
        throw const NativeGoogleSignInCancelled();
      }
      final configurationError =
          e.code == GoogleSignInExceptionCode.clientConfigurationError ||
          e.code == GoogleSignInExceptionCode.providerConfigurationError;
      throw NativeGoogleSignInException(
        configurationError
            ? 'Google sign-in is not set up for this app build. Use email or contact the school.'
            : 'Google sign-in could not be completed. Please try again.',
        configurationError: configurationError,
      );
    }

    final idToken = account.authentication.idToken;
    if (idToken == null || idToken.isEmpty) {
      throw const NativeGoogleSignInException(
        'Google did not return an ID token. Check the OAuth client configuration.',
        configurationError: true,
      );
    }

    String? accessToken;
    try {
      const scopes = ['email', 'profile'];
      final authorization =
          await account.authorizationClient.authorizationForScopes(scopes) ??
          await account.authorizationClient.authorizeScopes(scopes);
      accessToken = authorization.accessToken;
    } on GoogleSignInException catch (e) {
      // The picker already succeeded. If the consent step was dismissed, keep
      // the ID token; Supabase will tell us if it strictly needs the access
      // token for this token's at_hash claim.
      if (e.code == GoogleSignInExceptionCode.canceled) {
        throw const NativeGoogleSignInCancelled();
      }
    }

    return NativeGoogleCredential(idToken: idToken, accessToken: accessToken);
  }

  Future<void> _ensureInitialized() async {
    final pending = _initFuture;
    if (pending != null) return pending;
    final future = _initialize();
    _initFuture = future;
    try {
      await future;
    } catch (_) {
      _initFuture = null;
      rethrow;
    }
  }

  Future<void> _initialize() async {
    try {
      await GoogleSignIn.instance.initialize(
        clientId: _platform == TargetPlatform.iOS && _iosClientId.isNotEmpty
            ? _iosClientId
            : null,
        serverClientId: _webClientId,
      );
    } on GoogleSignInException {
      throw const NativeGoogleSignInException(
        'Google sign-in is not set up for this app build. Use email or contact the school.',
        configurationError: true,
      );
    }
  }
}
