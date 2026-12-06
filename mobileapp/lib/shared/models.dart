// Zentra mobile — shared DTOs.
// Field names mirror the Express JSON responses so no translation layer drifts.
// See backend/src/modules/teacher/teacher.routes.ts, attendance.routes.ts,
// anecdotal.routes.ts, academics routes.

import 'package:intl/intl.dart';

class SchoolYear {
  final String id;
  final String name;
  final bool isActive;
  final List<Term> terms;
  SchoolYear({required this.id, required this.name, required this.isActive, required this.terms});

  factory SchoolYear.fromJson(Map<String, dynamic> j) => SchoolYear(
        id: j['id'] as String,
        name: j['name'] as String,
        isActive: (j['isActive'] ?? j['is_active'] ?? false) as bool,
        terms: [for (final t in (j['terms'] as List? ?? [])) Term.fromJson(t as Map<String, dynamic>, j['id'] as String, j['name'] as String)],
      );
}

class Term {
  final String id;
  final String schoolYearId;
  final String schoolYearName;
  final int termNumber;
  final DateTime? startDate;
  final DateTime? endDate;
  Term({required this.id, required this.schoolYearId, required this.schoolYearName, required this.termNumber, this.startDate, this.endDate});

  factory Term.fromJson(Map<String, dynamic> j, String syId, [String syName = '']) => Term(
        id: j['id'] as String,
        schoolYearId: (j['schoolYearId'] ?? syId) as String,
        schoolYearName: (j['schoolYearName'] ?? syName) as String,
        termNumber: (j['termNumber'] ?? j['term_number'] ?? 1) as int,
        startDate: DateTime.tryParse(j['startDate']?.toString() ?? ''),
        endDate: DateTime.tryParse(j['endDate']?.toString() ?? ''),
      );

  Map<String, dynamic> toJson() => {
        'schoolYearId': schoolYearId,
        'schoolYearName': schoolYearName,
        'termId': id,
        'termNumber': termNumber,
        if (startDate != null) 'startDate': startDate!.toIso8601String(),
        if (endDate != null) 'endDate': endDate!.toIso8601String(),
      };

  factory Term.fromCache(Map<String, dynamic> j) => Term(
        id: j['termId'] as String,
        schoolYearId: j['schoolYearId'] as String,
        schoolYearName: j['schoolYearName'] as String? ?? '',
        termNumber: j['termNumber'] as int? ?? 1,
        startDate: DateTime.tryParse(j['startDate']?.toString() ?? ''),
        endDate: DateTime.tryParse(j['endDate']?.toString() ?? ''),
      );
}

class AdvisoryStudent {
  final String studentId;
  final String name;
  final String lrn;
  final bool hasAccount;
  final double? attendancePercentage;
  final int attendancePresent;
  final int attendanceTotal;
  final double? academicGrade;
  final double? computedAverage;
  final String riskLevel;
  final List<String> flags;
  AdvisoryStudent({
    required this.studentId,
    required this.name,
    required this.lrn,
    required this.hasAccount,
    this.attendancePercentage,
    this.attendancePresent = 0,
    this.attendanceTotal = 0,
    this.academicGrade,
    this.computedAverage,
    this.riskLevel = 'Low',
    this.flags = const [],
  });

  factory AdvisoryStudent.fromJson(Map<String, dynamic> j) => AdvisoryStudent(
        studentId: j['studentId'] as String? ?? '',
        name: j['name'] as String? ?? '',
        lrn: j['lrn'] as String? ?? '',
        hasAccount: (j['hasAccount'] ?? true) as bool,
        attendancePercentage: (j['attendancePercentage'] as num?)?.toDouble(),
        attendancePresent: (j['attendancePresent'] ?? 0) as int,
        attendanceTotal: (j['attendanceTotal'] ?? 0) as int,
        academicGrade: (j['academicGrade'] as num?)?.toDouble(),
        computedAverage: (j['computedAverage'] as num?)?.toDouble(),
        riskLevel: j['riskLevel'] as String? ?? 'Low',
        flags: [for (final f in (j['flags'] as List? ?? [])) f.toString()],
      );
}

class ClassSlot {
  final String id; // assignmentId or subjectId|sectionId
  final String subject;
  final String section;
  final String gradeLevel;
  final int studentCount;
  ClassSlot({required this.id, required this.subject, required this.section, required this.gradeLevel, required this.studentCount});
  factory ClassSlot.fromJson(Map<String, dynamic> j) => ClassSlot(
        id: j['id'].toString(),
        subject: j['subject'] as String? ?? '',
        section: j['section'] as String? ?? '',
        gradeLevel: j['gradeLevel'] as String? ?? '',
        studentCount: (j['studentCount'] ?? 0) as int,
      );
}

class TimetableSlot {
  final int day; // 1=Mon..5=Fri
  final int period;
  final String status;
  final String subjectName;
  final String subjectCode;
  final String sectionName;
  TimetableSlot({required this.day, required this.period, required this.status, required this.subjectName, required this.subjectCode, required this.sectionName});
  factory TimetableSlot.fromJson(Map<String, dynamic> j) => TimetableSlot(
        day: (j['day'] ?? 1) as int,
        period: (j['period'] ?? 0) as int,
        status: j['status'] as String? ?? '',
        subjectName: j['subject']?['name'] as String? ?? j['subjectName'] as String? ?? '',
        subjectCode: j['subject']?['code'] as String? ?? '',
        sectionName: j['section']?['name'] as String? ?? j['sectionName'] as String? ?? '',
      );
}

