import 'dart:async';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:hive_flutter/hive_flutter.dart';
import 'package:zentra_mobile/core/api_client.dart';
import 'package:zentra_mobile/core/config.dart';
import 'package:zentra_mobile/core/session.dart';
import 'package:zentra_mobile/design/theme.dart';
import 'package:zentra_mobile/features/adviser/schedule_timing.dart';
import 'package:zentra_mobile/features/workspace/attendance_data.dart';
import 'package:zentra_mobile/features/workspace/workspace_attendance_page.dart';
import 'package:zentra_mobile/shared/models.dart';

final config = <String, dynamic>{
  'startTime': '07:00',
  'periodMins': 60,
  'lunch': {'afterPeriod': 4, 'mins': 60},
  'morningRecess': {'afterPeriod': 2, 'mins': 15, 'enabled': false},
  'afternoonRecess': {'afterPeriod': 6, 'mins': 15, 'enabled': false},
};

class TestTerm extends TermNotifier {
  TestTerm() {
    state = term('term');
  }
  static Term term(String id) => Term(
    id: id,
    schoolYearId: 'year',
    schoolYearName: '2026–2027',
    termNumber: 1,
  );
  @override
  Future<void> select(Term term) async {
    state = term;
  }
}

class AttendanceApi extends ApiClient {
  AttendanceApi() {
    dio.interceptors.clear();
    dio.interceptors.add(
      InterceptorsWrapper(
        onRequest: (o, h) async {
          requests.add(o);
          Object data;
          if (o.path.endsWith('/teachers/me')) {
            data = {
              'teacherName': linked
                  ? {'id': 'teacher', 'name': 'Teacher'}
                  : null,
              'termGrant': entered ? {'attendanceVerified': verified} : null,
            };
          } else if (o.path == '/api/teacher/my-load') {
            data = {
              'config': config,
              'slots': [
                for (final period in [0, 1])
                  {
                    'day': 2,
                    'period': period,
                    'status': 'APPROVED',
                    'section': {
                      'id': 'section',
                      'name': 'Arts',
                      'gradeLevel': 'G7',
                    },
                    'subject': {'id': 'subject', 'name': 'Mathematics'},
                  },
                {
                  'day': 2,
                  'period': 3,
                  'status': 'DRAFT',
                  'section': {'id': 'section', 'name': 'Arts'},
                  'subject': {'id': 'draft', 'name': 'Draft subject'},
                },
                if (extraSection)
                  {
                    'day': 3,
                    'period': 0,
                    'status': 'APPROVED',
                    'section': {'id': 'science', 'name': 'Science'},
                    'subject': {'id': 'physics', 'name': 'Physics'},
                  },
              ],
            };
          } else if (o.path.endsWith('/advisory/sections')) {
            data = {
              'advisorySections': advisory
                  ? [
                      {'id': 'section'},
                    ]
                  : [],
            };
          } else if (o.path.endsWith('/section-roster')) {
            if (holdRoster != null) await holdRoster!.future;
            data = {
              'sectionId': 'section',
              'termId': 'term',
              'students':
                  extraRoster ??
                  [
                    {
                      'studentId': 'roster:r1',
                      'name': 'Juan Dela Cruz',
                      'lrn': '111',
                    },
                    {'studentId': 'student', 'name': 'Ana Reyes', 'lrn': '222'},
                    {
                      'studentId': 'adm',
                      'name': 'Mira Luna',
                      'lrn': '333',
                      'admExempt': true,
                    },
                  ],
            };
          } else if (o.path.endsWith('/subject-days')) {
            data = {
              'termId': 'term',
              'termStart': '2026-11-01T00:00:00.000Z',
              'termEnd': '2026-12-31T23:59:59.000Z',
              'records': [],
            };
          } else if (o.path.endsWith('/subjects')) {
            data = {
              'subjects': omitOffer
                  ? []
                  : [
                      {
                        'subjectId': 'subject',
                        'canMark': !takenByOther,
                        'takenByOther': takenByOther,
                        'isMine': !takenByOther,
                        'assignmentId': 'other-assignment',
                        'myAssignmentId': takenByOther ? null : 'mine',
                      },
                    ],
            };
          } else if (o.path.endsWith('/advisory/attendance')) {
            if (failMarks) {
              h.reject(error(o));
              return;
            }
            data = {
              'marks': [
                for (final m in marks.entries)
                  {'studentId': m.key, 'status': m.value},
              ],
              'mine': mine,
              'submittedBy': mine ? null : {'name': 'Other teacher'},
            };
          } else if (o.path.endsWith('/verify-attendance')) {
            verified = true;
            data = {'verified': true};
          } else if (o.path.endsWith('/bulk')) {
            if (holdSave != null) await holdSave!.future;
            if (failSave ||
                requests.where((r) => r.path.endsWith('/bulk')).length ==
                    failSaveNumber) {
              h.reject(error(o));
              return;
            }
            final rows = (o.data as Map)['records'] as List;
            for (final row in rows) {
              marks[row['studentId'] as String] = row['status'] as String;
            }
            data = {'count': rows.length};
          } else {
            h.reject(error(o));
            return;
          }
          h.resolve(Response(requestOptions: o, statusCode: 200, data: data));
        },
      ),
    );
  }
  DioException error(RequestOptions o) => DioException(
    requestOptions: o,
    type: DioExceptionType.badResponse,
    response: Response(
      requestOptions: o,
      statusCode: 503,
      data: {
        'error': {'code': 'INTERNAL_ERROR', 'message': 'PRIVATE_DIAGNOSTIC'},
      },
    ),
  );
  bool linked = true, entered = true, verified = true, advisory = false;
  bool mine = true, failMarks = false, failSave = false, extraSection = false;
  bool omitOffer = false, takenByOther = false;
  Completer<void>? holdRoster, holdSave;
  List<Map<String, dynamic>>? extraRoster;
  int? failSaveNumber;
  final marks = <String, String>{};
  final requests = <RequestOptions>[];
}

