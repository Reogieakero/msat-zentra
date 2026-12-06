import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:hive_flutter/hive_flutter.dart';
import 'package:zentra_mobile/core/api_client.dart';
import 'package:zentra_mobile/core/config.dart';
import 'package:zentra_mobile/core/connectivity.dart';
import 'package:zentra_mobile/features/auth/first_time_gate.dart';

/// Fast, deterministic stand-in for "no network": every request fails with a
/// connection error instead of waiting on a real socket.
class _OfflineAdapter implements HttpClientAdapter {
  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    throw DioException.connectionError(
      requestOptions: options,
      reason: 'offline',
    );
  }

  @override
  void close({bool force = false}) {}
}

Widget _app() {
  final client = ApiClient();
  // The auth interceptor reads secure storage, which has no plugin in widget
  // tests; the offline gate never needs a token.
  client.dio.interceptors.clear();
  client.dio.httpClientAdapter = _OfflineAdapter();
  final router = GoRouter(
    initialLocation: '/gate',
    routes: [
      GoRoute(path: '/gate', builder: (_, _) => const FirstTimeGate()),
      GoRoute(
        path: '/workspace/overview',
        builder: (_, _) => const Scaffold(body: Text('overview-desk')),
      ),
    ],
  );
  return ProviderScope(
    overrides: [
      apiClientProvider.overrideWithValue(client),
      connectivityCheckProvider.overrideWithValue(() async => false),
    ],
    child: MaterialApp.router(routerConfig: router),
  );
}

void _storeSnapshot(Map<String, dynamic> snapshot) {
  Hive.box(AppConfig.termScopeBox).put('schoolYearId', 'year-1');
  Hive.box(AppConfig.portalBox).put('userId', 'user-1');
  Hive.box(AppConfig.portalBox).put('gateSnapshot.user-1.year-1', snapshot);
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  setUpAll(() async {
    await Hive.openBox(AppConfig.portalBox, bytes: Uint8List(0));
    await Hive.openBox(AppConfig.termScopeBox, bytes: Uint8List(0));
  });

  setUp(() async {
    await Hive.box(AppConfig.portalBox).clear();
    await Hive.box(AppConfig.termScopeBox).clear();
  });

  tearDownAll(() async {
    await Hive.close();
  });

  testWidgets('a verified teacher opens the workspace with no network', (
    tester,
  ) async {
    _storeSnapshot({
      'linked': true,
      'teacherName': 'Ana Reyes',
      'verified': true,
      'isAdviser': true,
    });

    await tester.pumpWidget(_app());
    await tester.pump();
    await tester.pumpAndSettle();

    expect(find.text('overview-desk'), findsOneWidget);
  });

  testWidgets('an unverified teacher still sees the verify screen offline', (
    tester,
  ) async {
    _storeSnapshot({
      'linked': true,
      'teacherName': 'Ana Reyes',
      'verified': false,
      'isAdviser': false,
    });

    await tester.pumpWidget(_app());
    await tester.pump();
    await tester.pumpAndSettle();

    expect(find.text('Opening this term'), findsWidgets);
    expect(find.textContaining('You are offline.'), findsOneWidget);
    expect(find.text('overview-desk'), findsNothing);
  });

  testWidgets('no snapshot and no network keeps the retryable error', (
    tester,
  ) async {
    await tester.pumpWidget(_app());
    // The failing request resolves asynchronously; no pumpAndSettle because
    // the auth scaffold keeps its own scheduling alive.
    for (var i = 0; i < 6; i++) {
      await tester.pump(const Duration(milliseconds: 200));
    }

    expect(find.text('overview-desk'), findsNothing);
    expect(find.textContaining('couldn’t connect'), findsOneWidget);
  });
}