class GradeAssessment {
  final String id;
  final String title;
  final double maxScore;
  final String dateGiven;
  final Map<String, double> scores;
  GradeAssessment({required this.id, required this.title, required this.maxScore, required this.dateGiven, required this.scores});
  factory GradeAssessment.fromJson(Map<String, dynamic> j) => GradeAssessment(
        id: j['id'] as String,
        title: j['title'] as String? ?? '',
        maxScore: ((j['maxScore'] ?? 0) as num).toDouble(),
        dateGiven: j['dateGiven'] as String? ?? '',
        scores: {for (final e in ((j['scores'] ?? {}) as Map).entries) e.key.toString(): ((e.value ?? 0) as num).toDouble()},
      );
}

class GradeComponent {
  final String type; // WRITTEN_WORK | PERFORMANCE_TASK | EXAM
  final String label; // WW | PT | E
  final int weight;
  final List<GradeAssessment> assessments;
  GradeComponent({required this.type, required this.label, required this.weight, required this.assessments});
  factory GradeComponent.fromJson(Map<String, dynamic> j) => GradeComponent(
        type: j['type'] as String? ?? '',
        label: j['label'] as String? ?? '',
        weight: (j['weight'] ?? 0) as int,
        assessments: [for (final a in (j['assessments'] as List? ?? [])) GradeAssessment.fromJson(a as Map<String, dynamic>)],
      );
}

class GradebookStudent {
  final String id;
  final String name;
  final String lrn;
  final bool hasAccount;
  final Map<String, dynamic>? finalGrade;
  GradebookStudent({required this.id, required this.name, required this.lrn, required this.hasAccount, this.finalGrade});
  factory GradebookStudent.fromJson(Map<String, dynamic> j) => GradebookStudent(
        id: j['id'] as String? ?? j['studentId'] as String? ?? '',
        name: j['name'] as String? ?? '',
        lrn: j['lrn'] as String? ?? '',
        hasAccount: (j['hasAccount'] ?? true) as bool,
        finalGrade: j['final'] as Map<String, dynamic>?,
      );
}

class ApiException implements Exception {
  final String code;
  final String message;
  final int? statusCode;
  final Object? cause;
  ApiException(this.code, this.message, {this.statusCode, this.cause});
  @override
  String toString() => '$code: $message';
}

// ---------------------------------------------------------------------------
// Student / Parent portal DTOs (backend/src/services/portal/learnerData.service.ts)
// ---------------------------------------------------------------------------

class PortalTerm {
  final String id;
  final int termNumber;
  final String schoolYearId;
  final String schoolYearName;
  final String? startDate;
  final String? endDate;
  PortalTerm({
    required this.id,
    required this.termNumber,
    required this.schoolYearId,
    required this.schoolYearName,
    this.startDate,
    this.endDate,
  });
  factory PortalTerm.fromJson(Map<String, dynamic> j) => PortalTerm(
        id: j['id'] as String? ?? '',
        termNumber: (j['termNumber'] ?? 1) as int,
        schoolYearId: j['schoolYearId'] as String? ?? '',
        schoolYearName: j['schoolYearName'] as String? ?? '',
        startDate: j['startDate'] as String?,
        endDate: j['endDate'] as String?,
      );
  String get label => '$schoolYearName · Term $termNumber';
}

class PortalLearner {
  final String studentId;
  final String name;
  final String lrn;
  final String gradeLevel;
  final String? mascot;
  final String? photoUrl;
  final String? sectionId;
  final String? sectionName;
  final String? adviserName;
  final bool isAdm;
  final String? admStage;
  PortalLearner({
    required this.studentId,
    required this.name,
    required this.lrn,
    required this.gradeLevel,
    this.mascot,
    this.photoUrl,
    this.sectionId,
    this.sectionName,
    this.adviserName,
    this.isAdm = false,
    this.admStage,
  });
  factory PortalLearner.fromJson(Map<String, dynamic> j) => PortalLearner(
        studentId: j['studentId'] as String? ?? '',
        name: j['name'] as String? ?? '',
        lrn: j['lrn'] as String? ?? '',
        gradeLevel: j['gradeLevel'] as String? ?? '',
        mascot: j['mascot'] as String?,
        photoUrl: j['photoUrl'] as String?,
        sectionId: j['sectionId'] as String?,
        sectionName: j['sectionName'] as String?,
        adviserName: j['adviserName'] as String?,
        isAdm: (j['isAdm'] ?? false) as bool,
        admStage: j['admStage'] as String?,
      );
}

class PortalParent {
  final String name;
  final String? email;
  PortalParent({required this.name, this.email});
  factory PortalParent.fromJson(Map<String, dynamic> j) => PortalParent(
        name: j['fullName'] as String? ?? 'Parent account',
        email: j['email'] as String?,
      );
}

