import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:hive_flutter/hive_flutter.dart';
import 'package:zentra_mobile/core/api_client.dart';
import 'package:zentra_mobile/core/cache/cache_interceptor.dart';
import 'package:zentra_mobile/core/cache/query_cache.dart';
import 'package:zentra_mobile/core/config.dart';
import 'package:zentra_mobile/features/workspace/attendance_data.dart';

const _storeBox = 'zentra.test.attendance.offline.query';

final _config = <String, dynamic>{
  'startTime': '07:00',
  'periodMins': 60,
  'lunch': {'afterPeriod': 4, 'mins': 60},
  'morningRecess': {'afterPeriod': 2, 'mins': 15, 'enabled': false},
  'afternoonRecess': {'afterPeriod': 6, 'mins': 15, 'enabled': false},
};

class _Adapter implements HttpClientAdapter {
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
    Object data;
    if (options.path.endsWith('/teachers/me')) {
      data = {
        'teacherName': {'id': 'teacher', 'name': 'Teacher'},
        'termGrant': {'attendanceVerified': true},
      };
    } else if (options.path == '/api/teacher/my-load') {
      data = {
        'config': _config,
        'slots': [
          {
            'day': 2,
            'period': 0,
            'status': 'APPROVED',
            'section': {'id': 'section', 'name': 'Arts', 'gradeLevel': 'G7'},
            'subject': {'id': 'subject', 'name': 'Mathematics'},
          },
        ],
      };
    } else if (options.path.endsWith('/advisory/sections')) {
      data = {
        'advisorySections': [
          {'id': 'section'},
        ],
      };
    } else if (options.path.endsWith('/section-roster')) {
      data = {
        'sectionId': 'section',
        'termId': 'term-1',
        'students': [
          {'studentId': 'roster:r1', 'name': 'Juan Dela Cruz', 'lrn': '111'},
        ],
      };
    } else if (options.path.endsWith('/section-subject-matrix')) {
      data = {
        'sectionId': 'section',
        'termId': 'term-1',
        'subjects': [],
        'learners': [],
      };
    } else if (options.path.endsWith('/subject-days')) {
      data = {
        'termId': 'term-1',
        'termStart': '2026-11-01T00:00:00.000Z',
        'termEnd': '2026-12-31T23:59:59.000Z',
        'records': [],
      };
    } else if (options.path.endsWith('/subjects')) {
      data = {
        'subjects': [
          {
            'subjectId': 'subject',
            'canMark': true,
            'isMine': true,
            'myAssignmentId': 'mine',
          },
        ],
      };
    } else if (options.path.endsWith('/advisory/attendance')) {
      data = {
        'marks': [
          {'studentId': 'roster:r1', 'status': 'present'},
        ],
        'mine': true,
      };
    } else {
      data = <String, dynamic>{};
    }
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

  setUpAll(() async {
    await Hive.openBox(_storeBox, bytes: Uint8List(0));
    await Hive.openBox(AppConfig.portalBox, bytes: Uint8List(0));
    await Hive.openBox(AppConfig.termScopeBox, bytes: Uint8List(0));
  });

  setUp(() async {
    await Hive.box(_storeBox).clear();
    Hive.box(AppConfig.portalBox).put('userId', 'user-1');
    Hive.box(AppConfig.portalBox).put('role', 'adviser');
    Hive.box(AppConfig.termScopeBox).put('schoolYearId', 'year-1');
    Hive.box(AppConfig.termScopeBox).put('termId', 'term-1');
  });

  tearDownAll(() async {
    QueryCache.install(null);
    await Hive.close();
  });

  ({ApiClient api, AttendanceService service, _Adapter adapter}) harness() {
    final cache = QueryCache(
      box: Hive.box(_storeBox),
      portalBox: Hive.box(AppConfig.portalBox),
      termBox: Hive.box(AppConfig.termScopeBox),
      schema: 1,
    );
    QueryCache.install(cache);
    addTearDown(() => QueryCache.install(null));
    final api = ApiClient();
    api.dio.interceptors.clear();
    api.dio.interceptors.add(CacheInterceptor(cache, api.dio));
    final adapter = _Adapter();
    api.dio.httpClientAdapter = adapter;
    return (api: api, service: AttendanceService(api), adapter: adapter);
  }

  test('access + sheet keep working offline after one online load', () async {
    final h = harness();
    final service = h.service;
    final adapter = h.adapter;

    final online = await service.access();
    expect(online.pairs, hasLength(1));
    final pair = online.pairs.single;
    final sheet = await service.sheet(
      online,
      pair,
      '2026-11-10',
      DateTime.utc(2026, 11, 10, 4),
    );
    expect(sheet.learners, hasLength(1));

    adapter.offline = true;
    final offlineAccess = await service.access();
    expect(offlineAccess.pairs, hasLength(1));
    final offlineSheet = await service.sheet(
      offlineAccess,
      offlineAccess.pairs.single,
      '2026-11-10',
      DateTime.utc(2026, 11, 10, 4),
    );
    expect(offlineSheet.learners, hasLength(1));
    expect(offlineSheet.marks['roster:r1'], 'present');
  });

  test('the sheet still opens offline when the warm missed its marks', () async {
    final h = harness();
    final service = h.service;
    final api = h.api;
    final adapter = h.adapter;

    final online = await service.access();
    final pair = online.pairs.single;
    // The Attendance desk warm caches the roster and term days for every class.
    await api.dio.get(
      '/api/attendance/section-roster',
      queryParameters: {'sectionId': pair.sectionId},
    );
    await api.dio.get(
      '/api/attendance/subject-days',
      queryParameters: {
        'sectionId': pair.sectionId,
        'subjectId': pair.subjectId,
      },
    );

    adapter.offline = true;
    final offlineAccess = await service.access();
    final sheet = await service.sheet(
      offlineAccess,
      offlineAccess.pairs.single,
      '2026-11-10',
      DateTime.utc(2026, 11, 10, 4),
    );
    expect(sheet.learners, hasLength(1));
    expect(sheet.marksUnavailable, isTrue);
    expect(sheet.marks, isEmpty);
    expect(sheet.canMark, isTrue, reason: 'cached access rules still decide');
  });
}
