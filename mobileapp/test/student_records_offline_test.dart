// Learner Grade Record / Attendance Record offline-first behaviour.
//
// Both detail screens are outside the portal shell, so they are the ones that
// used to go blank after an app restart. They must paint the saved record with
// the offline pill, and say "connect once" when nothing was ever saved.

import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:hive_flutter/hive_flutter.dart';
import 'package:zentra_mobile/core/api_client.dart';
import 'package:zentra_mobile/core/cache/cache_interceptor.dart';
import 'package:zentra_mobile/core/cache/query_cache.dart';
import 'package:zentra_mobile/core/config.dart';
import 'package:zentra_mobile/features/student/student_subject_attendance_page.dart';
import 'package:zentra_mobile/features/student/student_subject_record_page.dart';

const _storeBox = 'zentra.test.learner.records.query';

const _term = {
  'id': 'term-1',
  'termNumber': 1,
  'schoolYearId': 'sy-1',
  'schoolYearName': '2026-2027',
  'startDate': '2026-11-02',
  'endDate': '2027-02-12',
};

const _record = {
  'subject': {'id': 'subject-1', 'name': 'Mathematics', 'code': 'MATH7'},
  'section': {'name': 'Rizal', 'gradeLevel': 'Grade 7'},
  'term': _term,
  'components': [
    {
      'id': 'c1',
      'type': 'WRITTEN_WORK',
      'label': 'Written Work',
      'weight': 40,
      'earned': 18,
      'possible': 20,
      'percentage': 90,
      'assessments': [
        {
          'id': 'a1',
          'title': 'Quiz 1',
          'maxScore': 20,
          'dateGiven': '2026-11-10',
          'rawScore': 18,
          'percentage': 90,
        },
      ],
    },
  ],
  'final': {'computedAverage': 88.5, 'transmutedGrade': 92, 'isFinal': false},
};

const _attendance = {
  'subject': {'id': 'subject-1', 'name': 'Mathematics', 'code': 'MATH7'},
  'section': {'name': 'Rizal', 'gradeLevel': 'Grade 7'},
  'term': _term,
  'summary': {
    'rate': 0.8,
    'present': 4,
    'absent': 1,
    'late': 0,
    'excused': 0,
    'total': 5,
    'isRisk': false,
  },
  'log': [
    {'id': 'r1', 'date': '2026-11-10', 'slot': 1, 'session': 'AM', 'status': 'present'},
  ],
  'heatmap': {
    'startDate': '2026-11-02',
    'endDate': '2026-11-30',
    'days': [
      {'date': '2026-11-10', 'state': 'present'},
    ],
  },
};

