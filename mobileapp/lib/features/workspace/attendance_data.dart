import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/api_client.dart';
import '../adviser/schedule_timing.dart';
import '../teacher/gradebook_data.dart' show RecordLearner;

const attendanceLabels = {
  'present': 'Present',
  'absent': 'Absent',
  'late': 'Late',
  'excused': 'Excused',
};

final attendanceClockProvider = Provider<DateTime Function()>(
  (_) => DateTime.now,
);

String attendanceDay(DateTime date) => date.toIso8601String().substring(0, 10);

/// One administrator no-class declaration for a date (`whole_day`, `am`, `pm`).
class NoClassDayInfo {
  const NoClassDayInfo({
    required this.date,
    required this.scope,
    required this.reason,
  });
  final String date;
  final String scope;
  final String reason;

  bool get isWholeDay => scope == 'whole_day';

  factory NoClassDayInfo.fromJson(Map json) {
    final raw = json['date']?.toString() ?? '';
    return NoClassDayInfo(
      date: raw.length >= 10 ? raw.substring(0, 10) : raw,
      scope: json['scope']?.toString() ?? 'whole_day',
      reason: json['reason']?.toString() ?? 'No classes',
    );
  }
}

/// Parses the `noClassDays` array `/api/attendance/subject-days` returns.
List<NoClassDayInfo> noClassDaysFrom(Object? raw) => raw is List
    ? [
        for (final row in raw)
          if (row is Map) NoClassDayInfo.fromJson(row),
      ]
    : const [];

/// The same rule the server's `blocksPeriod` uses: a whole-day declaration
/// cancels every meetup, an AM/PM one only the periods in that half.
bool noClassBlocksPeriod(
  NoClassDayInfo? entry,
  SchoolDayConfig? config,
  int period,
) {
  if (entry == null) return false;
  if (entry.isWholeDay) return true;
  final after = config?.lunchAfterPeriod;
  if (after == null) return false;
  return entry.scope == (period < after ? 'am' : 'pm');
}

/// Web `noClassForDate`: a whole-day row always cancels; an AM/PM row cancels
/// only when every one of this subject's periods that weekday falls inside the
/// cancelled half.
NoClassDayInfo? noClassForDate(
  List<NoClassDayInfo> days,
  String date,
  List<({int day, int period})> slots,
  SchoolDayConfig? config,
) {
  NoClassDayInfo? hit;
  for (final day in days) {
    if (day.date == date) {
      hit = day;
      break;
    }
  }
  final entry = hit;
  if (entry == null) return null;
  if (entry.isWholeDay) return entry;
  final parsed = DateTime.tryParse(date);
  if (parsed == null) return entry;
  final periods = slots
      .where((slot) => slot.day == parsed.weekday)
      .map((slot) => slot.period)
      .toList();
  if (periods.isEmpty) return entry;
  final after = config?.lunchAfterPeriod;
  if (after == null) return null;
  final outside = periods.any(
    (period) => (period < after ? 'am' : 'pm') != entry.scope,
  );
  return outside ? null : entry;
}

/// The gate/notice copy, matching web's teacher attendance desk.
String noClassMessage(NoClassDayInfo entry, String date) =>
    'No class on $date'
    '${entry.isWholeDay ? '' : ' (${entry.scope.toUpperCase()} only)'} — '
    '${entry.reason}';

/// Elapsed meetup calendar for one subject (date → period count), matching the
/// server's `loadSubjectMeetups`: whole-day cancellations drop out, and an
/// AM/PM cancellation drops only the periods in that half when the day shape is
/// known. A subject without a published grid keeps one meetup per weekday.
Map<String, int> attendanceMeetupCalendar({
  required DateTime start,
  required DateTime end,
  required String today,
  required List<({int day, int period})> slots,
  SchoolDayConfig? config,
  List<NoClassDayInfo> noClassDays = const [],
}) {
  final byDate = {for (final day in noClassDays) day.date: day};
  final calendar = <String, int>{};
  // Compare date-only UTC midnights so a +08 device never shifts the "today"
  // cutoff by one day.
  final todayDate = today.length >= 10
      ? DateTime.tryParse('${today.substring(0, 10)}T00:00:00Z')
      : null;
  if (todayDate == null) return calendar;
  final endDate = DateTime.utc(end.year, end.month, end.day);
  final last = todayDate.isBefore(endDate) ? todayDate : endDate;
  for (
    var day = DateTime.utc(start.year, start.month, start.day);
    !day.isAfter(last);
    day = day.add(const Duration(days: 1))
  ) {
    final key = attendanceDay(day);
    final cancellation = byDate[key];
    if (cancellation?.isWholeDay == true) continue;
    final count = slots.isEmpty
        ? (day.weekday <= 5 ? 1 : 0)
        : slots
              .where((slot) => slot.day == day.weekday)
              .map((slot) => slot.period)
              .toSet()
              .where(
                (period) => !noClassBlocksPeriod(cancellation, config, period),
              )
              .length;
    if (count > 0) calendar[key] = count;
  }
  return calendar;
}

