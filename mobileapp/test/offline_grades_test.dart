// The offline Grades desk must paint from the payload saved on the phone with
// no network at all, list the teacher's classes, and (when nothing was saved)
// say so plainly.

import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:hive_flutter/hive_flutter.dart';
import 'package:zentra_mobile/core/cache/cache_policy.dart';
import 'package:zentra_mobile/core/cache/query_cache.dart';
import 'package:zentra_mobile/core/config.dart';
import 'package:zentra_mobile/features/offline/offline_grades_page.dart';

const _myLoad = {
  'linked': true,
  'classes': [
    {
      'subjectId': 'sub-1',
      'sectionId': 'sec-1',
      'subjectName': 'Mathematics 7',
      'sectionName': 'Rizal',
      'gradeLevel': 'G7',
    },
  ],
  'slots': <Object?>[],
  'config': {
    'startTime': '07:30',
    'periodMins': 45,
    'lunch': {'afterPeriod': 4, 'mins': 30},
    'morningRecess': {'afterPeriod': 2, 'enabled': false, 'mins': 0},
    'afternoonRecess': {'afterPeriod': 6, 'enabled': false, 'mins': 0},
  },
  'noClassDays': <Object?>[],
};

void _cacheMyLoad(Object? payload) {
  final cache = QueryCache.active!;
  final policy = cachePolicyForGet('/api/teacher/my-load')!;
  final key = cache.keyFor(
    RequestOptions(
      path: '/api/teacher/my-load',
      method: 'GET',
      queryParameters: const {'strict': '1'},
    ),
  )!;
  cache.write(key, '/api/teacher/my-load', payload, policy);
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  setUpAll(() async {
    for (final name in [
      AppConfig.queryCacheBox,
      AppConfig.portalBox,
      AppConfig.termScopeBox,
      AppConfig.outboxBox,
    ]) {
      await Hive.openBox(name, bytes: Uint8List(0));
    }
  });

  setUp(() {
    Hive.box(AppConfig.portalBox)
      ..put('userId', 'user-1')
      ..put('role', 'adviser');
    Hive.box(AppConfig.termScopeBox)
      ..put('schoolYearId', 'year-1')
      ..put('termId', 'term-1');
    QueryCache.install(
      QueryCache(
        box: Hive.box(AppConfig.queryCacheBox),
        portalBox: Hive.box(AppConfig.portalBox),
        termBox: Hive.box(AppConfig.termScopeBox),
        schema: 1,
      ),
    );
  });

  tearDown(() {
    QueryCache.install(null);
    Hive.box(AppConfig.queryCacheBox).clear();
  });

  tearDownAll(() async {
    await Hive.close();
  });

  testWidgets('lists the classes saved on this phone', (tester) async {
    _cacheMyLoad(_myLoad);

    await tester.pumpWidget(
      const ProviderScope(
        child: MaterialApp(home: OfflineGradesPage()),
      ),
    );
    await tester.pump();

    expect(find.text('Saved on this phone'), findsOneWidget);
    expect(find.text('Mathematics 7'), findsOneWidget);
    expect(find.text('G7 · Rizal'), findsOneWidget);
  });

  testWidgets('says so when no class list was ever saved', (tester) async {
    await tester.pumpWidget(
      const ProviderScope(
        child: MaterialApp(home: OfflineGradesPage()),
      ),
    );
    await tester.pump();

    expect(find.text('No saved classes on this phone'), findsOneWidget);
  });
}