class PortalChild {
  final String studentId;
  final String name;
  final String lrn;
  final String gradeLevel;
  final String? sectionName;
  final String? relationship;
  PortalChild({
    required this.studentId,
    required this.name,
    required this.lrn,
    required this.gradeLevel,
    this.sectionName,
    this.relationship,
  });
  factory PortalChild.fromJson(Map<String, dynamic> j) => PortalChild(
        studentId: j['studentId'] as String? ?? '',
        name: j['name'] as String? ?? '',
        lrn: j['lrn'] as String? ?? '',
        gradeLevel: j['gradeLevel'] as String? ?? '',
        sectionName: j['sectionName'] as String?,
        relationship: j['relationship'] as String?,
      );
}

/// A guardian's pending request to be linked to a learner by LRN. Approved
/// links stop appearing here and show up as [PortalChild] instead.
class PortalLinkRequest {
  final String id;
  final String relationship;
  final bool approved;
  final String requestedAt;
  final String studentId;
  final String studentName;
  final String lrn;
  final String gradeLevel;
  final String? sectionName;
  PortalLinkRequest({
    required this.id,
    required this.relationship,
    required this.approved,
    required this.requestedAt,
    required this.studentId,
    required this.studentName,
    required this.lrn,
    required this.gradeLevel,
    this.sectionName,
  });
  factory PortalLinkRequest.fromJson(Map<String, dynamic> j) {
    final student = (j['student'] as Map?)?.cast<String, dynamic>() ?? const {};
    return PortalLinkRequest(
      id: j['id'] as String? ?? '',
      relationship: j['relationship'] as String? ?? 'Guardian',
      approved: j['approved'] as bool? ?? false,
      requestedAt: j['requestedAt'] as String? ?? '',
      studentId: student['studentId'] as String? ?? '',
      studentName: student['name'] as String? ?? '',
      lrn: student['lrn'] as String? ?? '',
      gradeLevel: student['gradeLevel'] as String? ?? '',
      sectionName: student['sectionName'] as String?,
    );
  }
}

class PortalGrade {
  final String id;
  final String subjectId;
  final String subjectName;
  final String subjectCode;
  final String? teacherName;
  final double? computedAverage;
  final double? transmutedGrade;
  final String? remarks;
  final String lockStatus;
  final bool isFinal;
  PortalGrade({
    required this.id,
    required this.subjectId,
    required this.subjectName,
    required this.subjectCode,
    this.teacherName,
    this.computedAverage,
    this.transmutedGrade,
    this.remarks,
    required this.lockStatus,
    this.isFinal = false,
  });
  factory PortalGrade.fromJson(Map<String, dynamic> j) => PortalGrade(
        id: j['id'] as String? ?? '',
        subjectId: j['subjectId'] as String? ?? '',
        subjectName: j['subjectName'] as String? ?? '',
        subjectCode: j['subjectCode'] as String? ?? '',
        teacherName: j['teacherName'] as String?,
        computedAverage: (j['computedAverage'] as num?)?.toDouble(),
        transmutedGrade: (j['transmutedGrade'] as num?)?.toDouble(),
        remarks: j['remarks'] as String?,
        lockStatus: j['lockStatus'] as String? ?? 'unlocked',
        isFinal: (j['isFinal'] ?? false) as bool,
      );
}

class PortalAttendanceSummary {
  final double rate;
  final int present;
  final int absent;
  final int late;
  final int excused;
  final int total;
  final bool isRisk;

  /// False when the term has no recorded meetup yet — the UI shows "No marks"
  /// instead of a fabricated 100%.
  final bool hasMarks;
  PortalAttendanceSummary({
    required this.rate,
    required this.present,
    required this.absent,
    required this.late,
    required this.excused,
    required this.total,
    required this.isRisk,
    this.hasMarks = true,
  });
  factory PortalAttendanceSummary.fromJson(Map<String, dynamic> j) => PortalAttendanceSummary(
        rate: (j['rate'] as num?)?.toDouble() ?? 1,
        present: (j['present'] ?? 0) as int,
        absent: (j['absent'] ?? 0) as int,
        late: (j['late'] ?? 0) as int,
        excused: (j['excused'] ?? 0) as int,
        total: (j['total'] ?? 0) as int,
        isRisk: (j['isRisk'] ?? false) as bool,
        hasMarks: (j['hasMarks'] ?? true) as bool,
      );
  int get percent => (rate * 100).round();
}

class PortalSubjectAttendance {
  final String subjectId;
  final String subjectName;
  final String subjectCode;
  final String? teacherName;
  final int present;
  final int absent;
  final int late;
  final int excused;
  final int total;
  final double rate;
  final bool hasMarks;
  PortalSubjectAttendance({
    required this.subjectId,
    required this.subjectName,
    required this.subjectCode,
    this.teacherName,
    required this.present,
    required this.absent,
    required this.late,
    required this.excused,
    required this.total,
    required this.rate,
    this.hasMarks = true,
  });
  factory PortalSubjectAttendance.fromJson(Map<String, dynamic> j) {
    // The attendance list carries elapsed-meetup totals when the server could
    // compute them; prefer those over raw recorded marks so the Attendance desk
    // no longer needs a per-subject fan-out.
    final meetupTotal = (j['meetupTotal'] as num?)?.toInt();
    final useMeetup = meetupTotal != null && meetupTotal > 0;
    int count(String recorded, String meetup) =>
        ((useMeetup ? j[meetup] : j[recorded]) ?? 0) as int;
    return PortalSubjectAttendance(
      subjectId: j['subjectId'] as String? ?? '',
      subjectName: j['subjectName'] as String? ?? '',
      subjectCode: j['subjectCode'] as String? ?? '',
      teacherName: j['teacherName'] as String?,
      present: count('present', 'meetupPresent'),
      absent: count('absent', 'meetupAbsent'),
      late: count('late', 'meetupLate'),
      excused: count('excused', 'meetupExcused'),
      total: useMeetup ? meetupTotal : ((j['total'] ?? 0) as int),
      rate: useMeetup
          ? (j['meetupRate'] as num?)?.toDouble() ?? 0
          : (j['rate'] as num?)?.toDouble() ?? 0,
      hasMarks: useMeetup
          ? j['meetupHasMarks'] != false
          : (j['hasMarks'] ?? ((j['total'] ?? 0) as int) > 0) as bool,
    );
  }
  int get percent => (rate * 100).round();
}

