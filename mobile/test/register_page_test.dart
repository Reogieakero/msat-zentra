import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:zentra_mobile/core/api_client.dart';
import 'package:zentra_mobile/core/session.dart';
import 'package:zentra_mobile/features/auth/google_auth.dart';
import 'package:zentra_mobile/features/auth/register_complete_page.dart';
import 'package:zentra_mobile/features/auth/register_page.dart';

class _NoSessionApi extends ApiClient {
  @override
  Future<String?> accessToken() async => null;
}

class _TestAuth extends AuthNotifier {
  _TestAuth() : super(_NoSessionApi());

  String? adoptedRole;

  @override
  Future<bool> adoptGoogleSession({
    required String accessToken,
    required String role,
    String? refreshToken,
  }) async {
    adoptedRole = role;
    state = AuthState(
      loggedIn: true,
      role: role,
      portal: mobilePortalForRole(role),
    );
    return true;
  }
}

class _FakeGoogle implements GoogleAuthService {
  final _controller = StreamController<GoogleAuthResult>.broadcast();
  String? startedPortal;
  String? completedLrn;
  String? completedContact;

  @override
  bool get configured => true;

  @override
  Stream<GoogleAuthResult> get results => _controller.stream;

  @override
  GoogleAuthResult? consumeBufferedResult() => null;

  @override
  Future<void> startSignIn() async {}

  @override
  Future<void> startSignUp({required String portal}) async {
    startedPortal = portal;
  }

  @override
  Future<void> completeStudentSignup({
    required String lrn,
    String? contactNumber,
  }) async {
    completedLrn = lrn;
    completedContact = contactNumber;
  }

  @override
  Future<void> cancel() async {}

  void emit(GoogleAuthResult result) => _controller.add(result);
}

Future<_TestAuth> _mount(
  WidgetTester tester,
  Widget child, {
  _FakeGoogle? google,
  String initialLocation = '/',
  Size size = const Size(390, 844),
}) async {
  tester.view.physicalSize = size;
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.resetPhysicalSize);
  addTearDown(tester.view.resetDevicePixelRatio);
  final auth = _TestAuth();
  final fake = google ?? _FakeGoogle();
  final router = GoRouter(
    initialLocation: initialLocation,
    routes: [
      GoRoute(path: '/', builder: (_, _) => child),
      GoRoute(
        path: '/register/complete',
        builder: (_, _) =>
            const Scaffold(body: Text('Opened /register/complete')),
      ),
      GoRoute(
        path: '/register/email',
        builder: (_, state) => Scaffold(
          body: Text(
            'Opened /register/email?role=${state.uri.queryParameters['role']}',
          ),
        ),
      ),
      for (final path in ['/login', '/student/overview', '/parent/overview'])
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
        googleAuthServiceProvider.overrideWithValue(fake),
      ],
      child: MaterialApp.router(
        routerConfig: router,
        builder: (context, child) => MediaQuery(
          data: MediaQuery.of(context).copyWith(disableAnimations: true),
          child: child!,
        ),
      ),
    ),
  );
  await tester.pump();
  return auth;
}