class AttendancePair {
  AttendancePair(
    this.sectionId,
    this.sectionName,
    this.subjectId,
    this.subjectName, {
    this.gradeLevel,
  });
  final String sectionId, sectionName, subjectId, subjectName;
  final String? gradeLevel;
  final slots = <({int day, int period})>[];
  SchoolDayConfig? config;
  String get key => '$sectionId|$subjectId';
}

class AttendanceAccess {
  AttendanceAccess(this.me, this.pairs, this.config, this.advisoryIds);
  final Map me;
  final List<AttendancePair> pairs;
  final SchoolDayConfig? config;
  final Set<String> advisoryIds;
  bool get linked => me['teacherName'] is Map;
  bool get entered => me['termGrant'] is Map;
  String get teacherId => (me['teacherName'] as Map?)?['id']?.toString() ?? '';
  bool canMark(AttendancePair pair) =>
      entered &&
      ((me['termGrant'] as Map)['attendanceVerified'] == true ||
          advisoryIds.contains(pair.sectionId));
}

class AttendanceGate {
  const AttendanceGate(
    this.slot,
    this.message, {
    this.locked = true,
    this.pastDue = false,
  });
  final int slot;
  final String message;
  final bool locked, pastDue;
}

/// Same week/date and live-period rules as web, always in Philippine time.
AttendanceGate attendanceGate(
  AttendancePair pair,
  SchoolDayConfig? config,
  String date,
  String? start,
  String? end,
  DateTime instant, {
  NoClassDayInfo? noClass,
}) {
  final now = philippineTime(instant);
  final today = attendanceDay(now);
  final selected = DateTime.parse(date);
  if (start == null || end == null) {
    return const AttendanceGate(
      1,
      'Term dates are unavailable. Refresh to try again.',
    );
  }
  if (date.compareTo(start) < 0 || date.compareTo(end) > 0) {
    return const AttendanceGate(1, 'This date is outside the selected term.');
  }
  if (noClass != null) {
    return AttendanceGate(1, noClassMessage(noClass, date));
  }
  if (selected.weekday > 5 ||
      !pair.slots.any((s) => s.day == selected.weekday)) {
    return const AttendanceGate(1, 'No scheduled meetup on this date.');
  }
  if (date.compareTo(today) > 0) {
    return const AttendanceGate(1, 'Future sheets are not available.');
  }
  final monday = attendanceDay(
    DateTime.utc(
      now.year,
      now.month,
      now.day,
    ).subtract(Duration(days: now.weekday - 1)),
  );
  if (date.compareTo(monday) < 0) {
    return const AttendanceGate(
      1,
      'Previous-week attendance is read-only.',
      pastDue: true,
    );
  }
  // Web uses slot 1 for editable historical dates.
  if (date.compareTo(today) < 0) {
    return const AttendanceGate(
      1,
      'Past meetup · editable this week.',
      locked: false,
      pastDue: true,
    );
  }
  if (config == null) {
    return const AttendanceGate(
      1,
      'Schedule times are unavailable. Refresh to try again.',
    );
  }
  final timed =
      pair.slots
          .where(
            (s) =>
                s.day == now.weekday &&
                s.period >= 0 &&
                s.period < config.periods.length,
          )
          .toList()
        ..sort((a, b) => a.period.compareTo(b.period));
  if (timed.isEmpty) return const AttendanceGate(1, 'No meetup today.');
  final minute = now.hour * 60 + now.minute;
  final todayEnd = timed
      .map((s) => config.periods[s.period].end)
      .reduce((a, b) => a > b ? a : b);
  String clock(int m) =>
      '${(m ~/ 60).toString().padLeft(2, '0')}:${(m % 60).toString().padLeft(2, '0')}';
  for (final s in timed) {
    final t = config.periods[s.period];
    if (minute >= t.start && minute < t.end) {
      return AttendanceGate(
        s.period + 1,
        'Live now · ends ${clock(t.end)}',
        locked: false,
      );
    }
  }
  final done = timed
      .where((s) => minute >= config.periods[s.period].end)
      .lastOrNull;
  if (done != null) {
    return AttendanceGate(
      done.period + 1,
      'Class ended · you can still edit today.',
      locked: false,
      pastDue: minute >= todayEnd,
    );
  }
  final next = timed.first;
  return AttendanceGate(
    next.period + 1,
    'Opens at ${clock(config.periods[next.period].start)}.',
  );
}