class RecordsAdapter implements HttpClientAdapter {
  bool offline = false;
  final paths = <String>[];

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    paths.add(options.path);
    if (offline) {
      throw DioException.connectionError(
        requestOptions: options,
        reason: 'offline',
      );
    }
    final data = options.path.endsWith('/record') ? _record : _attendance;
    return ResponseBody.fromString(
      jsonEncode(data),
      200,
      headers: {
        Headers.contentTypeHeader: ['application/json'],
      },
    );
  }

  @override
  void close({bool force = false}) {}
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  late QueryCache cache;
  late ApiClient api;
  late RecordsAdapter adapter;

  setUpAll(() async {
    await Hive.openBox(_storeBox, bytes: Uint8List(0));
    await Hive.openBox(AppConfig.portalBox, bytes: Uint8List(0));
    await Hive.openBox(AppConfig.termScopeBox, bytes: Uint8List(0));
  });

  setUp(() async {
    await Hive.box(_storeBox).clear();
    final portal = Hive.box(AppConfig.portalBox);
    portal.put('userId', 'learner-1');
    portal.put('role', 'student');
    cache = QueryCache(
      box: Hive.box(_storeBox),
      portalBox: portal,
      termBox: Hive.box(AppConfig.termScopeBox),
      schema: 1,
    );
    QueryCache.install(cache);
    api = ApiClient();
    api.dio.interceptors.clear();
    api.dio.interceptors.add(CacheInterceptor(cache, api.dio));
    adapter = RecordsAdapter();
    api.dio.httpClientAdapter = adapter;
  });

  tearDown(() {
    QueryCache.install(null);
    api.dio.close();
  });

  tearDownAll(() async {
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(
          const MethodChannel('dev.fluttercommunity.plus/connectivity'),
          null,
        );
    await Hive.close();
  });

  Future<void> mockConnectivity(List<String> result) async {
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(
          const MethodChannel('dev.fluttercommunity.plus/connectivity'),
          (call) async => result,
        );
  }

  Future<void> pumpPage(WidgetTester tester, Widget page) async {
    // These screens are root routes in the real app, and they ask GoRouter
    // whether they can pop, so the test has to provide one.
    final router = GoRouter(routes: [GoRoute(path: '/', builder: (_, _) => page)]);
    addTearDown(router.dispose);
    await tester.pumpWidget(
      ProviderScope(
        overrides: [apiClientProvider.overrideWithValue(api)],
        child: MaterialApp.router(routerConfig: router),
      ),
    );
    await tester.pumpAndSettle();
  }

  setUp(() {
    // A tall surface keeps the record cards off the 800x600 test edge.
    final view = TestWidgetsFlutterBinding.instance.platformDispatcher.views.first;
    view.physicalSize = const Size(900, 2400);
    view.devicePixelRatio = 1;
    addTearDown(view.resetPhysicalSize);
    addTearDown(view.resetDevicePixelRatio);
  });

  testWidgets('a saved Grade Record opens offline after an app restart', (
    tester,
  ) async {
    await mockConnectivity(['wifi']);
    await pumpPage(
      tester,
      const StudentSubjectRecordPage(subjectId: 'subject-1'),
    );
    expect(find.text('Mathematics'), findsOneWidget);
    expect(find.textContaining('Not yet finalized'), findsOneWidget);
    expect(find.text('92'), findsOneWidget);
    expect(adapter.paths, contains('/api/student/subjects/subject-1/record'));

    // App restart with no signal: the provider is rebuilt, the adapter is gone
    // and only the disk copy is left.
    adapter.offline = true;
    cache.markResumed(); // force the stale/fallback path, not a fresh hit
    await mockConnectivity(['none']);
    await tester.pumpWidget(const SizedBox.shrink());
    await pumpPage(
      tester,
      const StudentSubjectRecordPage(subjectId: 'subject-1'),
    );

    expect(find.text('Mathematics'), findsOneWidget);
    expect(find.text('Term Grade'), findsOneWidget);
    expect(find.byKey(const ValueKey('offline-notice')), findsOneWidget);
  });

  testWidgets('a saved Attendance Record opens offline after an app restart', (
    tester,
  ) async {
    await mockConnectivity(['wifi']);
    await pumpPage(
      tester,
      const StudentSubjectAttendancePage(subjectId: 'subject-1'),
    );
    expect(find.text('Mathematics'), findsOneWidget);
    expect(
      adapter.paths,
      contains('/api/student/subjects/subject-1/attendance'),
    );

    adapter.offline = true;
    cache.markResumed();
    await mockConnectivity(['none']);
    await tester.pumpWidget(const SizedBox.shrink());
    await pumpPage(
      tester,
      const StudentSubjectAttendancePage(subjectId: 'subject-1'),
    );

    expect(find.text('Mathematics'), findsOneWidget);
    expect(find.text('Attendance heatmap'), findsOneWidget);
    expect(find.byKey(const ValueKey('offline-notice')), findsOneWidget);
  });

  testWidgets('a guardian reads the same saved record offline', (tester) async {
    Hive.box(AppConfig.portalBox).put('role', 'parent');
    await mockConnectivity(['wifi']);
    await pumpPage(
      tester,
      const StudentSubjectRecordPage(subjectId: 'subject-1', childId: 'child-1'),
    );
    expect(
      adapter.paths,
      contains('/api/parent/children/child-1/subjects/subject-1/record'),
    );

    adapter.offline = true;
    cache.markResumed();
    await mockConnectivity(['none']);
    await tester.pumpWidget(const SizedBox.shrink());
    await pumpPage(
      tester,
      const StudentSubjectRecordPage(subjectId: 'subject-1', childId: 'child-1'),
    );

    expect(find.text('Mathematics'), findsOneWidget);
    expect(find.byKey(const ValueKey('offline-notice')), findsOneWidget);
  });

  testWidgets('a record that was never saved asks to connect once', (
    tester,
  ) async {
    adapter.offline = true;
    await mockConnectivity(['none']);
    await pumpPage(
      tester,
      const StudentSubjectRecordPage(subjectId: 'subject-9'),
    );

    expect(
      find.textContaining('Nothing is saved on this device yet'),
      findsOneWidget,
    );
    // It is not a generic connection failure.
    expect(find.textContaining('We couldn’t connect'), findsNothing);
  });
}