class PortalAttendanceLogEntry {
  final String id;
  final String date;
  final int slot;
  final String session;
  final String status;
  PortalAttendanceLogEntry({
    required this.id,
    required this.date,
    required this.slot,
    required this.session,
    required this.status,
  });
  factory PortalAttendanceLogEntry.fromJson(Map<String, dynamic> j) => PortalAttendanceLogEntry(
        id: j['id'] as String? ?? '',
        date: j['date'] as String? ?? '',
        slot: (j['slot'] ?? 0) as int,
        session: j['session'] as String? ?? 'AM',
        status: j['status'] as String? ?? '',
      );
}

class PortalAttendanceHeatDay {
  final String date;
  final String state;
  PortalAttendanceHeatDay({required this.date, required this.state});
  factory PortalAttendanceHeatDay.fromJson(Map<String, dynamic> j) => PortalAttendanceHeatDay(
        date: j['date'] as String? ?? '',
        state: j['state'] as String? ?? 'none',
      );
}

class PortalSubjectAttendanceDetail {
  final String subjectId;
  final String subjectName;
  final String subjectCode;
  final String? sectionName;
  final String? gradeLevel;
  final PortalTerm? term;
  final PortalAttendanceSummary summary;
  final List<PortalAttendanceLogEntry> log;
  final List<PortalAttendanceHeatDay> days;
  final String? heatStart;
  final String? heatEnd;
  final String? heatToday;

  PortalSubjectAttendanceDetail({
    required this.subjectId,
    required this.subjectName,
    required this.subjectCode,
    this.sectionName,
    this.gradeLevel,
    this.term,
    required this.summary,
    required this.log,
    required this.days,
    this.heatStart,
    this.heatEnd,
    this.heatToday,
  });

  factory PortalSubjectAttendanceDetail.fromJson(Map<String, dynamic> j) {
    final subject = j['subject'] is Map ? Map<String, dynamic>.from(j['subject'] as Map) : const <String, dynamic>{};
    final section = j['section'] is Map ? Map<String, dynamic>.from(j['section'] as Map) : const <String, dynamic>{};
    final heatmap = j['heatmap'] is Map ? Map<String, dynamic>.from(j['heatmap'] as Map) : const <String, dynamic>{};
    return PortalSubjectAttendanceDetail(
      subjectId: subject['id']?.toString() ?? '',
      subjectName: subject['name']?.toString() ?? '',
      subjectCode: subject['code']?.toString() ?? '',
      sectionName: section['name']?.toString(),
      gradeLevel: section['gradeLevel']?.toString(),
      term: j['term'] is Map ? PortalTerm.fromJson(Map<String, dynamic>.from(j['term'] as Map)) : null,
      summary: PortalAttendanceSummary.fromJson(Map<String, dynamic>.from((j['summary'] as Map?) ?? {})),
      log: [
        for (final x in (j['log'] as List? ?? []))
          PortalAttendanceLogEntry.fromJson(Map<String, dynamic>.from(x as Map)),
      ],
      days: [
        for (final x in (heatmap['days'] as List? ?? []))
          PortalAttendanceHeatDay.fromJson(Map<String, dynamic>.from(x as Map)),
      ],
      heatStart: heatmap['startDate']?.toString(),
      heatEnd: heatmap['endDate']?.toString(),
      heatToday: heatmap['today']?.toString(),
    );
  }
}

class PortalAttendanceRecord {
  final String id;
  final String date;
  final String status;
  final String session;
  final String? subjectName;
  PortalAttendanceRecord({
    required this.id,
    required this.date,
    required this.status,
    required this.session,
    this.subjectName,
  });
  factory PortalAttendanceRecord.fromJson(Map<String, dynamic> j) => PortalAttendanceRecord(
        id: j['id'] as String? ?? '',
        date: j['date'] as String? ?? '',
        status: j['status'] as String? ?? '',
        session: j['session'] as String? ?? '',
        subjectName: j['subjectName'] as String?,
      );
}

class PortalAttendance {
  final PortalTerm? term;
  final PortalAttendanceSummary summary;
  final List<PortalSubjectAttendance> bySubject;
  final List<PortalAttendanceRecord> recent;
  PortalAttendance({required this.term, required this.summary, required this.bySubject, required this.recent});
  factory PortalAttendance.fromJson(Map<String, dynamic> j) => PortalAttendance(
        term: j['term'] is Map ? PortalTerm.fromJson(Map<String, dynamic>.from(j['term'] as Map)) : null,
        summary: PortalAttendanceSummary.fromJson(Map<String, dynamic>.from((j['summary'] as Map?) ?? {})),
        bySubject: [for (final x in (j['bySubject'] as List? ?? [])) PortalSubjectAttendance.fromJson(Map<String, dynamic>.from(x as Map))],
        recent: [for (final x in (j['recent'] as List? ?? [])) PortalAttendanceRecord.fromJson(Map<String, dynamic>.from(x as Map))],
      );
}