class AttendanceLearner {
  AttendanceLearner(Map json)
    : id = json['studentId'] as String,
      lrn = json['lrn']?.toString() ?? '',
      exempt = json['admExempt'] == true,
      name = RecordLearner({'id': json['studentId'], 'name': json['name']})
          .displayName;
  final String id, name, lrn;
  final bool exempt;
}

class AttendanceSheet {
  AttendanceSheet({
    required this.learners,
    required this.marks,
    required this.gate,
    required this.termId,
    required this.start,
    required this.end,
    required this.mine,
    required this.canMark,
    this.assignmentId,
    this.owner,
    this.noClass,
    this.marksUnavailable = false,
  });
  final List<AttendanceLearner> learners;
  final Map<String, String> marks;
  final AttendanceGate gate;
  final String termId;
  final String? start, end, assignmentId, owner;

  /// The administrator's cancellation for this sheet's date, if it cancels all
  /// of this subject's meetups that day (whole-day, or an AM/PM half that holds
  /// every period).
  final NoClassDayInfo? noClass;
  final bool mine, canMark;

  /// True when the sheet opened from cached roster/dates while the marks and
  /// subject-offer reads were unreachable. Local drafts still apply and any
  /// save queues through the outbox.
  final bool marksUnavailable;
}

class AttendanceService {
  AttendanceService(this.api);
  final ApiClient api;

  Future<AttendanceAccess> access() async {
    // This read decides whether the term opens, so it must never be answered
    // from the read cache: a payload captured just before the link/term grant
    // would keep showing the "verify this term" gate after linking.
    var me =
        (await api.dio.get(
              '/api/teacher/schedule/teachers/me',
              options: Options(extra: {'cache': 'reload'}),
            )).data
            as Map;
    if (me['teacherName'] != null && me['termGrant'] == null) {
      // A linked account opens a new term by itself — never ask for the code
      // again. The write returns the grant, so no second read is needed.
      final granted = (await api.dio.post(
        '/api/teacher/schedule/teachers/term-grant',
        data: const <String, dynamic>{},
      )).data;
      final termGrant = granted is Map ? granted['termGrant'] : null;
      if (termGrant is Map) me = {...me, 'termGrant': termGrant};
    }
    if (me['teacherName'] == null || me['termGrant'] == null) {
      return AttendanceAccess(me, [], null, {});
    }
    // strict=1: attendance is term-scoped (the sheet is written under the
    // selected term and the absence sweep only reads that term's grid), so a
    // previous term's stand-in classes must not appear here — saving them would
    // be rejected as SUBJECT_NOT_OFFERED. This mirrors the web desk.
    //
    // x-zentra-fresh: the read cache can hold an empty load from before the
    // administrator published the grid (or before this account linked its
    // teacher name). Serving it would say "No teaching load" while the teacher
    // does have a schedule today; revalidate instead. A dead network still
    // falls back to the cached payload.
    final results = await Future.wait([
      api.dio.get(
        '/api/teacher/my-load?strict=1',
        options: Options(headers: {'x-zentra-fresh': '1'}),
      ),
      api.dio.get('/api/teacher/advisory/sections'),
    ]);
    final pairs = <String, AttendancePair>{};
    for (final row in (results[0].data as Map)['slots'] as List) {
      if (row['status'] != 'SUBMITTED' && row['status'] != 'APPROVED') continue;
      final section = row['section'] as Map;
      final subject = row['subject'] as Map;
      final key = '${section['id']}|${subject['id']}';
      final pair = pairs.putIfAbsent(
        key,
        () => AttendancePair(
          section['id'] as String,
          section['name'] as String,
          subject['id'] as String,
          subject['name'] as String,
          gradeLevel: section['gradeLevel'] as String?,
        ),
      );
      pair.slots.add((day: row['day'] as int, period: row['period'] as int));
    }
    final configRaw = (results[0].data as Map)['config'];
    final config = configRaw is Map
        ? SchoolDayConfig.fromJson(Map<String, dynamic>.from(configRaw))
        : null;
    final pairList = pairs.values.toList();
    if (config != null) {
      for (final pair in pairList) {
        pair.config = config;
      }
    }
    return AttendanceAccess(me, pairList, config, {
      for (final s in (results[1].data as Map)['advisorySections'] as List)
        s['id'] as String,
    });
  }

