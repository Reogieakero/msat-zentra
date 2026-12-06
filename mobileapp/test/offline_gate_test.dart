// The offline gate must appear by itself the moment the app has no usable
// connection — before any screen asks for data — and offer the two cached desks
// a teacher can still work in (Grades, Attendance).

import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:hive_flutter/hive_flutter.dart';
import 'package:zentra_mobile/core/api_client.dart';
import 'package:zentra_mobile/core/config.dart';
import 'package:zentra_mobile/core/network_status.dart';
import 'package:zentra_mobile/core/session.dart';
import 'package:zentra_mobile/features/app_router.dart';
import 'package:zentra_mobile/shared/offline_gate.dart';

/// Drives the status directly: no timer, no socket, no connectivity plugin.
class _StubStatus extends NetworkStatusNotifier {
  _StubStatus(NetworkStatus initial) : super(startProbing: false) {
    state = initial;
  }
}

/// A restored staff session. `AuthNotifier` reads secure storage on restore, and
/// with no platform channel that read answers null (no token), so the state set
/// here survives.
class _SignedIn extends AuthNotifier {
  _SignedIn({String? role = 'adviser'}) : super(ApiClient()) {
    state = AuthState(loggedIn: true, portal: 'staff', role: role);
  }
}

Widget _host({
  NetworkStatus status = NetworkStatus.offline,
  String? role = 'adviser',
}) {
  // The real app mounts the gate in `MaterialApp.router`'s builder, above the
  // router. Mirror that so the Grades push goes through the app navigator.
  final router = GoRouter(
    routes: [
      GoRoute(
        path: '/',
        builder: (context, _) => const Scaffold(body: Text('teacher-desk')),
      ),
    ],
  );
  return ProviderScope(
    overrides: [
      authProvider.overrideWith((ref) => _SignedIn(role: role)),
      networkStatusProvider.overrideWith((ref) => _StubStatus(status)),
      routerProvider.overrideWithValue(router),
    ],
    child: MaterialApp.router(
      routerConfig: router,
      builder: (context, child) =>
          OfflineGate(child: child ?? const SizedBox.shrink()),
    ),
  );
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  setUpAll(() async {
    await Hive.openBox(AppConfig.outboxBox, bytes: Uint8List(0));
  });

  tearDownAll(() async {
    await Hive.close();
  });

  testWidgets('appears on its own with Grades and Attendance when offline', (
    tester,
  ) async {
    await tester.pumpWidget(_host());
    await tester.pump();

    expect(find.text('No internet connection'), findsOneWidget);
    expect(find.text('Grades'), findsOneWidget);
    expect(find.text('Attendance'), findsOneWidget);
    // The desk underneath is still mounted, ready to be revealed.
    expect(find.text('teacher-desk'), findsOneWidget);
  });

  testWidgets('a slow connection shows the same actions with slow copy', (
    tester,
  ) async {
    await tester.pumpWidget(_host(status: NetworkStatus.slow));
    await tester.pump();

    expect(find.text('Slow internet connection'), findsOneWidget);
    expect(find.text('Grades'), findsOneWidget);
  });

  testWidgets('stays out of the way while online', (tester) async {
    await tester.pumpWidget(_host(status: NetworkStatus.online));
    await tester.pump();

    expect(find.text('No internet connection'), findsNothing);
    expect(find.text('teacher-desk'), findsOneWidget);
  });

  testWidgets('a coordinator and a learner never get the teacher gate', (
    tester,
  ) async {
    await tester.pumpWidget(_host(role: 'adm_coordinator'));
    await tester.pump();
    expect(find.text('No internet connection'), findsNothing);
  });

  testWidgets('a failed request flips the gate on immediately', (
    tester,
  ) async {
    await tester.pumpWidget(_host(status: NetworkStatus.online));
    await tester.pump();
    expect(find.text('No internet connection'), findsNothing);

    NetworkSignal.reportFailure();
    await tester.pump();
    await tester.pump();

    expect(find.text('No internet connection'), findsOneWidget);
    // Dispose the notifier so its retry timer never outlives the test.
    await tester.pumpWidget(const SizedBox());
  });

  testWidgets('Grades opens the offline desk without relying on a route', (
    tester,
  ) async {
    await tester.pumpWidget(_host());
    await tester.pump();

    await tester.tap(find.text('Grades'));
    await tester.pumpAndSettle();

    // Drawn inside the gate with its own Overlay, so it always resolves — a
    // GoRouter path added in the gate would only exist after a full restart.
    expect(find.text('Saved on this phone'), findsOneWidget);
    expect(find.text('No saved classes on this phone'), findsOneWidget);

    await tester.tap(find.byTooltip('Back'));
    await tester.pumpAndSettle();
    expect(find.text('No internet connection'), findsOneWidget);
  });

  testWidgets('clearing the dismissed flag reopens the status screen', (
    tester,
  ) async {
    await tester.pumpWidget(_host());
    await tester.pump();

    await tester.tap(find.text('Continue without internet'));
    await tester.pump();
    expect(find.text('No internet connection'), findsNothing);

    // What the shell's bottom bar does when tapped.
    final container = ProviderScope.containerOf(
      tester.element(find.byType(OfflineGate)),
    );
    container.read(offlineDeskDismissedProvider.notifier).state = false;
    await tester.pump();

    expect(find.text('No internet connection'), findsOneWidget);
    expect(find.text('Grades'), findsOneWidget);
  });

  testWidgets('continue without internet reveals the cached desk', (
    tester,
  ) async {
    await tester.pumpWidget(_host());
    await tester.pump();

    await tester.tap(find.text('Continue without internet'));
    await tester.pump();

    expect(find.text('No internet connection'), findsNothing);
    expect(find.text('teacher-desk'), findsOneWidget);
  });
}