class PortalScheduleSlot {
  final String id;
  final int day;
  final int period;
  final String status;
  final String subjectId;
  final String subjectName;
  final String subjectCode;
  final String? teacherName;
  PortalScheduleSlot({
    required this.id,
    required this.day,
    required this.period,
    required this.status,
    this.subjectId = '',
    required this.subjectName,
    required this.subjectCode,
    this.teacherName,
  });
  factory PortalScheduleSlot.fromJson(Map<String, dynamic> j) => PortalScheduleSlot(
        id: j['id'] as String? ?? '',
        day: (j['day'] ?? 1) as int,
        period: (j['period'] ?? 0) as int,
        status: j['status'] as String? ?? '',
        subjectId: j['subjectId'] as String? ?? '',
        subjectName: j['subjectName'] as String? ?? '',
        subjectCode: j['subjectCode'] as String? ?? '',
        teacherName: j['teacherName'] as String?,
      );
  String get dayLabel => const ['', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][day.clamp(0, 7)];
}

/// One subject's weekly placement in the learner's designated classes.
class PortalScheduleClass {
  final String subjectId;
  final String subjectName;
  final String subjectCode;
  final String? teacherName;
  final List<int> days;
  final List<int> periods;
  PortalScheduleClass({
    required this.subjectId,
    required this.subjectName,
    required this.subjectCode,
    this.teacherName,
    required this.days,
    required this.periods,
  });
  factory PortalScheduleClass.fromJson(Map<String, dynamic> j) => PortalScheduleClass(
        subjectId: j['subjectId'] as String? ?? '',
        subjectName: j['subjectName'] as String? ?? '',
        subjectCode: j['subjectCode'] as String? ?? '',
        teacherName: j['teacherName'] as String?,
        days: [for (final d in (j['days'] as List? ?? [])) (d as num).toInt()],
        periods: [for (final p in (j['periods'] as List? ?? [])) (p as num).toInt()],
      );
}

class PortalModule {
  final String id;
  final String kind;
  final String moduleName;
  final String? moduleUrl;
  final String? description;
  final String? releaseDate;
  final String? dueDate;
  final bool submitted;
  final String submissionKind;
  final String? submissionUrl;
  final String? fileUrl;
  final String? fileName;
  final String? submittedAt;
  final String? remarks;
  final String status;
  PortalModule({
    required this.id,
    required this.kind,
    required this.moduleName,
    this.moduleUrl,
    this.description,
    this.releaseDate,
    this.dueDate,
    required this.submitted,
    required this.submissionKind,
    this.submissionUrl,
    this.fileUrl,
    this.fileName,
    this.submittedAt,
    this.remarks,
    required this.status,
  });
  factory PortalModule.fromJson(Map<String, dynamic> j) => PortalModule(
        id: j['id'] as String? ?? '',
        kind: j['kind'] as String? ?? 'general',
        moduleName: j['moduleName'] as String? ?? '',
        moduleUrl: j['moduleUrl'] as String?,
        description: j['description'] as String?,
        releaseDate: j['releaseDate'] as String?,
        dueDate: j['dueDate'] as String?,
        submitted: (j['submitted'] ?? false) as bool,
        submissionKind: j['submissionKind'] as String? ?? 'link',
        submissionUrl: j['submissionUrl'] as String?,
        fileUrl: j['fileUrl'] as String?,
        fileName: j['fileName'] as String?,
        submittedAt: j['submittedAt'] as String?,
        remarks: j['remarks'] as String?,
        status: j['status'] as String? ?? 'posted',
      );
  bool get tracked => kind == 'adm';
}

class PortalSession {
  final String sessionId;
  final String sourceTable;
  final String track;
  final String sessionType;
  final String scheduledAt;
  final String venue;
  final String status;
  PortalSession({
    required this.sessionId,
    required this.sourceTable,
    required this.track,
    required this.sessionType,
    required this.scheduledAt,
    required this.venue,
    required this.status,
  });
  factory PortalSession.fromJson(Map<String, dynamic> j) => PortalSession(
        sessionId: j['sessionId'] as String? ?? '',
        sourceTable: j['sourceTable'] as String? ?? '',
        track: j['track'] as String? ?? '',
        sessionType: j['sessionType'] as String? ?? '',
        scheduledAt: j['scheduledAt'] as String? ?? '',
        venue: j['venue'] as String? ?? '',
        status: j['status'] as String? ?? '',
      );
}

/// A session booked on a learner's referral (counseling or ADM parent meeting).
class PortalBookedSession {
  final String kind;
  final String sessionType;
  final String scheduledAt;
  final String? venue;
  PortalBookedSession({
    required this.kind,
    required this.sessionType,
    required this.scheduledAt,
    this.venue,
  });
  factory PortalBookedSession.fromJson(Map<String, dynamic> j) => PortalBookedSession(
        kind: j['kind'] as String? ?? 'counseling',
        sessionType: j['sessionType'] as String? ?? '',
        scheduledAt: j['scheduledAt'] as String? ?? '',
        venue: j['venue'] as String?,
      );
}

