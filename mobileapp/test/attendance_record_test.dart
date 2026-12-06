import 'package:flutter_test/flutter_test.dart';
import 'package:flutter/material.dart';
import 'package:zentra_mobile/features/adviser/schedule_timing.dart';
import 'package:zentra_mobile/features/workspace/attendance_data.dart';
import 'package:zentra_mobile/features/workspace/attendance_record_card.dart';

import 'package:zentra_mobile/features/workspace/attendance_record_page.dart';

void main() {
  testWidgets('learner card matches record rows and shows confirmed totals', (
    tester,
  ) async {
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: AttendanceRecordCard(
            learner: AttendanceLearner({
              'studentId': 'one',
              'name': 'Jane Doe',
              'lrn': '123',
            }),
            index: 0,
            summary: (present: 7, late: 1, absent: 2, rate: 0.8),
          ),
        ),
      ),
    );
    for (final label in [
      'Present',
      'Late',
      'Absent',
      'Attendance Rate',
      'LRN 123',
      '80.0%',
      'At risk',
    ]) {
      expect(find.text(label), findsOneWidget);
    }
    expect(tester.takeException(), isNull);
  });

  testWidgets('exempt learner has no fabricated attendance values', (
    tester,
  ) async {
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: AttendanceRecordCard(
            learner: AttendanceLearner({
              'studentId': 'one',
              'name': 'Jane Doe',
              'admExempt': true,
            }),
            index: 1,
          ),
        ),
      ),
    );
    expect(find.text('ADM exempt'), findsOneWidget);
    expect(find.text('—'), findsNWidgets(4));
    expect(tester.takeException(), isNull);
  });

  final calendar = {
    '2026-11-16': 1,
    '2026-11-17': 1,
    '2026-11-18': 1,
    '2026-11-19': 1,
    '2026-11-20': 1,
  };

  test('present, late and excused count; exactly 80% qualifies as risk', () {
    final rate = attendanceRecordRate(calendar, 5, [
      {'date': '2026-11-16', 'status': 'present'},
      {'date': '2026-11-17', 'status': 'late'},
      {'date': '2026-11-18', 'status': 'excused'},
      {'date': '2026-11-19', 'status': 'present'},
      {'date': '2026-11-20', 'status': 'absent'},
    ]);
    expect(rate, 0.8);
    expect(rate <= 0.8, isTrue);
  });

  test('transferee denominator uses only the eligible tail of meetings', () {
    expect(
      attendanceRecordRate(calendar, 2, [
        {'date': '2026-11-16', 'status': 'present'},
        {'date': '2026-11-19', 'status': 'late'},
        {'date': '2026-11-20', 'status': 'excused'},
      ]),
      1,
    );
  });

  test('caps each day and ignores future and unscheduled marks', () {
    expect(
      attendanceRecordRate(calendar, 5, [
        {'date': '2026-11-16', 'status': 'present'},
        {'date': '2026-11-16', 'status': 'late'},
        {'date': '2026-11-21', 'status': 'excused'},
      ]),
      0.2,
    );
  });

  test('counts multiple meetings on one date', () {
    expect(
      attendanceRecordRate(
        {'2026-11-16': 2},
        2,
        [
          {'date': '2026-11-16', 'status': 'present'},
          {'date': '2026-11-16', 'status': 'excused'},
        ],
      ),
      1,
    );
  });

  final timing = SchoolDayConfig.fromJson({
    'startTime': '07:00',
    'periodMins': 60,
    'lunch': {'afterPeriod': 4, 'mins': 60},
    'morningRecess': {'afterPeriod': 2, 'mins': 15, 'enabled': false},
    'afternoonRecess': {'afterPeriod': 6, 'mins': 15, 'enabled': false},
  });

  test('whole-day and fully blocked no-class dates leave the calendar', () {
    final calendar = attendanceMeetupCalendar(
      start: DateTime.utc(2026, 11, 9), // Monday
      end: DateTime.utc(2026, 11, 30),
      today: '2026-11-19',
      slots: const [
        (day: 1, period: 0),
        (day: 1, period: 1),
        (day: 2, period: 0),
      ],
      config: timing,
      noClassDays: const [
        NoClassDayInfo(
          date: '2026-11-16',
          scope: 'whole_day',
          reason: 'Typhoon',
        ),
        NoClassDayInfo(date: '2026-11-17', scope: 'am', reason: 'Inset'),
      ],
    );

    // Both Monday meetups and Tuesday's AM-only meetup are cancelled.
    expect(calendar.containsKey('2026-11-16'), isFalse);
    expect(calendar.containsKey('2026-11-17'), isFalse);
    // The previous week still counts normally.
    expect(calendar['2026-11-09'], 2);
    expect(calendar['2026-11-10'], 1);
    expect(calendar.values.fold<int>(0, (a, b) => a + b), 3);
  });

  test('an AM cancellation keeps the subject PM meetups', () {
    const slots = [(day: 2, period: 0), (day: 2, period: 5)];
    const am = NoClassDayInfo(date: '2026-11-17', scope: 'am', reason: 'Inset');
    final calendar = attendanceMeetupCalendar(
      start: DateTime.utc(2026, 11, 17),
      end: DateTime.utc(2026, 11, 25),
      today: '2026-11-17',
      slots: slots,
      config: timing,
      noClassDays: const [am],
    );

    expect(calendar['2026-11-17'], 1);
    // The day still held class, so it is not a full cancellation.
    expect(
      noClassForDate(const [am], '2026-11-17', slots, timing),
      isNull,
    );
    expect(
      noClassBlocksPeriod(am, timing, 0),
      isTrue,
    );
    expect(
      noClassBlocksPeriod(am, timing, 5),
      isFalse,
    );
  });

  test('whole-day no-class drops a fallback weekday meetup', () {
    final calendar = attendanceMeetupCalendar(
      start: DateTime.utc(2026, 11, 16),
      end: DateTime.utc(2026, 11, 20),
      today: '2026-11-17',
      slots: const [],
      noClassDays: const [
        NoClassDayInfo(
          date: '2026-11-16',
          scope: 'whole_day',
          reason: 'Holiday',
        ),
      ],
    );

    expect(calendar, {'2026-11-17': 1});
  });

  test('no-class message matches the web wording', () {
    expect(
      noClassMessage(
        const NoClassDayInfo(
          date: '2026-11-16',
          scope: 'whole_day',
          reason: 'Typhoon',
        ),
        '2026-11-16',
      ),
      'No class on 2026-11-16 — Typhoon',
    );
    expect(
      noClassMessage(
        const NoClassDayInfo(date: '2026-11-16', scope: 'am', reason: 'Inset'),
        '2026-11-16',
      ),
      'No class on 2026-11-16 (AM only) — Inset',
    );
  });
}
