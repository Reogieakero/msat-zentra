import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:hive/hive.dart';
import 'package:intl/intl.dart';
import 'package:go_router/go_router.dart';
import 'package:zentra_mobile/features/teacher/class_list_page.dart';
import 'package:zentra_mobile/features/teacher/gradebook_data.dart';
import 'package:zentra_mobile/core/config.dart';
import 'package:zentra_mobile/design/theme.dart';
import 'package:zentra_mobile/features/adviser/schedule_timing.dart';
import 'package:zentra_mobile/features/teacher/classes_data.dart';
import 'package:zentra_mobile/features/teacher/classes_page.dart';
import 'package:zentra_mobile/shared/models.dart';

TeachingWeek week() => TeachingWeek(
  classes: [
    TeachingClass({
      'subjectId': 'math',
      'sectionId': 'arts',
      'subjectName': 'Mathematics',
      'sectionName': 'Arts',
      'gradeLevel': 'G7',
    }),
  ],
  periods: [
    for (final day in [1, 3])
      TeachingPeriod({
        'day': day,
        'period': 2,
        'subject': {'id': 'math'},
        'section': {'id': 'arts'},
      }),
  ],
  config: SchoolDayConfig.fromJson({
    'startTime': '07:30',
    'periodMins': 60,
    'lunch': {'afterPeriod': 4, 'mins': 90},
    'morningRecess': {'enabled': true, 'afterPeriod': 2, 'mins': 15},
    'afternoonRecess': {'enabled': false, 'afterPeriod': 6, 'mins': 15},
  }),
);