/// One live referral shown on the student "Needs attention" boards. The
/// learner gets the desk, type, filing time and booked session only.
class PortalReferralAttention {
  final String id;
  final String type;
  final String typeLabel;
  final String? category;
  final String? categoryLabel;
  final String status;
  final String currentDesk;
  final String? referredAt;
  final PortalBookedSession? bookedSession;
  PortalReferralAttention({
    required this.id,
    required this.type,
    required this.typeLabel,
    this.category,
    this.categoryLabel,
    required this.status,
    required this.currentDesk,
    this.referredAt,
    this.bookedSession,
  });
  factory PortalReferralAttention.fromJson(Map<String, dynamic> j) => PortalReferralAttention(
        id: j['id'] as String? ?? '',
        type: j['type'] as String? ?? 'guidance',
        typeLabel: j['typeLabel'] as String? ?? 'Referral',
        category: j['category'] as String?,
        categoryLabel: j['categoryLabel'] as String?,
        status: j['status'] as String? ?? 'pending',
        currentDesk: j['currentDesk'] as String? ?? '',
        referredAt: j['referredAt'] as String?,
        bookedSession: j['bookedSession'] is Map
            ? PortalBookedSession.fromJson(Map<String, dynamic>.from(j['bookedSession'] as Map))
            : null,
      );
}

class PortalModuleCounts {
  final int all;
  final int submitted;
  final int pending;
  final int overdue;
  PortalModuleCounts({required this.all, required this.submitted, required this.pending, required this.overdue});
  factory PortalModuleCounts.fromJson(Map<String, dynamic> j) => PortalModuleCounts(
        all: (j['all'] ?? 0) as int,
        submitted: (j['submitted'] ?? 0) as int,
        pending: (j['pending'] ?? 0) as int,
        overdue: (j['overdue'] ?? 0) as int,
      );
}

class PortalHome {
  final PortalLearner learner;
  final PortalTerm term;
  final List<PortalScheduleSlot> todaySlots;

  /// Raw `ScheduleConfig` JSON for the term's day shape.
  final Map<String, dynamic>? config;

  /// Distinct subjects in the learner's published timetable for this term.
  final int classCount;
  final PortalAttendanceSummary attendance;
  final List<PortalGrade> grades;
  final double? average;
  final PortalModuleCounts moduleCounts;
  final List<PortalSession> upcomingSessions;

  /// Live referrals for the student's own "Needs attention" board. The
  /// guardian home payload does not carry them, so it defaults to empty.
  final List<PortalReferralAttention> referrals;
  PortalHome({
    required this.learner,
    required this.term,
    required this.todaySlots,
    this.config,
    this.classCount = 0,
    required this.attendance,
    required this.grades,
    this.average,
    required this.moduleCounts,
    required this.upcomingSessions,
    this.referrals = const [],
  });
  factory PortalHome.fromJson(Map<String, dynamic> j) => PortalHome(
        learner: PortalLearner.fromJson(Map<String, dynamic>.from((j['learner'] as Map?) ?? {})),
        term: PortalTerm.fromJson(Map<String, dynamic>.from((j['term'] as Map?) ?? {})),
        todaySlots: [for (final x in (j['todaySlots'] as List? ?? [])) PortalScheduleSlot.fromJson(Map<String, dynamic>.from(x as Map))],
        config: j['config'] is Map ? Map<String, dynamic>.from(j['config'] as Map) : null,
        classCount: (j['classCount'] ?? 0) as int,
        attendance: PortalAttendanceSummary.fromJson(Map<String, dynamic>.from((j['attendance'] as Map?) ?? {})),
        grades: [for (final x in (j['grades'] as List? ?? [])) PortalGrade.fromJson(Map<String, dynamic>.from(x as Map))],
        average: (j['average'] as num?)?.toDouble(),
        moduleCounts: PortalModuleCounts.fromJson(Map<String, dynamic>.from((j['moduleCounts'] as Map?) ?? {})),
        upcomingSessions: [for (final x in (j['upcomingSessions'] as List? ?? [])) PortalSession.fromJson(Map<String, dynamic>.from(x as Map))],
        referrals: [for (final x in (j['referrals'] as List? ?? [])) PortalReferralAttention.fromJson(Map<String, dynamic>.from(x as Map))],
      );
}

class PortalGrades {
  final PortalTerm? term;
  final List<PortalGrade> grades;
  PortalGrades({required this.term, required this.grades});
  factory PortalGrades.fromJson(Map<String, dynamic> j) => PortalGrades(
        term: j['term'] is Map ? PortalTerm.fromJson(Map<String, dynamic>.from(j['term'] as Map)) : null,
        grades: [for (final x in (j['grades'] as List? ?? [])) PortalGrade.fromJson(Map<String, dynamic>.from(x as Map))],
      );
}

// ---------------------------------------------------------------------------
// Learner subject record (assessment scores) — GET /api/student/subjects/:id/record
// ---------------------------------------------------------------------------

class PortalSubjectAssessment {
  final String id;
  final String title;
  final double maxScore;
  final String? dateGiven;
  final double? rawScore;
  final double? percentage;

  PortalSubjectAssessment({
    required this.id,
    required this.title,
    required this.maxScore,
    this.dateGiven,
    this.rawScore,
    this.percentage,
  });