  Future<AttendanceSheet> sheet(
    AttendanceAccess access,
    AttendancePair pair,
    String date,
    DateTime now,
  ) async {
    final results = await Future.wait([
      api.dio.get(
        '/api/attendance/section-roster',
        queryParameters: {'sectionId': pair.sectionId},
        // Marking must see a newly enlisted learner / new ADM exemption now,
        // even though the record desk caches the same roster for a minute.
        options: Options(extra: {'cache': 'reload'}),
      ),
      api.dio.get(
        '/api/attendance/subject-days',
        queryParameters: {
          'sectionId': pair.sectionId,
          'subjectId': pair.subjectId,
        },
      ),
    ]);
    final roster = results[0].data as Map;
    final days = results[1].data as Map;
    final termId = roster['termId'] as String;
    if (roster['sectionId'] != pair.sectionId || days['termId'] != termId) {
      throw const FormatException('Mismatched attendance scope');
    }
    String? day(Object? value) => value?.toString().substring(0, 10);
    final start = day(days['termStart']);
    final end = day(days['termEnd']);
    final noClass = noClassForDate(
      noClassDaysFrom(days['noClassDays']),
      date,
      pair.slots,
      access.config,
    );
    final gate = attendanceGate(
      pair,
      access.config,
      date,
      start,
      end,
      now,
      noClass: noClass,
    );
    final details = await Future.wait([
      _offlineTolerant(
        api.dio.get(
          '/api/attendance/subjects',
          queryParameters: {'sectionId': pair.sectionId, 'termId': termId},
        ),
      ),
      _offlineTolerant(
        api.dio.get(
          '/api/teacher/advisory/attendance',
          queryParameters: {
            'date': '${date}T00:00:00Z',
            'sectionId': pair.sectionId,
            'subjectId': pair.subjectId,
            'slot': gate.slot,
          },
        ),
      ),
    ]);
    final offerBody = details[0]?.data;
    final offered = offerBody is Map
        ? (offerBody['subjects'] as List? ?? const [])
              .cast<Map>()
              .where((s) => s['subjectId'] == pair.subjectId)
              .firstOrNull
        : null;
    final marksBody = details[1]?.data;
    final data = marksBody is Map ? marksBody : const <String, dynamic>{};
    final marksUnavailable = details[1] == null;
    final learners = [
      for (final s in roster['students'] as List) AttendanceLearner(s as Map),
    ]..sort((a, b) => a.name.compareTo(b.name));
    return AttendanceSheet(
      learners: learners,
      marks: {
        for (final m in (data['marks'] as List? ?? const []))
          if (attendanceLabels.containsKey(m['status']))
            m['studentId'] as String: m['status'] as String,
      },
      gate: gate,
      termId: termId,
      start: start,
      end: end,
      noClass: noClass,
      mine: data['mine'] != false,
      owner: (data['submittedBy'] as Map?)?['name']?.toString(),
      // Without the offer read (the offline warm has not run yet) the cached
      // access rules still decide; the server revalidates every queued write.
      canMark: offerBody is! Map
          ? access.canMark(pair)
          : access.canMark(pair) &&
                offered != null &&
                offered['canMark'] == true &&
                offered['takenByOther'] != true &&
                (offered['isMine'] != false ||
                    (offered['myAssignmentId']?.toString().isNotEmpty ??
                        false)),
      assignmentId: (offered?['myAssignmentId'] ?? offered?['assignmentId'])
          ?.toString(),
      marksUnavailable: marksUnavailable,
    );
  }

  /// A read that has no server answer (offline / transport failure) becomes
  /// `null` so the sheet can still open from what the cache already holds.
  /// Real HTTP answers (401/403/500) still throw.
  Future<Response<dynamic>?> _offlineTolerant(
    Future<Response<dynamic>> request,
  ) async {
    try {
      return await request;
    } on DioException catch (error) {
      if (error.response == null) return null;
      rethrow;
    }
  }
}