Future<ProviderContainer> mount(
  WidgetTester tester,
  AttendanceApi api, {
  double width = 390,
  double scale = 1,
  DateTime? now,
}) async {
  tester.view.devicePixelRatio = 1;
  tester.view.physicalSize = Size(width, 900);
  addTearDown(tester.view.resetPhysicalSize);
  addTearDown(tester.view.resetDevicePixelRatio);
  final container = ProviderContainer(
    overrides: [
      apiClientProvider.overrideWithValue(api),
      termProvider.overrideWith((_) => TestTerm()),
      schoolYearsProvider.overrideWith(
        (_) async => [
          SchoolYear(
            id: 'year',
            name: '2026–2027',
            isActive: true,
            terms: [
              Term(
                id: 'term',
                schoolYearId: 'year',
                schoolYearName: '2026–2027',
                termNumber: 1,
                startDate: DateTime.utc(2026, 11, 1),
                endDate: DateTime.utc(2026, 12, 31),
              ),
              Term(
                id: 'different',
                schoolYearId: 'year',
                schoolYearName: '2026–2027',
                termNumber: 2,
                startDate: DateTime.utc(2027, 1, 1),
                endDate: DateTime.utc(2027, 3, 31),
              ),
            ],
          ),
        ],
      ),
      attendanceClockProvider.overrideWithValue(
        () => now ?? DateTime.utc(2026, 11, 17, 0, 30),
      ),
      overviewProvider.overrideWith((_) async => {}),
      overviewSecondaryProvider.overrideWith((_) async => {}),
    ],
  );
  addTearDown(container.dispose);
  addTearDown(() => api.dio.close(force: true));
  await tester.pumpWidget(
    UncontrolledProviderScope(
      container: container,
      child: MaterialApp(
        theme: zWorkspaceTheme(),
        builder: (context, child) => MediaQuery(
          data: MediaQuery.of(context)
              .copyWith(textScaler: TextScaler.linear(scale)),
          child: child!,
        ),
        home: const Scaffold(body: WorkspaceAttendancePage()),
      ),
    ),
  );
  await tester.pumpAndSettle();
  return container;
}

Future<void> openSheet(WidgetTester tester) async {
  final card = find.byKey(const ValueKey('attendance-class-section|subject'));
  await tester.ensureVisible(card);
  await tester.pumpAndSettle();
  await tester.tap(card);
  await tester.pumpAndSettle();
}