  factory PortalSubjectAssessment.fromJson(Map<String, dynamic> j) => PortalSubjectAssessment(
        id: j['id'] as String? ?? '',
        title: j['title'] as String? ?? '',
        maxScore: (j['maxScore'] as num?)?.toDouble() ?? 0,
        dateGiven: j['dateGiven'] as String?,
        rawScore: (j['rawScore'] as num?)?.toDouble(),
        percentage: (j['percentage'] as num?)?.toDouble(),
      );
}

class PortalSubjectComponent {
  final String id;
  final String type;
  final String label;
  final double weight;
  final double earned;
  final double possible;
  final double? percentage;
  final List<PortalSubjectAssessment> assessments;

  PortalSubjectComponent({
    required this.id,
    required this.type,
    required this.label,
    required this.weight,
    required this.earned,
    required this.possible,
    this.percentage,
    required this.assessments,
  });

  factory PortalSubjectComponent.fromJson(Map<String, dynamic> j) => PortalSubjectComponent(
        id: j['id'] as String? ?? '',
        type: j['type'] as String? ?? '',
        label: j['label'] as String? ?? '',
        weight: (j['weight'] as num?)?.toDouble() ?? 0,
        earned: (j['earned'] as num?)?.toDouble() ?? 0,
        possible: (j['possible'] as num?)?.toDouble() ?? 0,
        percentage: (j['percentage'] as num?)?.toDouble(),
        assessments: [
          for (final x in (j['assessments'] as List? ?? []))
            PortalSubjectAssessment.fromJson(Map<String, dynamic>.from(x as Map)),
        ],
      );
}

class PortalSubjectRecord {
  final String subjectId;
  final String subjectName;
  final String subjectCode;
  final String? sectionName;
  final String? gradeLevel;
  final PortalTerm? term;
  final List<PortalSubjectComponent> components;
  final Map<String, dynamic>? finalGrade;

  PortalSubjectRecord({
    required this.subjectId,
    required this.subjectName,
    required this.subjectCode,
    this.sectionName,
    this.gradeLevel,
    this.term,
    required this.components,
    this.finalGrade,
  });

  bool get isFinal => finalGrade?['isFinal'] == true;
  double? get transmutedGrade => (finalGrade?['transmutedGrade'] as num?)?.toDouble();
  double? get computedAverage => (finalGrade?['computedAverage'] as num?)?.toDouble();

  factory PortalSubjectRecord.fromJson(Map<String, dynamic> j) {
    final subject = j['subject'] is Map ? Map<String, dynamic>.from(j['subject'] as Map) : const <String, dynamic>{};
    final section = j['section'] is Map ? Map<String, dynamic>.from(j['section'] as Map) : const <String, dynamic>{};
    return PortalSubjectRecord(
      subjectId: subject['id']?.toString() ?? '',
      subjectName: subject['name']?.toString() ?? '',
      subjectCode: subject['code']?.toString() ?? '',
      sectionName: section['name']?.toString(),
      gradeLevel: section['gradeLevel']?.toString(),
      term: j['term'] is Map ? PortalTerm.fromJson(Map<String, dynamic>.from(j['term'] as Map)) : null,
      components: [
        for (final x in (j['components'] as List? ?? []))
          PortalSubjectComponent.fromJson(Map<String, dynamic>.from(x as Map)),
      ],
      finalGrade: j['final'] is Map ? Map<String, dynamic>.from(j['final'] as Map) : null,
    );
  }
}

/// One administrator no-class declaration for a learner's schedule date.
class PortalNoClassDay {
  final String date;
  final String scope;
  final String reason;
  PortalNoClassDay({
    required this.date,
    required this.scope,
    required this.reason,
  });

  bool get isWholeDay => scope == 'whole_day';

  String get scopeLabel => switch (scope) {
        'am' => 'Morning',
        'pm' => 'Afternoon',
        _ => 'Whole day',
      };

  /// True when this declaration cancels the given 0-based timetable period.
  bool blocksPeriod(int period, int? lunchAfterPeriod) {
    if (isWholeDay) return true;
    if (lunchAfterPeriod == null) return false;
    return scope == (period < lunchAfterPeriod ? 'am' : 'pm');
  }

  factory PortalNoClassDay.fromJson(Map<String, dynamic> j) {
    final raw = j['date']?.toString() ?? '';
    return PortalNoClassDay(
      date: raw.length >= 10 ? raw.substring(0, 10) : raw,
      scope: j['scope']?.toString() ?? 'whole_day',
      reason: j['reason']?.toString() ?? '',
    );
  }
}

class PortalSchedule {
  final PortalTerm? term;
  final String? sectionId;
  final String? sectionName;
  final List<PortalScheduleSlot> slots;
  final List<PortalScheduleClass> classes;

  /// Administrator no-class declarations inside the selected term.
  final List<PortalNoClassDay> noClassDays;

  /// Raw `ScheduleConfig` JSON (`startTime`, `periodMins`, breaks) so the
  /// portal can print real class times with the shared timing helper.
  final Map<String, dynamic>? config;
  PortalSchedule({
    required this.term,
    this.sectionId,
    this.sectionName,
    required this.slots,
    this.classes = const [],
    this.noClassDays = const [],
    this.config,
  });

