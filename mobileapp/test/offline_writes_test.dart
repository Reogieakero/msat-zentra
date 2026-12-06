import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:hive_flutter/hive_flutter.dart';
import 'package:zentra_mobile/core/api_client.dart';
import 'package:zentra_mobile/core/config.dart';
import 'package:zentra_mobile/core/save_history.dart';
import 'package:zentra_mobile/core/sync_outbox.dart';
import 'package:zentra_mobile/features/teacher/gradebook_data.dart';
import 'package:zentra_mobile/features/teacher/score_saves.dart';
import 'package:zentra_mobile/features/workspace/attendance_data.dart';
import 'package:zentra_mobile/features/workspace/attendance_saves.dart';

const _connectivity = MethodChannel('dev.fluttercommunity.plus/connectivity');

String _jwt({String sub = 'user-1'}) {
  String enc(Map<String, dynamic> value) =>
      base64Url.encode(utf8.encode(jsonEncode(value))).replaceAll('=', '');
  return '${enc({'alg': 'none'})}.${enc({'sub': sub})}.signature';
}

class _TokenApi extends ApiClient {
  _TokenApi({String sub = 'user-1'}) : _token = _jwt(sub: sub) {
    dio.interceptors.clear();
  }
  final String _token;
  @override
  Future<String?> accessToken() async => _token;
}

class _Adapter implements HttpClientAdapter {
  _Adapter(this.responder);

  /// Returns the body for a request, or throws a connection error when null.
  final Object? Function(RequestOptions options) responder;
  final paths = <String>[];

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    paths.add(options.path);
    final body = responder(options);
    if (body == null) {
      throw DioException.connectionError(
        requestOptions: options,
        reason: 'offline',
      );
    }
    return ResponseBody.fromString(
      jsonEncode(body),
      200,
      headers: {
        Headers.contentTypeHeader: ['application/json'],
      },
    );
  }

  @override
  void close({bool force = false}) {}
}

ApiClient _api(Object? Function(RequestOptions) responder) {
  final api = _TokenApi();
  api.dio.httpClientAdapter = _Adapter(responder);
  return api;
}