void main() {
  testWidgets('student sign-up routes to the LRN step', (tester) async {
    final google = _FakeGoogle();
    await _mount(tester, const RegisterPage(), google: google);
    await tester.ensureVisible(find.byKey(const Key('register-student')));
    await tester.tap(find.byKey(const Key('register-student')));
    await tester.pump();
    await tester.tap(find.byKey(const Key('register-google')));
    await tester.pump();
    expect(google.startedPortal, 'student');

    google.emit(
      const GoogleAuthResult(
        status: GoogleAuthStatus.needsProfile,
        role: 'student',
      ),
    );
    await tester.pumpAndSettle();
    expect(find.text('Opened /register/complete'), findsOneWidget);
  });

  testWidgets('parent sign-up shows the approval request panel', (
    tester,
  ) async {
    final google = _FakeGoogle();
    await _mount(tester, const RegisterPage(), google: google);
    await tester.ensureVisible(find.byKey(const Key('register-parent')));
    await tester.tap(find.byKey(const Key('register-parent')));
    await tester.pump();
    await tester.tap(find.byKey(const Key('register-google')));
    await tester.pump();
    expect(google.startedPortal, 'parent');

    google.emit(const GoogleAuthResult.pending());
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('register-submitted')), findsOneWidget);
    expect(find.text('Request received'), findsOneWidget);
    expect(find.text('Back to sign in'), findsOneWidget);
  });

  for (final role in ['student', 'parent']) {
    testWidgets('$role email sign-up opens the email form', (tester) async {
      await _mount(tester, const RegisterPage());
      final choice = find.byKey(Key('register-$role'));
      await tester.ensureVisible(choice);
      await tester.tap(choice);
      await tester.pump();
      final button = find.byKey(const Key('register-email'));
      await tester.ensureVisible(button);
      await tester.tap(button);
      await tester.pumpAndSettle();
      expect(find.text('Opened /register/email?role=$role'), findsOneWidget);
    });
  }

  testWidgets('an already active Google account signs in from sign-up', (
    tester,
  ) async {
    final google = _FakeGoogle();
    final auth = await _mount(tester, const RegisterPage(), google: google);
    await tester.ensureVisible(find.byKey(const Key('register-student')));
    await tester.tap(find.byKey(const Key('register-student')));
    await tester.pump();
    await tester.tap(find.byKey(const Key('register-google')));
    await tester.pump();

    google.emit(
      const GoogleAuthResult.active(
        role: 'parent',
        accessToken: 'app-access',
        refreshToken: 'app-refresh',
      ),
    );
    await tester.pumpAndSettle();
    expect(auth.adoptedRole, 'parent');
    expect(find.text('Opened /parent/overview'), findsOneWidget);
  });

  testWidgets('sign-up shows the no-account reason from sign-in', (
    tester,
  ) async {
    await _mount(tester, const RegisterPage(reason: 'no-account'));
    expect(find.textContaining('has no Zentra account yet'), findsOneWidget);
  });

  testWidgets('wide layout shows the brand panel and one action block', (
    tester,
  ) async {
    await _mount(
      tester,
      const RegisterPage(),
      size: const Size(1024, 800),
    );
    expect(find.text('Join your school workspace'), findsOneWidget);
    expect(find.byKey(const Key('register-student')), findsOneWidget);
    expect(find.byKey(const Key('register-parent')), findsOneWidget);
    expect(find.byKey(const Key('register-google')), findsOneWidget);
    expect(find.byKey(const Key('register-email')), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('sign-up screens fit a narrow phone with larger text', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(320, 720);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    final google = _FakeGoogle();
    final router = GoRouter(
      routes: [GoRoute(path: '/', builder: (_, _) => const RegisterPage())],
    );
    addTearDown(router.dispose);
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          authProvider.overrideWith((ref) => _TestAuth()),
          googleAuthServiceProvider.overrideWithValue(google),
        ],
        child: MaterialApp.router(
          routerConfig: router,
          builder: (context, child) => MediaQuery(
            data: MediaQuery.of(context).copyWith(
              disableAnimations: true,
              textScaler: const TextScaler.linear(1.5),
            ),
            child: child!,
          ),
        ),
      ),
    );
    await tester.pump();
    expect(find.text('Create your account'), findsOneWidget);
    expect(tester.takeException(), isNull);

    // The pending panel uses the same narrow/large-text budget.
    google.emit(const GoogleAuthResult.pending());
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('register-submitted')), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('student completion validates the LRN and submits it', (
    tester,
  ) async {
    final google = _FakeGoogle();
    await _mount(tester, const RegisterCompletePage(), google: google);

    await tester.tap(find.byKey(const Key('register-finish')));
    await tester.pump();
    expect(find.text('Enter your LRN.'), findsOneWidget);
    expect(google.completedLrn, isNull);

    await tester.enterText(
      find.byKey(const Key('register-lrn')),
      '209123456789',
    );
    await tester.enterText(
      find.byKey(const Key('register-contact')),
      '09171234567',
    );
    await tester.tap(find.byKey(const Key('register-finish')));
    await tester.pumpAndSettle();
    expect(google.completedLrn, '209123456789');
    expect(google.completedContact, '09171234567');
    expect(
      find.byKey(const Key('register-complete-submitted')),
      findsOneWidget,
    );
  });
}