void main() {
  setUpAll(() async {
    Hive.init((await Directory.systemTemp.createTemp('classes-tests')).path);
    await Hive.openBox(AppConfig.termScopeBox);
  });
  tearDownAll(() async => Hive.close());

  String todayKey() {
    final now = philippineTime(DateTime.now());
    return DateFormat('yyyy-MM-dd')
        .format(DateTime.utc(now.year, now.month, now.day));
  }

  TeachingWeek todayWeek({
    List<int> periodIndexes = const [2],
    List<PortalNoClassDay> noClassDays = const [],
  }) => TeachingWeek(
    classes: [
      TeachingClass({
        'subjectId': 'math',
        'sectionId': 'arts',
        'subjectName': 'Mathematics',
        'sectionName': 'Arts',
        'gradeLevel': 'G7',
      }),
    ],
    periods: [
      for (final period in periodIndexes)
        TeachingPeriod({
          'day': philippineTime(DateTime.now()).weekday,
          'period': period,
          'subject': {'id': 'math'},
          'section': {'id': 'arts'},
        }),
    ],
    config: week().config,
    noClassDays: noClassDays,
  );

  Future<void> pumpWeek(WidgetTester tester, TeachingWeek data) async {
    await tester.pumpWidget(
      ProviderScope(
        overrides: [teachingWeekProvider.overrideWith((ref) async => data)],
        child: MaterialApp(
          theme: zWorkspaceTheme(),
          home: const Scaffold(body: ClassesPage()),
        ),
      ),
    );
    await tester.pumpAndSettle();
  }

  testWidgets('whole-day no class shows the placeholder and reason', (
    tester,
  ) async {
    await pumpWeek(
      tester,
      todayWeek(
        noClassDays: [
          PortalNoClassDay(
            date: todayKey(),
            scope: 'whole_day',
            reason: 'Typhoon signal no. 2',
          ),
        ],
      ),
    );
    expect(find.text('No class'), findsOneWidget);
    expect(find.text('Typhoon signal no. 2'), findsOneWidget);
    expect(find.text('Mathematics'), findsNothing);
    expect(find.textContaining('Showing'), findsNothing);
    await tester.pumpWidget(const SizedBox.shrink());
  });

  testWidgets('half-day no class cancels only that half and shows the notice', (
    tester,
  ) async {
    await pumpWeek(
      tester,
      todayWeek(
        periodIndexes: [2, 5],
        noClassDays: [
          PortalNoClassDay(date: todayKey(), scope: 'am', reason: 'Inset'),
        ],
      ),
    );
    expect(find.text('Morning classes are cancelled — Inset'), findsOneWidget);
    expect(find.text('Mathematics'), findsOneWidget);
    expect(find.text('No class'), findsNothing);
    await tester.pumpWidget(const SizedBox.shrink());
  });

  testWidgets('a no-class date leaves other days untouched', (tester) async {
    final away = philippineTime(DateTime.now()).add(const Duration(days: 1));
    await pumpWeek(
      tester,
      todayWeek(
        noClassDays: [
          PortalNoClassDay(
            date: DateFormat('yyyy-MM-dd')
                .format(DateTime.utc(away.year, away.month, away.day)),
            scope: 'whole_day',
            reason: 'Holiday',
          ),
        ],
      ),
    );
    expect(find.text('Mathematics'), findsOneWidget);
    expect(find.text('No class'), findsNothing);
    await tester.pumpWidget(const SizedBox.shrink());
  });

  testWidgets('a day without classes falls forward to the next class day', (
    tester,
  ) async {
    final now = philippineTime(DateTime.now());
    final tomorrow = DateTime.utc(
      now.year,
      now.month,
      now.day,
    ).add(const Duration(days: 1));
    await pumpWeek(
      tester,
      TeachingWeek(
        classes: [
          TeachingClass({
            'subjectId': 'math',
            'sectionId': 'arts',
            'subjectName': 'Mathematics',
            'sectionName': 'Arts',
            'gradeLevel': 'G7',
          }),
        ],
        periods: [
          TeachingPeriod({
            'day': tomorrow.weekday,
            'period': 2,
            'subject': {'id': 'math'},
            'section': {'id': 'arts'},
          }),
        ],
        config: week().config,
      ),
    );
    expect(find.text('Mathematics'), findsOneWidget);
    expect(find.text('Today'), findsNothing);
    expect(
      find.text(DateFormat('EEE, MMM d').format(tomorrow)),
      findsOneWidget,
    );
    await tester.pumpWidget(const SizedBox.shrink());
  });

  testWidgets('pressing a class opens only that class list', (tester) async {
    final published = week();
    String? loadedId;
    final router = GoRouter(
      routes: [
        GoRoute(
          path: '/',
          builder: (_, _) => const Scaffold(body: ClassesPage()),
        ),
        GoRoute(
          path: '/workspace/classes/:id/list',
          builder: (_, state) =>
              ClassListPage(classId: state.pathParameters['id']!),
        ),
      ],
    );
    addTearDown(router.dispose);
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          teachingWeekProvider.overrideWith(
            (ref) async => TeachingWeek(
              classes: published.classes,
              periods: [],
              config: published.config,
            ),
          ),
          classListProvider.overrideWith((ref, id) async {
            loadedId = id;
            return ClassRecord.fromJson({
              'assignment': {
                'subjectName': 'Mathematics',
                'sectionName': 'Arts',
              },
              'students': [
                {
                  'id': 'roster:1',
                  'name': 'Juan Dela Cruz',
                  'lrn': '123456789012',
                },
              ],
            });
          }),
        ],
        child: MaterialApp.router(routerConfig: router),
      ),
    );
    await tester.pumpAndSettle();
    await tester.ensureVisible(find.text('Mathematics'));
    await tester.tap(find.text('Mathematics'));
    await tester.pumpAndSettle();
    expect(loadedId, 'math|arts');
    expect(find.text('Class List'), findsOneWidget);
    expect(find.text('Dela Cruz, Juan'), findsOneWidget);
  });

  for (final width in [320.0, 700.0, 1200.0]) {
    testWidgets('class agenda fits $width with large text', (tester) async {
      tester.view.devicePixelRatio = 1;
      tester.view.physicalSize = Size(width, 1000);
      addTearDown(tester.view.resetDevicePixelRatio);
      addTearDown(tester.view.resetPhysicalSize);
      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            teachingWeekProvider.overrideWith((ref) async => todayWeek()),
          ],
          child: MaterialApp(
            theme: zWorkspaceTheme(),
            builder: (context, child) => MediaQuery(
              data: MediaQuery.of(context)
                  .copyWith(textScaler: const TextScaler.linear(1.5)),
              child: child!,
            ),
            home: const Scaffold(body: ClassesPage()),
          ),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.text('Weekly Period'), findsNothing);
      expect(find.text('Classes Today'), findsNothing);
      expect(find.text('Today'), findsOneWidget);
      expect(find.text('Mathematics'), findsOneWidget);
      expect(find.text('9:45 AM – 10:45 AM'), findsOneWidget);
      await tester.tap(find.text('Today'));
      await tester.pumpAndSettle();
      expect(find.text('Choose class date'), findsOneWidget);
      await tester.tap(find.text('Cancel'));
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      await tester.pumpWidget(const SizedBox.shrink());
    });
  }

  testWidgets('empty teaching load shows a school-office message', (
    tester,
  ) async {
    final empty = week();
    empty.classes.clear();
    empty.periods.clear();
    await tester.pumpWidget(
      ProviderScope(
        overrides: [teachingWeekProvider.overrideWith((ref) async => empty)],
        child: MaterialApp(
          theme: zWorkspaceTheme(),
          home: const Scaffold(body: ClassesPage()),
        ),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.textContaining('Ask the school office'), findsOneWidget);
    expect(find.textContaining('Master Teacher'), findsNothing);
    await tester.pumpWidget(const SizedBox.shrink());
  });
}
