// Client-side meetup statistics for the learner Attendance desks.
//
// The adviser Student Profile receives its meetup totals from the teacher-only
// `GET /api/teacher/advisory/students/:id/attendance` endpoint. The learner
// portal cannot call that endpoint, so the mobile app rebuilds the same
// denominator from the data it already has:
//
// - `GET /api/student/schedule` → the published day/period slots.
// - `GET /api/student/subjects/:id/attendance` → the term dates, heatmap and
//   recorded log.
//
// Every scheduled timetable slot from the term start through today is one
// meetup. A slot without a recorded `present` mark is an absence until a
// teacher edits it. The heatmap's pre-enrolment `none` days must not shorten
// the denominator — the adviser card counts the whole term — so the term
// bounds and the schedule drive the total instead.
//
// Approximations:
// - A partially cancelled half-day still counts that day's whole slot count:
//   the learner payload does not say which period was cancelled. A day whose
//   meetups are all cancelled reads `no-class` and is skipped.
// - A subject with no published timetable falls back to one meetup per
//   scheduled day (the heatmap's own weekday fallback).

import 'dart:math' as math;

import 'models.dart';

class MeetupAttendanceTotals {
  final int present;
  final int absent;
  final int late;
  final int excused;
  final int total;

  const MeetupAttendanceTotals({
    required this.present,
    required this.absent,
    required this.late,
    required this.excused,
    required this.total,
  });

  double get rate => total == 0 ? 0 : present / total;
  bool get hasMarks => total > 0;
  bool get isRisk => total > 0 && rate < 0.8;

  PortalAttendanceSummary toSummary() => PortalAttendanceSummary(
    rate: rate,
    present: present,
    absent: absent,
    late: late,
    excused: excused,
    total: total,
    isRisk: isRisk,
    hasMarks: hasMarks,
  );
}

DateTime? _dateOnly(String? value) {
  if (value == null || value.length < 10) return null;
  final parsed = DateTime.tryParse(value.substring(0, 10));
  if (parsed == null) return null;
  return DateTime(parsed.year, parsed.month, parsed.day);
}

String _dateKey(DateTime date) {
  final month = date.month.toString().padLeft(2, '0');
  final day = date.day.toString().padLeft(2, '0');
  return '${date.year}-$month-$day';
}

String _rowDateKey(String iso) => iso.length >= 10 ? iso.substring(0, 10) : iso;

Map<int, Set<int>> _periodsByWeekday(
  List<PortalScheduleSlot> slots,
  String subjectId,
) {
  final periods = <int, Set<int>>{};
  for (final slot in slots) {
    if (slot.subjectId != subjectId) continue;
    periods.putIfAbsent(slot.day, () => <int>{}).add(slot.period);
  }
  return periods;
}

/// Rebuilds one subject's elapsed-meetup totals from its term bounds, heatmap,
/// recorded log and published timetable slots. Returns `null` when no scheduled
/// day has elapsed, so callers keep the server's recorded summary.
MeetupAttendanceTotals? computeMeetupAttendanceTotals({
  required List<PortalAttendanceHeatDay> days,
  required List<PortalAttendanceLogEntry> log,
  required List<PortalScheduleSlot> slots,
  required String subjectId,
  String? startDate,
  String? endDate,
  String? today,
}) {
  final periodsByWeekday = _periodsByWeekday(slots, subjectId);
  final hasSchedule = periodsByWeekday.isNotEmpty;
  final stateByDate = <String, String>{
    for (final day in days) day.date: day.state,
  };

  // Scheduled meetups per date, including elapsed unmarked days. Count from
  // the term start rather than the heatmap's `none` days: a mid-year account
  // can have its earlier meetups hidden by the API's enrolment window.
  final meetupsByDate = <String, int>{};
  var total = 0;
  final start = _dateOnly(startDate);
  final end = _dateOnly(endDate);
  if (start != null && end != null) {
    final todayDate = _dateOnly(today) ?? DateTime.now();
    final last = todayDate.isBefore(end) ? todayDate : end;
    for (
      var cursor = start;
      !cursor.isAfter(last);
      cursor = cursor.add(const Duration(days: 1))
    ) {
      final weekday = cursor.weekday;
      final periods = periodsByWeekday[weekday];
      if (hasSchedule && (periods == null || periods.isEmpty)) continue;
      final key = _dateKey(cursor);
      final state = stateByDate[key];
      if (state == 'no-class' || state == 'upcoming') continue;
      final count = hasSchedule ? periods!.length : 1;
      meetupsByDate[key] = count;
      total += count;
    }
  } else {
    // Legacy payload without term bounds: use the heatmap's scheduled days.
    for (final day in days) {
      if (day.state == 'none' ||
          day.state == 'upcoming' ||
          day.state == 'no-class') {
        continue;
      }
      final date = DateTime.tryParse(day.date);
      if (date == null) continue;
      // No published slots for this subject (legacy grid) → one meetup per
      // scheduled day, matching the adviser endpoint's weekday fallback.
      final count = hasSchedule
          ? (periodsByWeekday[date.weekday]?.length ?? 0)
          : 1;
      if (count <= 0) continue;
      final key = _rowDateKey(day.date);
      meetupsByDate[key] = count;
      total += count;
    }
  }
  if (total == 0) return null;

  final presentSlots = <String, Set<int>>{};
  final lateSlots = <String, Set<int>>{};
  final excusedSlots = <String, Set<int>>{};
  for (final row in log) {
    final key = _rowDateKey(row.date);
    if (!meetupsByDate.containsKey(key)) continue;
    if (row.status == 'present') {
      presentSlots.putIfAbsent(key, () => <int>{}).add(row.slot);
    } else if (row.status == 'late') {
      lateSlots.putIfAbsent(key, () => <int>{}).add(row.slot);
    } else if (row.status == 'excused') {
      excusedSlots.putIfAbsent(key, () => <int>{}).add(row.slot);
    }
  }

  var present = 0;
  var lateRaw = 0;
  var excusedRaw = 0;
  for (final entry in meetupsByDate.entries) {
    final count = entry.value;
    present += math.min(count, presentSlots[entry.key]?.length ?? 0);
    lateRaw += lateSlots[entry.key]?.length ?? 0;
    excusedRaw += excusedSlots[entry.key]?.length ?? 0;
  }
  final late = math.min(lateRaw, math.max(0, total - present));
  final excused = math.min(excusedRaw, math.max(0, total - present - late));
  final absent = math.max(0, total - present - late - excused);
  return MeetupAttendanceTotals(
    present: present,
    absent: absent,
    late: late,
    excused: excused,
    total: total,
  );
}

