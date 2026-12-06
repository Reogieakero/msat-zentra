import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:zentra_mobile/core/api_client.dart';
import 'package:zentra_mobile/core/session.dart';
import 'package:zentra_mobile/features/auth/login_background.dart';
import 'package:zentra_mobile/features/auth/login_page.dart';
import 'package:zentra_mobile/features/auth/google_auth.dart';

class _FakeGoogle implements GoogleAuthService {
  _FakeGoogle({this.configured = true});

  @override
  bool configured;
  final _controller = StreamController<GoogleAuthResult>.broadcast();
  GoogleAuthResult? buffered;
  int started = 0;
  bool cancelled = false;

  @override
  Stream<GoogleAuthResult> get results => _controller.stream;

  @override
  GoogleAuthResult? consumeBufferedResult() {
    final result = buffered;
    buffered = null;
    return result;
  }

  @override
  Future<void> startSignIn() async {
    if (!configured) {
      throw const GoogleAuthException(
        'Google sign-in is not configured in this build. Use your email and password.',
      );
    }
    started++;
  }

  @override
  Future<void> startSignUp({required String portal}) async {
    started++;
  }

  @override
  Future<void> completeStudentSignup({
    required String lrn,
    String? contactNumber,
  }) async {}

  @override
  Future<void> cancel() async {
    cancelled = true;
  }

  void emit(GoogleAuthResult result) => _controller.add(result);
}

class _NoSessionApi extends ApiClient {
  @override
  Future<String?> accessToken() async => null;
}

class _TestAuth extends AuthNotifier {
  _TestAuth() : super(_NoSessionApi());

  int calls = 0;
  String? submittedEmail;
  String? successfulRole;
  String? adoptedRole;
  int googleAdoptions = 0;
  final pending = Completer<bool>();

  @override
  Future<bool> login({required String email, required String password}) async {
    calls++;
    submittedEmail = email;
    final result = await pending.future;
    state = result
        ? AuthState(
            loggedIn: true,
            role: successfulRole,
            portal: mobilePortalForRole(successfulRole),
          )
        : const AuthState(error: 'Check your credentials.');
    return result;
  }

  @override
  Future<bool> adoptGoogleSession({
    required String accessToken,
    required String role,
    String? refreshToken,
  }) async {
    googleAdoptions++;
    adoptedRole = role;
    successfulRole = role;
    state = AuthState(
      loggedIn: true,
      role: role,
      portal: mobilePortalForRole(role),
    );
    return true;
  }
}

Future<_TestAuth> _mount(
  WidgetTester tester, {
  Size size = const Size(390, 844),
  double textScale = 1,
  double keyboard = 0,
  String? successfulRole,
  _FakeGoogle? google,
}) async {
  tester.view.physicalSize = size;
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.resetPhysicalSize);
  addTearDown(tester.view.resetDevicePixelRatio);
  final auth = _TestAuth();
  auth.successfulRole = successfulRole;
  final fakeGoogle = google ?? _FakeGoogle();
  final router = GoRouter(
    routes: [
      GoRoute(path: '/', builder: (_, _) => const LoginPage()),
      GoRoute(
        path: '/register',
        builder: (_, _) => const Scaffold(body: Text('Opened /register')),
      ),
      GoRoute(
        path: '/register/complete',
        builder: (_, _) =>
            const Scaffold(body: Text('Opened /register/complete')),
      ),
      for (final path in [
        '/student/overview',
        '/parent/overview',
        '/coordinator/overview',
        '/term',
      ])
        GoRoute(
          path: path,
          builder: (_, _) => Scaffold(body: Text('Opened $path')),
        ),
    ],
  );
  addTearDown(router.dispose);
  await tester.pumpWidget(
    ProviderScope(
      overrides: [
        authProvider.overrideWith((ref) => auth),
        googleAuthServiceProvider.overrideWithValue(fakeGoogle),
      ],
      child: MaterialApp.router(
        routerConfig: router,
        builder: (context, child) => MediaQuery(
          data: MediaQuery.of(context).copyWith(
            disableAnimations: true,
            textScaler: TextScaler.linear(textScale),
            viewInsets: EdgeInsets.only(bottom: keyboard),
          ),
          child: child!,
        ),
      ),
    ),
  );
  await tester.pump();
  return auth;
}

