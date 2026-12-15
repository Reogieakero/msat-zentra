import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:zentra_mobile/core/api_client.dart';
import 'package:zentra_mobile/core/session.dart';
import 'package:zentra_mobile/features/auth/auth_flow_ui.dart';
import 'package:zentra_mobile/features/auth/google_auth.dart';
import 'package:zentra_mobile/features/auth/register_email_page.dart';
import 'package:zentra_mobile/features/auth/register_page.dart';

// Regression for the red "Duplicate GlobalKey" screen: the auth shell must not
// wrap the router's Navigator in an AnimatedSwitcher. These routes keep their
// fade enabled, so an auth-to-auth navigation really animates both pages.

class _NoSessionApi extends ApiClient {
  @override
  Future<String?> accessToken() async => null;
}

class _TestAuth extends AuthNotifier {
  _TestAuth() : super(_NoSessionApi());
}

class _FakeGoogle implements GoogleAuthService {
  @override
  bool get configured => true;

  @override
  Stream<GoogleAuthResult> get results => const Stream.empty();

  @override
  GoogleAuthResult? consumeBufferedResult() => null;

  @override
  Future<void> startSignIn() async {}

  @override
  Future<void> startSignUp({required String portal}) async {}

  @override
  Future<void> completeStudentSignup({
    required String lrn,
    String? contactNumber,
  }) async {}

  @override
  Future<void> cancel() async {}
}

Page<void> _fadePage(GoRouterState state, Widget child) {
  return CustomTransitionPage<void>(
    key: state.pageKey,
    child: child,
    transitionDuration: const Duration(milliseconds: 180),
    reverseTransitionDuration: const Duration(milliseconds: 180),
    transitionsBuilder: (context, animation, secondaryAnimation, child) =>
        FadeTransition(opacity: animation, child: child),
  );
}

void main() {
  testWidgets('register and email sign-up cross-fade without breaking', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(390, 844);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    final router = GoRouter(
      initialLocation: '/register',
      routes: [
        ShellRoute(
          builder: (context, state, child) => AuthFlowShell(child: child),
          routes: [
            GoRoute(
              path: '/register',
              pageBuilder: (_, state) =>
                  _fadePage(state, const RegisterPage()),
            ),
            GoRoute(
              path: '/register/email',
              pageBuilder: (_, state) => _fadePage(
                state,
                const RegisterEmailPage(role: 'student'),
              ),
            ),
          ],
        ),
      ],
    );
    addTearDown(router.dispose);
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          authProvider.overrideWith((ref) => _TestAuth()),
          googleAuthServiceProvider.overrideWithValue(_FakeGoogle()),
        ],
        child: MaterialApp.router(routerConfig: router),
      ),
    );
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);

    final email = find.byKey(const Key('register-email'));
    await tester.ensureVisible(email);
    await tester.tap(email);
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 90));
    await tester.pump(const Duration(milliseconds: 90));
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
    expect(find.byKey(const Key('register-email-name')), findsOneWidget);

    await tester.tap(find.byKey(const Key('register-email-back')));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 90));
    await tester.pump(const Duration(milliseconds: 90));
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
    expect(find.text('Create your account'), findsOneWidget);
  });
}
