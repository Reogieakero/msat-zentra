import 'package:flutter_test/flutter_test.dart';
import 'package:zentra_mobile/features/portal/portal_widgets.dart';
import 'package:zentra_mobile/shared/attendance_meetups.dart';
import 'package:zentra_mobile/shared/models.dart';

String _key(DateTime date) {
  final month = date.month.toString().padLeft(2, '0');
  final day = date.day.toString().padLeft(2, '0');
  return '${date.year}-$month-$day';
}

PortalScheduleSlot _slot(int day, int period, {String subjectId = 'ap7'}) =>
    PortalScheduleSlot(
      id: 'slot-$day-$period',
      day: day,
      period: period,
      status: 'APPROVED',
      subjectId: subjectId,
      subjectName: 'Araling Panlipunan 7',
      subjectCode: 'AP7',
    );

PortalAttendanceLogEntry _log(
  String date,
  int slot,
  String status, {
  String id = 'row',
}) => PortalAttendanceLogEntry(
  id: id,
  date: '${date}T00:00:00.000Z',
  slot: slot,
  session: 'AM',
  status: status,
);

void main() {
  test('attendance labels show whole percentages', () {
    expect(attendancePercentLabel(2 / 57), '4');
    expect(attendancePercentLabel(0.035), '4');
    expect(attendancePercentLabel(0.8), '80');
    expect(attendancePercentLabel(0), '0');
  });

  test('counts elapsed meetups and treats unmarked days as absent', () {
    final days = <PortalAttendanceHeatDay>[];
    final log = <PortalAttendanceLogEntry>[];
    final weekdays = <int>{1, 2, 3, 4, 5};
    final slots = [for (final day in weekdays) _slot(day, 0)];
    var cursor = DateTime.utc(2026, 6, 8); // Monday
    var counted = 0;
    var present = 0;
    while (counted < 57) {
      if (weekdays.contains(cursor.weekday)) {
        final date = _key(cursor);
        final isPresent = present < 2;
        days.add(
          PortalAttendanceHeatDay(
            date: date,
            state: isPresent ? 'present' : 'missing',
          ),
        );
        if (isPresent) {
          log.add(_log(date, 0, 'present', id: 'r$present'));
          present += 1;
        }
        counted += 1;
      }
      cursor = cursor.add(const Duration(days: 1));
    }
    // These never add a meetup.
    days.add(PortalAttendanceHeatDay(date: '2030-01-01', state: 'upcoming'));
    days.add(PortalAttendanceHeatDay(date: '2030-01-02', state: 'no-class'));
    days.add(PortalAttendanceHeatDay(date: '2030-01-03', state: 'none'));

    final totals = computeMeetupAttendanceTotals(
      days: days,
      log: log,
      slots: slots,
      subjectId: 'ap7',
    );

    expect(totals, isNotNull);
    expect(totals!.total, 57);
    expect(totals.present, 2);
    expect(totals.absent, 55);
    expect(totals.late, 0);
    expect(totals.excused, 0);
    expect(totals.rate, closeTo(2 / 57, 0.000001));
  });

  test('counts the whole term even when the API hides pre-enrolment days', () {
    final start = DateTime.utc(2026, 6, 8); // Monday
    final end = DateTime.utc(2026, 9, 9);
    final today = DateTime.utc(2026, 8, 25); // the 57th weekday
    final days = <PortalAttendanceHeatDay>[];
    final log = <PortalAttendanceLogEntry>[];
    var elapsedWeekdays = 0;
    for (
      var cursor = start;
      !cursor.isAfter(end);
      cursor = cursor.add(const Duration(days: 1))
    ) {
      if (cursor.weekday < 1 || cursor.weekday > 5) {
        days.add(PortalAttendanceHeatDay(date: _key(cursor), state: 'none'));
        continue;
      }
      if (cursor.isAfter(today)) {
        days.add(
          PortalAttendanceHeatDay(date: _key(cursor), state: 'upcoming'),
        );
        continue;
      }
      elapsedWeekdays += 1;
      if (elapsedWeekdays <= 2) {
        days.add(PortalAttendanceHeatDay(date: _key(cursor), state: 'present'));
        log.add(_log(_key(cursor), 0, 'present', id: 'r$elapsedWeekdays'));
      } else {
        // The API hides days before the learner's account/roster row as
        // `none`, even though the adviser card counts them.
        days.add(PortalAttendanceHeatDay(date: _key(cursor), state: 'none'));
      }
    }
    final slots = [
      for (final day in {1, 2, 3, 4, 5}) _slot(day, 0),
    ];

    final totals = computeMeetupAttendanceTotals(
      days: days,
      log: log,
      slots: slots,
      subjectId: 'ap7',
      startDate: '2026-06-08',
      endDate: '2026-09-09',
      today: '2026-08-25',
    );

    expect(totals, isNotNull);
    expect(totals!.total, 57);
    expect(totals.present, 2);
    expect(totals.absent, 55);

    final detail = PortalSubjectAttendanceDetail(
      subjectId: 'ap7',
      subjectName: 'Araling Panlipunan 7',
      subjectCode: 'AP7',
      summary: PortalAttendanceSummary(
        rate: 1,
        present: 2,
        absent: 0,
        late: 0,
        excused: 0,
        total: 2,
        isRisk: false,
        hasMarks: true,
      ),
      log: log,
      days: days,
      heatStart: '2026-06-08',
      heatEnd: '2026-09-09',
      heatToday: '2026-08-25',
    );
    final view = withMeetupAttendance(detail, slots);
    expect(view.summary.total, 57);
    expect(view.summary.absent, 55);
    final hiddenElapsed = view.days.firstWhere(
      (day) => day.date == '2026-07-01',
    );
    expect(hiddenElapsed.state, 'absent');
    final future = view.days.firstWhere((day) => day.date == '2026-09-01');
    expect(future.state, 'upcoming');
  });

  test('counts every scheduled period and caps late/excused marks', () {
    final days = <PortalAttendanceHeatDay>[
      PortalAttendanceHeatDay(date: '2026-06-08', state: 'present'),
      PortalAttendanceHeatDay(date: '2026-06-09', state: 'present'),
    ];
    // The subject meets twice on both Monday and Tuesday.
    final slots = [_slot(1, 0), _slot(1, 1), _slot(2, 0), _slot(2, 1)];
    final log = [
      _log('2026-06-08', 0, 'present', id: 'p1'),
      _log('2026-06-08', 1, 'late', id: 'l1'),
      _log('2026-06-09', 0, 'present', id: 'p2'),
      _log('2026-06-09', 1, 'late', id: 'l2'),
      _log('2026-06-09', 2, 'late', id: 'l3'),
    ];

    final totals = computeMeetupAttendanceTotals(
      days: days,
      log: log,
      slots: slots,
      subjectId: 'ap7',
    );

    expect(totals, isNotNull);
    expect(totals!.total, 4);
    expect(totals.present, 2);
    // Four meetups total: two present and two late (the extra late row is
    // capped, never pushing absent below zero).
    expect(totals.late, 2);
    expect(totals.absent, 0);
  });

  test('falls back to one meetup per scheduled day without a timetable', () {
    final totals = computeMeetupAttendanceTotals(
      days: <PortalAttendanceHeatDay>[
        PortalAttendanceHeatDay(date: '2026-06-08', state: 'missing'),
        PortalAttendanceHeatDay(date: '2026-06-09', state: 'present'),
      ],
      log: [_log('2026-06-09', 0, 'present')],
      slots: const [],
      subjectId: 'ap7',
    );

    expect(totals, isNotNull);
    expect(totals!.total, 2);
    expect(totals.present, 1);
    expect(totals.absent, 1);
  });

  test('the list row and overall summary use the rebuilt meetups', () {
    final base = PortalSubjectAttendance(
      subjectId: 'ap7',
      subjectName: 'Araling Panlipunan 7',
      subjectCode: 'AP7',
      teacherName: 'Akero',
      present: 2,
      absent: 0,
      late: 0,
      excused: 0,
      total: 2,
      rate: 1,
      hasMarks: true,
    );
    final detail = PortalSubjectAttendanceDetail.fromJson({
      'subject': {'id': 'ap7', 'name': 'Araling Panlipunan 7', 'code': 'AP7'},
      'summary': {
        'present': 2,
        'absent': 55,
        'late': 0,
        'excused': 0,
        'total': 57,
        'hasMarks': true,
        'rate': 2 / 57,
        'isRisk': true,
      },
      'log': const [],
      'heatmap': const {'days': []},
    });

    final row = withMeetupSubjectSummary(base, detail);
    final overall = meetupOverallSummary([row]);

    expect(row.total, 57);
    expect(row.present, 2);
    expect(row.absent, 55);
    expect(row.percent, 4);
    expect(overall.total, 57);
    expect(overall.present, 2);
    expect(overall.absent, 55);
    expect(overall.isRisk, isTrue);
  });

  test('the detail view exposes the meetup summary and red absences', () {
    final detail = PortalSubjectAttendanceDetail.fromJson({
      'subject': {'id': 'ap7', 'name': 'Araling Panlipunan 7', 'code': 'AP7'},
      'term': {
        'id': 't2',
        'termNumber': 2,
        'schoolYearId': 'y1',
        'schoolYearName': 'SY 2026-2027',
        'startDate': '2026-09-16T00:00:00.000Z',
        'endDate': '2026-12-18T00:00:00.000Z',
      },
      'summary': {
        'present': 1,
        'absent': 0,
        'late': 0,
        'excused': 0,
        'total': 1,
        'hasMarks': true,
        'rate': 1,
        'isRisk': false,
      },
      'log': [
        {
          'id': 'r1',
          'date': '2026-09-16T00:00:00.000Z',
          'slot': 0,
          'session': 'AM',
          'status': 'present',
        },
      ],
      'heatmap': {
        'startDate': '2026-09-16',
        'endDate': '2026-12-18',
        'today': '2026-09-18',
        'days': [
          {'date': '2026-09-16', 'state': 'present'},
          {'date': '2026-09-17', 'state': 'missing'},
        ],
      },
    });
    final slots = [_slot(3, 0), _slot(4, 0)];

    final view = withMeetupAttendance(detail, slots);

    expect(view.summary.total, 2);
    expect(view.summary.present, 1);
    expect(view.summary.absent, 1);
    expect(view.days.map((day) => day.state), ['present', 'absent']);
  });

  test('a no-class day keeps its saved rows out of the attendance log', () {
    final detail = PortalSubjectAttendanceDetail.fromJson({
      'subject': {'id': 'ap7', 'name': 'Araling Panlipunan 7', 'code': 'AP7'},
      'summary': {
        'present': 2,
        'absent': 0,
        'late': 0,
        'excused': 0,
        'total': 2,
        'hasMarks': true,
        'rate': 1,
        'isRisk': false,
      },
      'log': [
        {
          'id': 'r1',
          'date': '2026-09-16T00:00:00.000Z',
          'slot': 0,
          'session': 'AM',
          'status': 'present',
        },
        {
          'id': 'r2',
          'date': '2026-09-17T00:00:00.000Z',
          'slot': 0,
          'session': 'AM',
          'status': 'absent',
        },
      ],
      'heatmap': {
        'startDate': '2026-09-16',
        'endDate': '2026-12-18',
        'today': '2026-09-18',
        'days': [
          {'date': '2026-09-16', 'state': 'present'},
          {'date': '2026-09-17', 'state': 'no-class'},
        ],
      },
    });

    final view = withMeetupAttendance(detail, [_slot(3, 0), _slot(4, 0)]);

    expect(view.summary.total, 1);
    expect(view.summary.present, 1);
    expect(view.log.map((entry) => entry.id), ['r1']);
    expect(
      view.days.firstWhere((day) => day.date == '2026-09-17').state,
      'no-class',
    );
  });
}