  /// The declaration covering [date], if the administrator declared one.
  PortalNoClassDay? noClassOn(DateTime date) {
    final key = DateFormat('yyyy-MM-dd').format(date);
    for (final day in noClassDays) {
      if (day.date == key) return day;
    }
    return null;
  }

  factory PortalSchedule.fromJson(Map<String, dynamic> j) => PortalSchedule(
        term: j['term'] is Map ? PortalTerm.fromJson(Map<String, dynamic>.from(j['term'] as Map)) : null,
        sectionId: j['sectionId'] as String?,
        sectionName: j['sectionName'] as String?,
        slots: [for (final x in (j['slots'] as List? ?? [])) PortalScheduleSlot.fromJson(Map<String, dynamic>.from(x as Map))],
        classes: [for (final x in (j['classes'] as List? ?? [])) PortalScheduleClass.fromJson(Map<String, dynamic>.from(x as Map))],
        noClassDays: [for (final x in (j['noClassDays'] as List? ?? [])) PortalNoClassDay.fromJson(Map<String, dynamic>.from(x as Map))],
        config: j['config'] is Map ? Map<String, dynamic>.from(j['config'] as Map) : null,
      );
}

/// One learner-authored self-reflection entry. Unlike an ADM module answer
/// there is no released module row; a learner may add several per term.
class PortalSelfReflectionEntry {
  final String id;
  final String submissionKind;
  final String? submissionUrl;
  final String? fileUrl;
  final String? fileName;
  final String? submittedAt;
  final String? remarks;
  PortalSelfReflectionEntry({
    required this.id,
    required this.submissionKind,
    this.submissionUrl,
    this.fileUrl,
    this.fileName,
    this.submittedAt,
    this.remarks,
  });

  factory PortalSelfReflectionEntry.fromJson(Map<String, dynamic> j) =>
      PortalSelfReflectionEntry(
        id: j['id']?.toString() ?? '',
        submissionKind: j['submissionKind']?.toString() ?? 'link',
        submissionUrl: j['submissionUrl']?.toString(),
        fileUrl: j['fileUrl']?.toString(),
        fileName: j['fileName']?.toString(),
        submittedAt: j['submittedAt']?.toString(),
        remarks: j['remarks']?.toString(),
      );

  bool get isLink => submissionKind == 'link';
  bool get isPhysical => submissionKind == 'physical';
  String get methodLabel => switch (submissionKind) {
    'file' => 'File',
    'physical' => 'In person',
    _ => 'Link',
  };
  String get openUrl => (fileUrl ?? submissionUrl ?? '').trim();
}

class PortalSelfReflectionFeed {
  final PortalTerm? term;
  final bool canSubmit;
  final List<PortalSelfReflectionEntry> reflections;
  PortalSelfReflectionFeed({
    required this.term,
    required this.canSubmit,
    required this.reflections,
  });

  factory PortalSelfReflectionFeed.fromJson(Map<String, dynamic> j) =>
      PortalSelfReflectionFeed(
        term: j['term'] is Map
            ? PortalTerm.fromJson(Map<String, dynamic>.from(j['term'] as Map))
            : null,
        canSubmit: (j['canSubmit'] ?? false) as bool,
        reflections: [
          for (final x in (j['reflections'] as List? ?? []))
            PortalSelfReflectionEntry.fromJson(
              Map<String, dynamic>.from(x as Map),
            ),
        ],
      );
}

class PortalModules {
  final int page;
  final int totalPages;
  final PortalTerm? term;
  final PortalModuleCounts counts;
  final List<PortalModule> modules;
  PortalModules({
    required this.term,
    required this.counts,
    required this.modules,
    this.page = 1,
    this.totalPages = 1,
  });
  factory PortalModules.fromJson(Map<String, dynamic> j) => PortalModules(
        page: (j['page'] as num?)?.toInt() ?? 1,
        totalPages: (j['totalPages'] as num?)?.toInt() ?? 1,
        term: j['term'] is Map ? PortalTerm.fromJson(Map<String, dynamic>.from(j['term'] as Map)) : null,
        counts: PortalModuleCounts.fromJson(Map<String, dynamic>.from((j['counts'] as Map?) ?? {})),
        modules: [for (final x in (j['data'] as List? ?? [])) PortalModule.fromJson(Map<String, dynamic>.from(x as Map))],
      );
}

// Shared date formatting for portal screens
String formatPortalDate(String? iso) {
  if (iso == null || iso.isEmpty) return '—';
  try {
    return DateFormat('MMM d, y').format(DateTime.parse(iso).toLocal());
  } catch (_) {
    return iso;
  }
}

/// Referral timestamps are school records: show them in Philippine time, the
/// same clock the staff referral boards use, not the device timezone.
String formatPortalDateTime(String? iso) {
  if (iso == null || iso.isEmpty) return '—';
  try {
    final philippine = DateTime.parse(iso).toUtc().add(const Duration(hours: 8));
    return DateFormat('MMM d, y · h:mm a').format(philippine);
  } catch (_) {
    return iso;
  }
}

/// Date-only variant for the compact Overview attention row.
String formatPortalDateOnly(String? iso) {
  if (iso == null || iso.isEmpty) return '—';
  try {
    final philippine = DateTime.parse(iso).toUtc().add(const Duration(hours: 8));
    return DateFormat('MMM d, y').format(philippine);
  } catch (_) {
    return iso;
  }
}