void main() {
  testWidgets('eye toggle retains password and accessible label', (
    tester,
  ) async {
    await _mount(tester);
    final password = find.byKey(const Key('login-password'));
    await tester.enterText(password, 'My secret password');
    expect(
      tester.widget<TextFormField>(password).controller!.text,
      'My secret password',
    );
    expect(
      tester
          .widget<EditableText>(
            find.descendant(of: password, matching: find.byType(EditableText)),
          )
          .obscureText,
      isTrue,
    );
    await tester.tap(find.byTooltip('Show password'));
    await tester.pump();
    expect(find.byTooltip('Hide password'), findsOneWidget);
    expect(
      tester
          .widget<EditableText>(
            find.descendant(of: password, matching: find.byType(EditableText)),
          )
          .obscureText,
      isFalse,
    );
    expect(
      tester.widget<TextFormField>(password).controller!.text,
      'My secret password',
    );
    await tester.tap(find.byTooltip('Hide password'));
    await tester.pump();
    expect(
      tester
          .widget<EditableText>(
            find.descendant(of: password, matching: find.byType(EditableText)),
          )
          .obscureText,
      isTrue,
    );
  });

  testWidgets('validates fields without calling auth', (tester) async {
    final auth = await _mount(tester);
    await tester.tap(find.widgetWithText(FilledButton, 'Sign in'));
    await tester.pump();
    expect(find.text('Enter your school email.'), findsOneWidget);
    expect(find.text('Enter your password.'), findsOneWidget);
    expect(auth.calls, 0);
    await tester.enterText(find.byKey(const Key('login-email')), 'invalid');
    await tester.tap(find.widgetWithText(FilledButton, 'Sign in'));
    await tester.pump();
    expect(find.text('Enter a valid email address.'), findsOneWidget);
    expect(auth.calls, 0);
  });

  testWidgets('unified form has no role picker and uses the workspace shell', (
    tester,
  ) async {
    await _mount(tester);
    await tester.enterText(
      find.byKey(const Key('login-email')),
      'name@msat.edu',
    );
    await tester.enterText(find.byKey(const Key('login-password')), 'secret');
    await tester.tap(find.byTooltip('Show password'));
    await tester.pump();
    expect(find.text('Student'), findsNothing);
    expect(find.text('Parent'), findsNothing);
    expect(find.text('Staff'), findsNothing);
    expect(find.text('Welcome back'), findsOneWidget);
    expect(find.byTooltip('Hide password'), findsOneWidget);
    expect(
      tester
          .widget<TextFormField>(find.byKey(const Key('login-password')))
          .controller!
          .text,
      'secret',
    );
    expect(
      tester
          .widget<TextFormField>(find.byKey(const Key('login-email')))
          .controller!
          .text,
      'name@msat.edu',
    );
    // The auth flow renders in the workspace desk language, not the old
    // mint particle background.
    expect(find.byType(LoginBackground), findsNothing);
    expect(find.text('Welcome back'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('submission blocks duplicates and shows server errors', (
    tester,
  ) async {
    final auth = await _mount(tester);
    await tester.enterText(
      find.byKey(const Key('login-email')),
      'parent@msat.edu',
    );
    await tester.enterText(find.byKey(const Key('login-password')), 'secret');
    await tester.ensureVisible(find.widgetWithText(FilledButton, 'Sign in'));
    await tester.tap(find.widgetWithText(FilledButton, 'Sign in'));
    await tester.pump();
    expect(auth.calls, 1);
    expect(auth.submittedEmail, 'parent@msat.edu');
    expect(find.text('Signing in…'), findsOneWidget);
    expect(
      tester.widget<FilledButton>(find.byType(FilledButton)).onPressed,
      isNull,
    );
    expect(
      tester.widget<OutlinedButton>(find.byType(OutlinedButton)).onPressed,
      isNull,
    );
    final field = tester.widget<TextField>(
      find.descendant(
        of: find.byKey(const Key('login-password')),
        matching: find.byType(TextField),
      ),
    );
    field.onSubmitted!('secret');
    expect(auth.calls, 1);
    auth.pending.complete(false);
    await tester.pump();
    expect(find.text('Check your credentials.'), findsOneWidget);
    expect(find.widgetWithText(FilledButton, 'Sign in'), findsOneWidget);
  });

  for (final role in [
    'student',
    'parent',
    'adviser',
    'subject_teacher',
    'adm_coordinator',
  ]) {
    testWidgets('sign-in opens the verified $role destination', (tester) async {
      final auth = await _mount(tester, successfulRole: role);
      await tester.enterText(
        find.byKey(const Key('login-email')),
        '$role@zentra.test',
      );
      await tester.enterText(find.byKey(const Key('login-password')), 'secret');
      await tester.ensureVisible(find.widgetWithText(FilledButton, 'Sign in'));
      await tester.tap(find.widgetWithText(FilledButton, 'Sign in'));
      await tester.pump();
      auth.pending.complete(true);
      await tester.pumpAndSettle();
      expect(
        find.text('Opened ${mobileLoginDestination(role)}'),
        findsOneWidget,
      );
    });
  }

  testWidgets('Google sign-in explains when the build has no Supabase config', (
    tester,
  ) async {
    final google = _FakeGoogle(configured: false);
    await _mount(tester, google: google);
    await tester.ensureVisible(find.text('Sign in with Google'));
    await tester.tap(find.text('Sign in with Google'));
    await tester.pump();
    expect(
      find.text(
        'Google sign-in is not configured in this build. Use your email and password.',
      ),
      findsOneWidget,
    );
  });

  testWidgets('Google sign-in adopts the verified session and routes', (
    tester,
  ) async {
    final google = _FakeGoogle();
    final auth = await _mount(tester, google: google);
    await tester.ensureVisible(find.text('Sign in with Google'));
    await tester.tap(find.text('Sign in with Google'));
    await tester.pump();
    expect(google.started, 1);
    expect(find.text('Connecting to Google…'), findsOneWidget);

    google.emit(
      const GoogleAuthResult.active(
        role: 'student',
        accessToken: 'app-access',
        refreshToken: 'app-refresh',
      ),
    );
    await tester.pumpAndSettle();
    expect(auth.googleAdoptions, 1);
    expect(auth.adoptedRole, 'student');
    expect(find.text('Opened /student/overview'), findsOneWidget);
  });

  testWidgets('Google sign-in keeps a pending account on the sign-in page', (
    tester,
  ) async {
    final google = _FakeGoogle();
    await _mount(tester, google: google);
    await tester.ensureVisible(find.text('Sign in with Google'));
    await tester.tap(find.text('Sign in with Google'));
    await tester.pump();

    google.emit(const GoogleAuthResult.pending());
    await tester.pumpAndSettle();
    expect(
      find.textContaining('waiting for school approval'),
      findsOneWidget,
    );
    expect(find.text('Welcome back'), findsOneWidget);
  });

  testWidgets('a Google account with no Zentra account opens sign-up', (
    tester,
  ) async {
    final google = _FakeGoogle();
    await _mount(tester, google: google);
    await tester.ensureVisible(find.text('Sign in with Google'));
    await tester.tap(find.text('Sign in with Google'));
    await tester.pump();

    google.emit(
      const GoogleAuthResult(status: GoogleAuthStatus.noAccount),
    );
    await tester.pumpAndSettle();
    expect(find.text('Opened /register'), findsOneWidget);
  });

  testWidgets('a student who needs an LRN opens the completion step', (
    tester,
  ) async {
    final google = _FakeGoogle();
    await _mount(tester, google: google);
    await tester.ensureVisible(find.text('Sign in with Google'));
    await tester.tap(find.text('Sign in with Google'));
    await tester.pump();

    google.emit(
      const GoogleAuthResult(
        status: GoogleAuthStatus.needsProfile,
        role: 'student',
      ),
    );
    await tester.pumpAndSettle();
    expect(find.text('Opened /register/complete'), findsOneWidget);
  });

  for (final size in [
    const Size(320, 720),
    const Size(700, 900),
    const Size(1200, 900),
  ]) {
    testWidgets('login fits ${size.width} logical pixels', (tester) async {
      await _mount(
        tester,
        size: size,
        textScale: 1.3,
        keyboard: size.width < 600 ? 280 : 0,
      );
      expect(find.text('Welcome back'), findsOneWidget);
      expect(
        find.text('Your school workspace'),
        size.width >= 840 ? findsOneWidget : findsNothing,
      );
      await tester.ensureVisible(find.text('Sign in with Google'));
      await tester.pump();
      expect(tester.takeException(), isNull);
    });
  }

  testWidgets('particle animation paints and reduced motion stops frames', (
    tester,
  ) async {
    await tester.pumpWidget(
      const MaterialApp(home: LoginBackground(amber: false)),
    );
    await tester.pump(const Duration(milliseconds: 500));
    expect(tester.takeException(), isNull);
    expect(tester.hasRunningAnimations, isTrue);
    await tester.pumpWidget(
      const MaterialApp(
        home: MediaQuery(
          data: MediaQueryData(disableAnimations: true),
          child: LoginBackground(amber: true),
        ),
      ),
    );
    await tester.pump();
    expect(tester.hasRunningAnimations, isFalse);
    expect(tester.takeException(), isNull);
  });
}