/// What a heatmap square should read once the schedule and term bounds are
/// known. Recorded marks and cancellations stay as they are; an elapsed
/// scheduled day the API hid as `none` (pre-enrolment) becomes an absence.
String _displayState(
  PortalAttendanceHeatDay day,
  Map<int, Set<int>> periodsByWeekday,
  String? todayKey,
) {
  if (day.state == 'present' ||
      day.state == 'absent' ||
      day.state == 'late' ||
      day.state == 'excused' ||
      day.state == 'no-class' ||
      day.state == 'upcoming') {
    return day.state;
  }
  if (periodsByWeekday.isEmpty) {
    return day.state == 'missing' ? 'absent' : day.state;
  }
  final date = DateTime.tryParse(day.date);
  if (date == null) return day.state == 'missing' ? 'absent' : day.state;
  final periods = periodsByWeekday[date.weekday];
  if (periods == null || periods.isEmpty) return 'none';
  if (todayKey != null && day.date.compareTo(todayKey) > 0) return 'upcoming';
  return 'absent';
}

/// The detail payload with the server's recorded summary replaced by the
/// meetup totals and elapsed unmarked heatmap days rendered as absences.
PortalSubjectAttendanceDetail withMeetupAttendance(
  PortalSubjectAttendanceDetail detail,
  List<PortalScheduleSlot> slots,
) {
  final totals = computeMeetupAttendanceTotals(
    days: detail.days,
    log: detail.log,
    slots: slots,
    subjectId: detail.subjectId,
    startDate: detail.heatStart,
    endDate: detail.heatEnd,
    today: detail.heatToday,
  );
  final periodsByWeekday = _periodsByWeekday(slots, detail.subjectId);
  final todayDate = _dateOnly(detail.heatToday);
  final todayKey = todayDate == null ? null : _dateKey(todayDate);
  // A cancelled day never held a meetup, so a retroactively declared no-class
  // day must not keep a saved/auto-absent row in the learner's log either.
  final cancelledDates = <String>{
    for (final day in detail.days)
      if (day.state == 'no-class') _rowDateKey(day.date),
  };
  return PortalSubjectAttendanceDetail(
    subjectId: detail.subjectId,
    subjectName: detail.subjectName,
    subjectCode: detail.subjectCode,
    sectionName: detail.sectionName,
    gradeLevel: detail.gradeLevel,
    term: detail.term,
    summary: totals?.toSummary() ?? detail.summary,
    log: [
      for (final entry in detail.log)
        if (!cancelledDates.contains(_rowDateKey(entry.date))) entry,
    ],
    days: [
      for (final day in detail.days)
        PortalAttendanceHeatDay(
          date: day.date,
          state: _displayState(day, periodsByWeekday, todayKey),
        ),
    ],
    heatStart: detail.heatStart,
    heatEnd: detail.heatEnd,
    heatToday: detail.heatToday,
  );
}

/// Overall Attendance desk summary from the rebuilt subject rows.
PortalAttendanceSummary meetupOverallSummary(
  List<PortalSubjectAttendance> subjects,
) {
  var present = 0;
  var absent = 0;
  var late = 0;
  var excused = 0;
  var total = 0;
  for (final subject in subjects) {
    present += subject.present;
    absent += subject.absent;
    late += subject.late;
    excused += subject.excused;
    total += subject.total;
  }
  final rate = total == 0 ? 0.0 : present / total;
  return PortalAttendanceSummary(
    rate: rate,
    present: present,
    absent: absent,
    late: late,
    excused: excused,
    total: total,
    isRisk: total > 0 && rate < 0.8,
    hasMarks: total > 0,
  );
}