Map<String, dynamic> _classRecord() => {
  'assignment': <String, dynamic>{},
  'students': <Object>[],
  'components': <Object>[],
};

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  setUpAll(() async {
    await Hive.openBox(AppConfig.portalBox, bytes: Uint8List(0));
    await Hive.openBox(AppConfig.termScopeBox, bytes: Uint8List(0));
    await Hive.openBox(AppConfig.outboxBox, bytes: Uint8List(0));
    await Hive.openBox(AppConfig.cacheBox, bytes: Uint8List(0));
    await Hive.openBox(AppConfig.saveHistoryBox, bytes: Uint8List(0));
  });

  setUp(() async {
    await Hive.box(AppConfig.portalBox).clear();
    await Hive.box(AppConfig.termScopeBox).clear();
    await Hive.box(AppConfig.outboxBox).clear();
    await Hive.box(AppConfig.cacheBox).clear();
    await Hive.box(AppConfig.saveHistoryBox).clear();
    Hive.box(AppConfig.portalBox)
      ..put('userId', 'user-1')
      ..put('role', 'adviser');
    Hive.box(AppConfig.termScopeBox)
      ..put('schoolYearId', 'year-1')
      ..put('termId', 'term-1');
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(_connectivity, (_) async => ['wifi']);
  });

  tearDownAll(() async {
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(_connectivity, null);
    await Hive.close();
  });

  test(
    'discarding a queued assessment removes it and its scores only',
    () async {
      final box = Hive.box(AppConfig.outboxBox);
      final create = Outbox.assessmentCreatePath('c1');
      await box.add({
        'opId': 'create',
        'owner': 'user-1',
        'method': 'POST',
        'path': create,
        'body': {'id': 'a1'},
        'termId': 'term-1',
        'schoolYearId': 'year-1',
      });
      await box.add({
        'opId': 'score',
        'owner': 'user-1',
        'method': 'POST',
        'path': Outbox.assessmentScorePath('a1'),
        'body': {'studentId': 's1', 'rawScore': 90},
        'termId': 'term-1',
        'schoolYearId': 'year-1',
      });
      await box.add({
        'opId': 'attendance',
        'owner': 'user-1',
        'method': 'POST',
        'path': '/api/attendance/bulk',
        'body': {'records': []},
        'termId': 'term-1',
        'schoolYearId': 'year-1',
      });

      final outbox = Outbox(_TokenApi());
      expect(outbox.hasPendingAssessmentCreate('a1'), isTrue);
      expect(outbox.pendingAssessmentCreates('c1'), hasLength(1));

      await outbox.discardAssessmentCreate('a1');

      expect(outbox.hasPendingAssessmentCreate('a1'), isFalse);
      expect(outbox.pendingCount, 1);
      expect(outbox.pending.single['path'], '/api/attendance/bulk');
    },
  );

  test('discarding one queued save removes only its operations', () async {
    final box = Hive.box(AppConfig.outboxBox);
    await box.add({
      'opId': 'op1',
      'owner': 'user-1',
      'method': 'POST',
      'path': '/api/attendance/bulk',
      'body': <String, dynamic>{},
    });
    await box.add({
      'opId': 'op2',
      'owner': 'user-1',
      'method': 'POST',
      'path': '/api/grades/assessments/a/score',
      'body': <String, dynamic>{},
    });

    final outbox = Outbox(_TokenApi());
    await outbox.discardOperations({'op1'});

    expect(outbox.pendingCount, 1);
    expect(outbox.pending.single['opId'], 'op2');
  });

  test('the class record shows an assessment created offline', () async {
    await Hive.box(AppConfig.outboxBox).add({
      'opId': 'create',
      'owner': 'user-1',
      'method': 'POST',
      'path': Outbox.assessmentCreatePath('c1'),
      'body': {
        'id': 'a1',
        'componentType': 'WRITTEN_WORK',
        'title': 'Offline quiz',
        'maxScore': 20,
        'audience': 'regular',
        'dateGiven': '2026-11-10T00:00:00.000Z',
      },
      'termId': 'term-1',
      'schoolYearId': 'year-1',
    });
    // Another term's queued assessment must not leak into this record.
    await Hive.box(AppConfig.outboxBox).add({
      'opId': 'other',
      'owner': 'user-1',
      'method': 'POST',
      'path': Outbox.assessmentCreatePath('c1'),
      'body': {
        'id': 'a2',
        'componentType': 'EXAM',
        'title': 'Other term exam',
        'maxScore': 50,
        'audience': 'regular',
        'dateGiven': '2026-11-11T00:00:00.000Z',
      },
      'termId': 'term-2',
      'schoolYearId': 'year-1',
    });

    final service = GradebookService(_api((options) => _classRecord()));
    final record = await service.load('c1');

    expect(record.assessments.map((a) => a.id), ['a1']);
    expect(record.assessments.single.title, 'Offline quiz');
    expect(record.assessments.single.type, 'WRITTEN_WORK');
    expect(record.assessments.single.maxScore, 20);
  });

  test(
    'a create records the server id and re-points its queued scores',
    () async {
      const createPath = '/api/teacher/grading/classes/c1/assessments';
      const temp = 'TEMP-ASSESSMENT';
      const real = 'REAL-ASSESSMENT';
      final box = Hive.box(AppConfig.outboxBox);
      await box.add({
        'opId': 'create',
        'owner': 'user-1',
        'method': 'POST',
        'path': createPath,
        'body': {
          'componentType': 'WRITTEN_WORK',
          'title': 'Offline quiz',
          'maxScore': 20,
          'audience': 'regular',
          'dateGiven': '2026-11-10T00:00:00.000Z',
        },
        'meta': {
          'assessmentId': temp,
          'classId': 'c1',
          'knownAssessmentIds': <String>[],
          'attempted': false,
        },
        'termId': 'term-1',
        'schoolYearId': 'year-1',
      });
      for (var i = 1; i <= 4; i++) {
        await box.add({
          'opId': 'score$i',
          'owner': 'user-1',
          'method': 'POST',
          'path': Outbox.assessmentScorePath(temp),
          'body': {'studentId': 's$i', 'rawScore': 90},
          'termId': 'term-1',
          'schoolYearId': 'year-1',
        });
      }

      final adapter = _Adapter((options) {
        if (options.method == 'GET') return _classRecord();
        if (options.path.endsWith('/assessments')) return {'id': real};
        return <String, dynamic>{};
      });
      final api = _TokenApi();
      api.dio.httpClientAdapter = adapter;
      final outbox = Outbox(api);

      final done = await outbox.flush();

      expect(done, 5);
      expect(outbox.pendingCount, 0);
      expect(adapter.paths, contains(createPath));
      expect(
        adapter.paths.where(
          (path) => path == '/api/grades/assessments/$real/score',
        ),
        hasLength(4),
      );
      expect(
        adapter.paths.where(
          (path) => path == '/api/grades/assessments/$temp/score',
        ),
        isEmpty,
      );
      expect(
        Hive.box(AppConfig.saveHistoryBox)
            .get(saveAssessmentMapKey('user-1', temp)),
        real,
      );
    },
  );

  test(
    'a lost create response adopts the existing server assessment',
    () async {
      const temp = 'TEMP-ASSESSMENT';
      const real = 'REAL-ASSESSMENT';
      final box = Hive.box(AppConfig.outboxBox);
      await box.add({
        'opId': 'create',
        'owner': 'user-1',
        'method': 'POST',
        'path': Outbox.assessmentCreatePath('c1'),
        'body': {
          'componentType': 'WRITTEN_WORK',
          'title': 'Offline quiz',
          'maxScore': 20,
          'audience': 'regular',
          'dateGiven': '2026-11-10T00:00:00.000Z',
        },
        'meta': {
          'assessmentId': temp,
          'classId': 'c1',
          'knownAssessmentIds': <String>['old'],
          'attempted': true,
        },
        'termId': 'term-1',
        'schoolYearId': 'year-1',
      });
      await box.add({
        'opId': 'score1',
        'owner': 'user-1',
        'method': 'POST',
        'path': Outbox.assessmentScorePath(temp),
        'body': {'studentId': 's1', 'rawScore': 90},
        'termId': 'term-1',
        'schoolYearId': 'year-1',
      });

      var createPosts = 0;
      final adapter = _Adapter((options) {
        if (options.method == 'GET') {
          return {
            'assignment': <String, dynamic>{},
            'students': <Object>[],
            'components': [
              {
                'type': 'WRITTEN_WORK',
                'assessments': [
                  {
                    'id': real,
                    'title': 'Offline quiz',
                    'maxScore': 20,
                    'dateGiven': '2026-11-10',
                    'audience': 'regular',
                  },
                ],
              },
            ],
          };
        }
        if (options.path.endsWith('/assessments')) createPosts++;
        return <String, dynamic>{};
      });
      final api = _TokenApi();
      api.dio.httpClientAdapter = adapter;
      final outbox = Outbox(api);

      await outbox.flush();

      expect(
        createPosts,
        0,
        reason: 'must adopt the row, not create a duplicate',
      );
      expect(outbox.pendingCount, 0);
      expect(adapter.paths.last, '/api/grades/assessments/$real/score');
      expect(
        Hive.box(AppConfig.saveHistoryBox)
            .get(saveAssessmentMapKey('user-1', temp)),
        real,
      );
    },
  );

  test('two identical offline creates still create two assessments', () async {
    const temp1 = 'TEMP-1';
    const temp2 = 'TEMP-2';
    const real1 = 'REAL-1';
    const real2 = 'REAL-2';
    final body = <String, dynamic>{
      'componentType': 'WRITTEN_WORK',
      'title': 'Offline quiz',
      'maxScore': 20,
      'audience': 'regular',
      'dateGiven': '2026-11-10T00:00:00.000Z',
    };
    for (final temp in [temp1, temp2]) {
      await Hive.box(AppConfig.outboxBox).add({
        'opId': 'create-$temp',
        'owner': 'user-1',
        'method': 'POST',
        'path': Outbox.assessmentCreatePath('c1'),
        'body': body,
        'meta': {
          'assessmentId': temp,
          'classId': 'c1',
          'knownAssessmentIds': <String>[],
        },
        'termId': 'term-1',
        'schoolYearId': 'year-1',
      });
    }

    var created = 0;
    final adapter = _Adapter((options) {
      if (options.method == 'GET') {
        if (created == 0) return _classRecord();
        return {
          'assignment': <String, dynamic>{},
          'students': <Object>[],
          'components': [
            {
              'type': 'WRITTEN_WORK',
              'assessments': [
                {
                  'id': real1,
                  'title': 'Offline quiz',
                  'maxScore': 20,
                  'dateGiven': '2026-11-10',
                  'audience': 'regular',
                },
              ],
            },
          ],
        };
      }
      if (options.path.endsWith('/assessments')) {
        created++;
        return {'id': created == 1 ? real1 : real2};
      }
      return <String, dynamic>{};
    });
    final api = _TokenApi();
    api.dio.httpClientAdapter = adapter;
    final outbox = Outbox(api);

    await outbox.flush();

    expect(created, 2, reason: 'the adopted row must not swallow the second');
    final history = Hive.box(AppConfig.saveHistoryBox);
    expect(history.get(saveAssessmentMapKey('user-1', temp1)), real1);
    expect(history.get(saveAssessmentMapKey('user-1', temp2)), real2);
  });

  test('a stored assessment mapping fixes scores after a crash', () async {
    const temp = 'TEMP-ASSESSMENT';
    const real = 'REAL-ASSESSMENT';
    await Hive.box(AppConfig.saveHistoryBox)
        .put(saveAssessmentMapKey('user-1', temp), real);
    await Hive.box(AppConfig.outboxBox).add({
      'opId': 'score1',
      'owner': 'user-1',
      'method': 'POST',
      'path': Outbox.assessmentScorePath(temp),
      'body': {'studentId': 's1', 'rawScore': 90},
      'termId': 'term-1',
      'schoolYearId': 'year-1',
    });

    final adapter = _Adapter((options) => <String, dynamic>{});
    final api = _TokenApi();
    api.dio.httpClientAdapter = adapter;
    final outbox = Outbox(api);

    await outbox.flush();

    expect(adapter.paths, ['/api/grades/assessments/$real/score']);
    expect(outbox.pendingCount, 0);
  });

  test('a dropped score save is queued instead of failing', () async {
    final api = _api(
      (options) => options.path.endsWith('/scores') ? null : {'results': []},
    );
    final outbox = Outbox(api);
    final outcome = await runScoreSave(
      api: api,
      outbox: outbox,
      service: GradebookService(api),
      request: ScoreSaveRequest(
        assessmentId: 'a1',
        jobs: [
          {'studentId': 's1', 'rawScore': 90},
          {'studentId': 's2', 'rawScore': 80},
        ],
        queuedIds: const {},
      ),
      termIsCurrent: () => true,
    );

    expect(outcome.queued, 2);
    expect(outcome.saved, 0);
    expect(outbox.pendingCount, 2);
    expect(outbox.pending.map((op) => op['path']).toSet(), {
      '/api/grades/assessments/a1/score',
    });
  });

  test('a dropped attendance save is queued instead of failing', () async {
    final api = _api(
      (options) => options.path.endsWith('/bulk') ? null : <String, dynamic>{},
    );
    final outbox = Outbox(api);
    final pair = AttendancePair('section', 'Arts', 'subject', 'Math');
    final sheet = AttendanceSheet(
      learners: [
        AttendanceLearner({'studentId': 'roster:r1', 'name': 'Juan Dela Cruz'}),
      ],
      marks: const {},
      gate: const AttendanceGate(1, 'Open', locked: false),
      termId: 'term-1',
      start: '2026-11-01',
      end: '2026-12-31',
      mine: true,
      canMark: true,
    );
    final request = AttendanceSaveRequest(
      pair: pair,
      sheet: sheet,
      date: '2026-11-10',
      draftKey: 'draft',
      records: {'roster:r1': 'present'},
      queueBehindExisting: false,
    );

    final result = await runAttendanceSave(
      api: api,
      outbox: outbox,
      request: request,
      termIsCurrent: () => true,
    );

    expect(result.queued, 1);
    expect(result.saved, 0);
    expect(outbox.pendingCount, 1);
    expect(outbox.pending.single['path'], '/api/attendance/bulk');
  });
}