Finder mark(String id, String status) =>
    find.byKey(ValueKey('attendance-$id-$status'));
Future<void> pick(WidgetTester tester, String id, String status) async {
  await tester.ensureVisible(mark(id, status));
  await tester.tap(mark(id, status));
  await tester.pumpAndSettle();
}

Future<void> save(WidgetTester tester) async {
  await tester.tap(find.text('Review changes'));
  await tester.pumpAndSettle();
  await tester.tap(find.text('Save attendance'));
  await tester.pumpAndSettle();
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  var offline = false;
  const connectivity = MethodChannel('dev.fluttercommunity.plus/connectivity');
  setUpAll(() async {
    await Hive.openBox(AppConfig.termScopeBox, bytes: Uint8List(0));
    await Hive.openBox(AppConfig.cacheBox, bytes: Uint8List(0));
    await Hive.openBox(AppConfig.outboxBox, bytes: Uint8List(0));
  });
  setUp(() async {
    offline = false;
    await Hive.box(AppConfig.cacheBox).clear();
    await Hive.box(AppConfig.outboxBox).clear();
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(
          connectivity,
          (_) async => [offline ? 'none' : 'wifi'],
        );
  });
  tearDownAll(() async {
    await Hive.close();
  });

  // The offer read must not be a second, stricter source of truth than the
  // save endpoint: mobile mirrors the web desk (only `takenByOther` locks) and
  // revalidates the gate reads so a link/advisory change made on the web
  // reaches this device instead of waiting out the read cache.
  group('sheet gating mirrors the web desk', () {
    Future<(AttendanceSheet, AttendanceApi)> openSheetFor({
      bool omitOffer = false,
      bool takenByOther = false,
    }) async {
      final api = AttendanceApi()
        ..omitOffer = omitOffer
        ..takenByOther = takenByOther;
      final service = AttendanceService(api);
      final access = await service.access();
      final pair = access.pairs.firstWhere((p) => p.key == 'section|subject');
      final sheet = await service.sheet(
        access,
        pair,
        '2026-11-17',
        DateTime.utc(2026, 11, 17, 0, 30),
      );
      return (sheet, api);
    }

    test('a timetable-linked subject without an offer row stays markable',
        () async {
      expect((await openSheetFor(omitOffer: true)).$1.canMark, isTrue);
    });

    test('a subject the server says is held by another teacher locks',
        () async {
      expect((await openSheetFor(takenByOther: true)).$1.canMark, isFalse);
    });

    test('the gate reads are strict and revalidated', () async {
      final (_, api) = await openSheetFor();
      final me = api.requests.lastWhere((r) => r.path.endsWith('/teachers/me'));
      expect(me.extra['cache'], 'reload');
      final load =
          api.requests.lastWhere((r) => r.path == '/api/teacher/my-load');
      expect(load.queryParameters['strict'], '1');
      expect(load.extra['cache'], 'reload');
      for (final path in [
        '/api/teacher/advisory/sections',
        '/api/attendance/subjects',
        '/api/attendance/subject-days',
      ]) {
        expect(
          api.requests.lastWhere((r) => r.path == path).extra['cache'],
          'reload',
        );
      }
    });
  });

  test('PH date and schedule gates match web live/past/week/term rules', () {
    final pair = AttendancePair('s', 'Arts', 'u', 'Math')
      ..slots.addAll([(day: 2, period: 0), (day: 2, period: 1)]);
    final timing = SchoolDayConfig.fromJson(config);
    AttendanceGate gate(String date, DateTime now) =>
        attendanceGate(pair, timing, date, '2026-11-01', '2026-12-31', now);
    final now = DateTime.utc(2026, 11, 17, 0, 30); // PH 08:30, period 2
    expect(gate('2026-11-17', now).slot, 2);
    expect(gate('2026-11-17', now).locked, false);
    expect(gate('2026-11-17', DateTime.utc(2026, 11, 16, 22)).locked, true);
    expect(gate('2026-11-17', DateTime.utc(2026, 11, 17, 2)).pastDue, true);
    expect(gate('2026-11-10', now).locked, true);
    expect(gate('2026-11-24', now).locked, true);
    expect(gate('2026-11-18', now).locked, true);
    expect(gate('2027-01-05', now).locked, true);
    expect(
      attendanceDay(philippineTime(DateTime.utc(2026, 11, 16, 17))),
      '2026-11-17',
    );
    final thursday = DateTime.utc(2026, 11, 19, 1);
    expect(gate('2026-11-17', thursday).locked, false);
    expect(gate('2026-11-17', thursday).slot, 1);
  });

  test('no-class days gate the sheet instead of opening an editable meetup', () {
    final pair = AttendancePair('s', 'Arts', 'u', 'Math')
      ..slots.addAll([(day: 2, period: 0), (day: 2, period: 1)]);
    final timing = SchoolDayConfig.fromJson(config);
    const whole = NoClassDayInfo(
      date: '2026-11-17',
      scope: 'whole_day',
      reason: 'Typhoon',
    );
    const am = NoClassDayInfo(date: '2026-11-17', scope: 'am', reason: 'Inset');
    const pm = NoClassDayInfo(date: '2026-11-17', scope: 'pm', reason: 'Inset');
    final now = DateTime.utc(2026, 11, 17, 0, 30);

    final gate = attendanceGate(
      pair,
      timing,
      '2026-11-17',
      '2026-11-01',
      '2026-12-31',
      now,
      noClass: whole,
    );
    expect(gate.locked, isTrue);
    expect(gate.message, 'No class on 2026-11-17 — Typhoon');

    // Both meetups sit before the lunch break, so an AM cancellation cancels
    // the subject's whole day while a PM one does not.
    final amHit = noClassForDate(const [am], '2026-11-17', pair.slots, timing);
    final pmHit = noClassForDate(const [pm], '2026-11-17', pair.slots, timing);
    expect(amHit, isNotNull);
    expect(pmHit, isNull);
    expect(
      attendanceGate(
        pair,
        timing,
        '2026-11-17',
        '2026-11-01',
        '2026-12-31',
        now,
        noClass: amHit,
      ).message,
      'No class on 2026-11-17 (AM only) — Inset',
    );
    expect(
      attendanceGate(
        pair,
        timing,
        '2026-11-17',
        '2026-11-01',
        '2026-12-31',
        now,
        noClass: pmHit,
      ).locked,
      false,
    );
  });

  for (final linked in [false, true]) {
    testWidgets('code/entry gate prevents loading classes: linked=$linked', (
      tester,
    ) async {
      final api = AttendanceApi()
        ..linked = linked
        ..entered = false;
      await mount(tester, api);
      expect(
        find.text(linked ? 'Enter your school year' : 'Enter your link code'),
        linked ? findsOneWidget : findsWidgets,
      );
      expect(api.requests.any((r) => r.path == '/api/teacher/my-load'), false);
    });
  }

  test(
    'attendance reads published load and timing through the web endpoint',
    () async {
      final api = AttendanceApi()..advisory = true;
      addTearDown(() => api.dio.close(force: true));
      final access = await AttendanceService(api).access();
      expect(access.pairs, hasLength(1));
      expect(access.pairs.single.subjectName, 'Mathematics');
      expect(access.pairs.single.slots, hasLength(2));
      expect(access.config, isNotNull);
      expect(access.advisoryIds, contains('section'));
      expect(
        api.requests.where((r) => r.path == '/api/teacher/my-load'),
        hasLength(1),
      );
      expect(
        api.requests.any(
          (r) =>
              r.path == '/api/teacher/schedule/my-slots' ||
              r.path == '/api/teacher/schedule/config',
        ),
        isFalse,
      );
    },
  );

  testWidgets('class list matches Gradebook and hides date controls', (
    tester,
  ) async {
    await mount(tester, AttendanceApi());
    expect(find.text('Showing 1 records'), findsOneWidget);
    expect(find.byKey(const ValueKey('attendance-class-date')), findsNothing);
    expect(find.text('Today'), findsNothing);
    expect(find.text('G7'), findsOneWidget);
    expect(find.text('2 weekly meetups'), findsNothing);
    expect(find.text('Weekly Meetups'), findsOneWidget);
    // Compact footer: one line per distinct time, days combined.
    expect(find.text('Tue · 7:00–8:00 AM'), findsOneWidget);
    expect(find.text('Tue · 8:00–9:00 AM'), findsOneWidget);
  });

  testWidgets('class screen lists every section without a section filter', (
    tester,
  ) async {
    final api = AttendanceApi()..extraSection = true;
    await mount(tester, api);
    expect(find.text('Mathematics'), findsOneWidget);
    expect(find.text('Showing 2 records'), findsOneWidget);
    expect(find.text('Physics'), findsOneWidget);
    // The desk no longer offers a section filter; every published class shows.
    expect(find.text('All sections'), findsNothing);
  });

  testWidgets('class list sorts alphabetically and search can be cleared', (
    tester,
  ) async {
    await mount(tester, AttendanceApi()..extraSection = true);
    final ascendingY = tester.getTopLeft(find.text('Mathematics')).dy;
    expect(ascendingY, lessThan(tester.getTopLeft(find.text('Physics')).dy));
    await tester.tap(find.text('Name (A-Z)'));
    await tester.pumpAndSettle();
    expect(find.text('Name (Z-A)'), findsOneWidget);
    expect(
      tester.getTopLeft(find.text('Physics')).dy,
      lessThan(tester.getTopLeft(find.text('Mathematics')).dy),
    );
    await tester.enterText(
      find.widgetWithText(TextField, 'Search subject or section'),
      'nothing',
    );
    await tester.pumpAndSettle();
    await tester.tap(find.byTooltip('Clear search'));
    await tester.pumpAndSettle();
    expect(find.text('Showing 2 records'), findsOneWidget);
    expect(find.text('Weekly Meetups'), findsOneWidget);
  });

  testWidgets('the class screen opens today within the selected term', (
    tester,
  ) async {
    final api = AttendanceApi();
    await mount(tester, api);
    final card = find.byKey(const ValueKey('attendance-class-section|subject'));
    await tester.ensureVisible(card);
    await tester.pumpAndSettle();
    await tester.tap(card);
    await tester.pumpAndSettle();
    expect(
      api.requests
          .lastWhere((r) => r.path.endsWith('/advisory/attendance'))
          .queryParameters['date'],
      '2026-11-17T00:00:00Z',
    );
    expect(tester.takeException(), isNull);
  });

  testWidgets('an out-of-term clock is clamped into the selected term', (
    tester,
  ) async {
    final api = AttendanceApi();
    await mount(tester, api, now: DateTime.utc(2027, 2, 1, 0, 30));
    expect(find.text('Showing 1 records'), findsOneWidget);
    await openSheet(tester);
    expect(
      api.requests
          .lastWhere((r) => r.path.endsWith('/advisory/attendance'))
          .queryParameters['date'],
      '2026-12-31T00:00:00Z',
    );
  });

  testWidgets(
    'deduplicates classes and uses roster, actual slot and dirty-only web payload',
    (tester) async {
      final api = AttendanceApi();
      await mount(tester, api);
      expect(find.text('Mathematics'), findsOneWidget);
      expect(find.text('Draft subject'), findsNothing);
      await openSheet(tester);
      expect(find.byType(AppBar), findsOneWidget);
      expect(find.text('Dela Cruz, Juan'), findsOneWidget);
      expect(find.text('Unmarked'), findsWidgets);
      expect(mark('adm', 'present'), findsNothing);
      expect(
        api.requests
            .lastWhere((r) => r.path.endsWith('/advisory/attendance'))
            .queryParameters['slot'],
        2,
      );
      await pick(tester, 'roster:r1', 'present');
      await save(tester);
      final post = api.requests.singleWhere((r) => r.path.endsWith('/bulk'));
      expect(post.data, {
        'sectionId': 'section',
        'termId': 'term',
        'date': '2026-11-17T00:00:00Z',
        'subjectId': 'subject',
        'slot': 2,
        'assignmentId': 'mine',
        'records': [
          {'studentId': 'roster:r1', 'status': 'present'},
        ],
      });
      expect(find.text('1 attendance marks saved.'), findsOneWidget);
      expect(find.text('0 changed · 0 queued'), findsOneWidget);
    },
  );

  testWidgets('marks failure never produces an editable all-Present sheet', (
    tester,
  ) async {
    final api = AttendanceApi()..failMarks = true;
    await mount(tester, api);
    await openSheet(tester);
    expect(mark('roster:r1', 'present'), findsNothing);
    expect(find.textContaining('PRIVATE_DIAGNOSTIC'), findsNothing);
    expect(api.requests.any((r) => r.method == 'POST'), false);
  });

  testWidgets('another teacher owns the sheet: no editing or save', (
    tester,
  ) async {
    final api = AttendanceApi()..mine = false;
    await mount(tester, api);
    await openSheet(tester);
    expect(find.textContaining('Other teacher'), findsOneWidget);
    expect(
      tester.widget<OutlinedButton>(mark('roster:r1', 'present')).onPressed,
      isNull,
    );
    expect(
      tester
          .widget<FilledButton>(
            find.widgetWithText(FilledButton, 'Review changes'),
          )
          .onPressed,
      isNull,
    );
  });

  testWidgets(
    'failed saves retain draft for retry and only explicit changes are sent',
    (tester) async {
      final api = AttendanceApi()..failSave = true;
      await mount(tester, api);
      await openSheet(tester);
      await pick(tester, 'roster:r1', 'late');
      await save(tester);
      expect(find.text('1 changed · 0 queued'), findsOneWidget);
      expect(find.textContaining('PRIVATE_DIAGNOSTIC'), findsNothing);
      api.failSave = false;
      await save(tester);
      expect(find.text('0 changed · 0 queued'), findsOneWidget);
      expect(api.requests.where((r) => r.path.endsWith('/bulk')), hasLength(2));
    },
  );

  testWidgets('Back keeps a scoped draft and refresh does not overwrite it', (
    tester,
  ) async {
    final api = AttendanceApi();
    await mount(tester, api);
    await openSheet(tester);
    await pick(tester, 'roster:r1', 'excused');
    api.marks['student'] = 'present';
    await tester.tap(find.byTooltip('Refresh attendance'));
    await tester.pumpAndSettle();
    expect(find.text('1 changed · 0 queued'), findsOneWidget);
    await tester.tap(find.byTooltip('Back'));
    await tester.pumpAndSettle();
    await openSheet(tester);
    expect(find.text('1 changed · 0 queued'), findsOneWidget);
    await save(tester);
    expect(
      (api.requests.lastWhere((r) => r.path.endsWith('/bulk')).data
          as Map)['records'],
      [
        {'studentId': 'roster:r1', 'status': 'excused'},
      ],
    );
  });

  testWidgets('offline saves queue and newer edits keep FIFO after reconnect', (
    tester,
  ) async {
    final api = AttendanceApi();
    await mount(tester, api);
    await openSheet(tester);
    await pick(tester, 'roster:r1', 'present');
    offline = true;
    await save(tester);
    expect(find.text('0 changed · 1 queued'), findsOneWidget);
    offline = false;
    await pick(tester, 'roster:r1', 'late');
    await save(tester);
    final ops = Hive.box(AppConfig.outboxBox).values.toList();
    expect(ops, hasLength(2));
    expect(ops[0]['body']['records'][0]['status'], 'present');
    expect(ops[1]['body']['records'][0]['status'], 'late');
    expect(api.requests.where((r) => r.path.endsWith('/bulk')), isEmpty);
  });

  testWidgets('ownership is rechecked after review before posting', (
    tester,
  ) async {
    final api = AttendanceApi();
    await mount(tester, api);
    await openSheet(tester);
    await pick(tester, 'roster:r1', 'absent');
    await tester.tap(find.text('Review changes'));
    await tester.pumpAndSettle();
    api.mine = false;
    await tester.tap(find.text('Save attendance'));
    await tester.pumpAndSettle();
    expect(api.requests.where((r) => r.path.endsWith('/bulk')), isEmpty);
    expect(find.text('1 changed · 0 queued'), findsOneWidget);
  });

  testWidgets('term changes lock the sheet and reject stale confirmation', (
    tester,
  ) async {
    final api = AttendanceApi();
    final container = await mount(tester, api);
    await openSheet(tester);
    await pick(tester, 'roster:r1', 'present');
    await tester.tap(find.text('Review changes'));
    await tester.pumpAndSettle();
    await container
        .read(termProvider.notifier)
        .select(TestTerm.term('different'));
    await tester.pump();
    await tester.tap(find.text('Save attendance'));
    await tester.pumpAndSettle();
    expect(api.requests.where((r) => r.path.endsWith('/bulk')), isEmpty);
    expect(find.textContaining('selected term changed'), findsOneWidget);
  });

  testWidgets('advisory-only grant cannot mark non-advisory classes', (
    tester,
  ) async {
    final api = AttendanceApi()..verified = false;
    await mount(tester, api);
    await openSheet(tester);
    expect(find.text('Verify teacher code'), findsOneWidget);
    expect(
      tester.widget<OutlinedButton>(mark('roster:r1', 'present')).onPressed,
      isNull,
    );
  });

  testWidgets(
    'adviser can mark own advisory with unverified attendance grant',
    (tester) async {
      final api = AttendanceApi()
        ..verified = false
        ..advisory = true;
      await mount(tester, api);
      await openSheet(tester);
      expect(
        tester.widget<OutlinedButton>(mark('roster:r1', 'present')).onPressed,
        isNotNull,
      );
    },
  );

  testWidgets('code verification unlocks the sheet with the web endpoint', (
    tester,
  ) async {
    final api = AttendanceApi()..verified = false;
    await mount(tester, api);
    await openSheet(tester);
    await tester.tap(find.text('Verify teacher code'));
    await tester.pumpAndSettle();
    await tester.enterText(
      find.widgetWithText(TextField, 'Teacher code'),
      'CODE123',
    );
    await tester.tap(find.text('Verify'));
    await tester.pumpAndSettle();
    expect(
      api.requests
          .singleWhere((r) => r.path.endsWith('/verify-attendance'))
          .data,
      {'code': 'CODE123'},
    );
    expect(
      tester.widget<OutlinedButton>(mark('roster:r1', 'present')).onPressed,
      isNotNull,
    );
  });

  testWidgets('search hides rows without losing changed statuses', (
    tester,
  ) async {
    final api = AttendanceApi();
    await mount(tester, api);
    await openSheet(tester);
    await pick(tester, 'roster:r1', 'late');
    await tester.enterText(
      find.widgetWithText(TextField, 'Search learner or LRN'),
      '222',
    );
    await tester.pumpAndSettle();
    expect(mark('roster:r1', 'late'), findsNothing);
    expect(find.text('Reyes, Ana'), findsOneWidget);
    await save(tester);
    expect(
      (api.requests.singleWhere((r) => r.path.endsWith('/bulk')).data
          as Map)['records'],
      [
        {'studentId': 'roster:r1', 'status': 'late'},
      ],
    );
  });

  testWidgets('repeated taps revert the draft to the saved server status', (
    tester,
  ) async {
    final api = AttendanceApi()..marks['roster:r1'] = 'present';
    await mount(tester, api);
    await openSheet(tester);
    await pick(tester, 'roster:r1', 'late');
    expect(find.text('1 changed · 0 queued'), findsOneWidget);
    await pick(tester, 'roster:r1', 'late');
    expect(find.text('0 changed · 0 queued'), findsOneWidget);
    expect(api.requests.any((r) => r.method == 'POST'), false);
  });

  testWidgets(
    'date switching keeps separate drafts and previous-week sheets locked',
    (tester) async {
      final api = AttendanceApi();
      await mount(tester, api);
      await openSheet(tester);
      await pick(tester, 'roster:r1', 'late');
      Future<void> choose(String date) async {
        await tester.tap(find.byIcon(Icons.calendar_today_outlined));
        await tester.pumpAndSettle();
        await tester.tap(find.byTooltip('Switch to input'));
        await tester.pumpAndSettle();
        await tester.enterText(find.byType(TextFormField).last, date);
        await tester.tap(find.text('OK'));
        await tester.pumpAndSettle();
      }

      await choose('11/10/2026');
      expect(
        find.text('Previous-week attendance is read-only.'),
        findsOneWidget,
      );
      expect(
        tester.widget<OutlinedButton>(mark('roster:r1', 'present')).onPressed,
        isNull,
      );
      expect(find.text('Absent · not recorded'), findsWidgets);
      expect(find.text('0 changed · 0 queued'), findsOneWidget);
      await choose('11/17/2026');
      expect(find.text('1 changed · 0 queued'), findsOneWidget);
    },
  );

  testWidgets('saves at most 300 rows and retries only the failed batch', (
    tester,
  ) async {
    final api = AttendanceApi()
      ..failSaveNumber = 2
      ..extraRoster = [
        for (var i = 0; i < 301; i++)
          {'studentId': 'roster:$i', 'name': 'Learner $i', 'lrn': '$i'},
      ];
    await Hive.box(AppConfig.cacheBox).put(
      'attendance.draft.teacher.year:term.section|subject.2026-11-17.2',
      {for (var i = 0; i < 301; i++) 'roster:$i': 'present'},
    );
    await mount(tester, api);
    await openSheet(tester);
    expect(find.text('301 changed · 0 queued'), findsOneWidget);
    await save(tester);
    expect(find.text('1 changed · 0 queued'), findsOneWidget);
    final posts = api.requests.where((r) => r.path.endsWith('/bulk')).toList();
    expect((posts[0].data as Map)['records'], hasLength(300));
    expect((posts[1].data as Map)['records'], hasLength(1));
    await save(tester);
    expect(
      (api.requests.lastWhere((r) => r.path.endsWith('/bulk')).data
          as Map)['records'],
      hasLength(1),
    );
    expect(find.text('0 changed · 0 queued'), findsOneWidget);
  });

  testWidgets('saving blocks duplicate submissions and back navigation', (
    tester,
  ) async {
    final api = AttendanceApi()..holdSave = Completer<void>();
    await mount(tester, api);
    await openSheet(tester);
    await pick(tester, 'roster:r1', 'present');
    await tester.tap(find.text('Review changes'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Save attendance'));
    await tester.pumpAndSettle();
    expect(
      tester
          .widget<IconButton>(
            find.byWidgetPredicate(
              (w) => w is IconButton && w.tooltip == 'Back',
            ),
          )
          .onPressed,
      isNull,
    );
    expect(
      tester
          .widget<FilledButton>(find.widgetWithText(FilledButton, 'Saving…'))
          .onPressed,
      isNull,
    );
    api.holdSave!.complete();
    await tester.pumpAndSettle();
    expect(api.requests.where((r) => r.path.endsWith('/bulk')), hasLength(1));
  });

  testWidgets('narrow search remains usable with keyboard and larger text', (
    tester,
  ) async {
    await mount(tester, AttendanceApi(), width: 320, scale: 1.5);
    await openSheet(tester);
    await tester.tap(find.widgetWithText(TextField, 'Search learner or LRN'));
    tester.view.viewInsets = const FakeViewPadding(bottom: 280);
    addTearDown(tester.view.resetViewInsets);
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
    expect(
      tester.getBottomLeft(find.text('Review changes')).dy,
      lessThanOrEqualTo(620),
    );
  });

  testWidgets('a late roster response after Back is ignored safely', (
    tester,
  ) async {
    final api = AttendanceApi()..holdRoster = Completer<void>();
    await mount(tester, api);
    await tester.tap(
      find.byKey(const ValueKey('attendance-class-section|subject')),
    );
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 400));
    await tester.tap(find.byTooltip('Back'));
    await tester.pumpAndSettle();
    api.holdRoster!.complete();
    await tester.pumpAndSettle();
    expect(find.text('Attendance'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  for (final width in [320.0, 760.0, 1100.0]) {
    testWidgets('attendance fits width $width with larger text', (
      tester,
    ) async {
      await mount(tester, AttendanceApi(), width: width, scale: 1.5);
      expect(tester.takeException(), isNull);
      await openSheet(tester);
      expect(tester.takeException(), isNull);
      await pick(tester, 'roster:r1', 'present');
      await tester.tap(find.text('Review changes'));
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
    });
  }
}
