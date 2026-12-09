import 'package:dio/dio.dart';
import 'package:hive_flutter/hive_flutter.dart';

import '../../core/api_client.dart';
import '../../core/config.dart';
import '../../core/sync_outbox.dart';
import '../../shared/names.dart';

const assessmentTypes = {
  'WRITTEN_WORK': 'Written Work',
  'PERFORMANCE_TASK': 'Performance Task',
  'EXAM': 'Exam',
};

/// Short labels used in the mobile student/assessment overlays.
const assessmentTypesShort = {
  'WRITTEN_WORK': 'WW',
  'PERFORMANCE_TASK': 'PT',
  'EXAM': 'Exam',
};

String gradeNumber(num value) => value == value.roundToDouble()
    ? value.toInt().toString()
    : value.toString();

/// DepEd transmutation table, mirrored from `backend/src/services/grading.ts`.
const _transmutation = <(double, int)>[
  (100, 100),
  (98.4, 99),
  (96.8, 98),
  (95.2, 97),
  (93.6, 96),
  (92.0, 95),
  (90.4, 94),
  (88.8, 93),
  (87.2, 92),
  (85.6, 91),
  (84.0, 90),
  (82.4, 89),
  (80.8, 88),
  (79.2, 87),
  (77.6, 86),
  (76.0, 85),
  (74.4, 84),
  (72.8, 83),
  (71.2, 82),
  (69.6, 81),
  (68.0, 80),
  (66.4, 79),
  (64.8, 78),
  (63.2, 77),
  (61.6, 76),
  (60.0, 75),
  (56.0, 74),
  (52.0, 73),
  (48.0, 72),
  (44.0, 71),
  (40.0, 70),
  (36.0, 69),
  (32.0, 68),
  (28.0, 67),
  (24.0, 66),
  (20.0, 65),
  (16.0, 64),
  (12.0, 63),
  (8.0, 62),
  (4.0, 61),
  (0, 60),
];

int transmuteGrade(num raw) {
  final clamped = raw.toDouble().clamp(0, 100);
  for (final row in _transmutation) {
    if (clamped >= row.$1) return row.$2;
  }
  return 60;
}

/// Live subject grade for [learner], computed from the loaded assessment
/// scores with the same rule as the server (`computeSubjectGrade`): component
/// percentages over encoded assessments, weights normalized across the
/// components that have evidence. Returns null while no score is encoded.
///
/// This is intentionally not the stored `FinalGrade`: the list must show the
/// grade as it stands right now, not a lock snapshot.
///
/// [overrides] carries offline-queued scores keyed `assessmentId|learnerId` so
/// the grade reflects edits that have not reached the server yet.
int? liveSubjectGrade(
  ClassRecord record,
  RecordLearner learner, {
  Map<String, double>? overrides,
}) {
  final audience = learner.isAdm ? 'adm' : 'regular';
  final scoped = record.assessments
      .where((assessment) => assessment.audience == audience)
      .toList();
  // An ADM learner with no ADM rows is graded from the regular pool.
  final assessments = scoped.isEmpty ? record.assessments : scoped;

  final counts = <String, int>{};
  final earned = <String, double>{};
  final possible = <String, double>{};
  for (final assessment in assessments) {
    final type = assessment.type;
    counts[type] = (counts[type] ?? 0) + 1;
    final score =
        overrides?['${assessment.id}|${learner.id}'] ??
        assessment.scores[learner.id];
    if (score == null) continue;
    earned[type] = (earned[type] ?? 0) + score;
    possible[type] = (possible[type] ?? 0) + assessment.maxScore;
  }

  final active = counts.keys.toList();
  if (active.isEmpty) return null;
  final availableWeight = active.fold<double>(
    0,
    (sum, type) => sum + (record.weights[type] ?? 0),
  );
  double normalizedWeight(String type) => availableWeight > 0
      ? (record.weights[type] ?? 0) * 100 / availableWeight
      : 100 / active.length;

  final evidenced = active.where((type) => (possible[type] ?? 0) > 0).toList();
  if (evidenced.isEmpty) return null;
  var scale = evidenced.fold<double>(
    0,
    (sum, type) => sum + normalizedWeight(type),
  );
  if (scale <= 0) scale = 100;
  var raw = 0.0;
  for (final type in evidenced) {
    raw += (earned[type]! / possible[type]!) * 100 * normalizedWeight(type);
  }
  return transmuteGrade(raw / scale);
}

class RecordLearner {
  RecordLearner(Map<String, dynamic> json)
    : id = json['id']?.toString() ?? json['studentId']?.toString() ?? '',
      name = json['name']?.toString() ?? '',
      lrn = json['lrn']?.toString() ?? '',
      isAdm = json['isAdm'] == true,
      finalGrade = json['final'] is Map
          ? Map<String, dynamic>.from(json['final'] as Map)
          : null;
  final String id;
  final String name;
  final String lrn;
  final bool isAdm;
  final Map<String, dynamic>? finalGrade;
  bool get locked =>
      const ['locked', 'adviser_approved'].contains(finalGrade?['lockStatus']);
  String get displayName => formatSurnameFirst(name);
}

class RecordAssessment {
  RecordAssessment(Map<String, dynamic> json, this.type)
    : id = json['id'] as String,
      title = json['title']?.toString() ?? '',
      maxScore = (json['maxScore'] as num).toDouble(),
      dateGiven = json['dateGiven']?.toString() ?? '',
      audience = json['audience']?.toString() ?? 'regular',
      scores = {
        for (final entry in (json['scores'] as Map? ?? {}).entries)
          if (entry.value is num)
            entry.key.toString(): (entry.value as num).toDouble(),
      };
  final String id;
  final String title;
  final double maxScore;
  final String dateGiven;
  final String type;
  final String audience;
  final Map<String, double> scores;
}

class ClassRecord {
  ClassRecord.fromJson(Map<String, dynamic> json)
    : assignment = Map<String, dynamic>.from(json['assignment'] as Map? ?? {}),
      learners = [
        for (final row in json['students'] as List? ?? [])
          RecordLearner(Map<String, dynamic>.from(row as Map)),
      ],
      assessments = [
        for (final component in json['components'] as List? ?? [])
          for (final row in component['assessments'] as List? ?? [])
            RecordAssessment(
              Map<String, dynamic>.from(row as Map),
              component['type'] as String,
            ),
      ],
      weights = {
        for (final component in json['components'] as List? ?? [])
          component['type'] as String: (component['weight'] as num? ?? 0)
              .toDouble(),
      } {
    learners.sort((a, b) => compareSurnameFirst(a.name, b.name));
  }
  final Map<String, dynamic> assignment;
  final List<RecordLearner> learners;
  final List<RecordAssessment> assessments;
  final Map<String, double> weights;
}

/// Uses the same routes and bodies as web services/teacher/grading.service.ts.
class GradebookService {
  const GradebookService(this.api);
  final ApiClient api;
  Future<ClassRecord> load(String classId, {bool fresh = false}) async {
    final response = await api.dio.get(
      '/api/teacher/grading/classes/${Uri.encodeComponent(classId)}',
      // A reload after a write must not race the read cache's stale grace
      // window: skip the cached read but still overwrite the entry with the
      // post-write payload.
      options: fresh ? Options(headers: {'x-zentra-fresh': '1'}) : null,
    );
    final record = ClassRecord.fromJson(
      Map<String, dynamic>.from(response.data as Map),
    );
    _mergeQueuedAssessments(record, classId);
    return record;
  }

  /// Class list only: learners + ADM flag. Skips components, assessments,
  /// scores and finals, so the roster screen's poll stays small.
  Future<ClassRecord> loadRoster(String classId) async {
    final response = await api.dio.get(
      '/api/teacher/grading/classes/${Uri.encodeComponent(classId)}/roster',
    );
    return ClassRecord.fromJson(
      Map<String, dynamic>.from(response.data as Map),
    );
  }

  /// Assessments screen only: the catalog and weights, no score maps.
  Future<ClassRecord> loadAssessments(String classId) async {
    final response = await api.dio.get(
      '/api/teacher/grading/classes/${Uri.encodeComponent(classId)}/assessments',
    );
    final record = ClassRecord.fromJson(
      Map<String, dynamic>.from(response.data as Map),
    );
    _mergeQueuedAssessments(record, classId);
    return record;
  }

  /// Score-entry screen only: learners + this one assessment's scores.
  ///
  /// An assessment created offline still lives in the outbox (the server has
  /// no row yet), so a 404 falls back to the full workspace, which merges the
  /// queued create.
  Future<ClassRecord> loadAssessment(
    String classId,
    String assessmentId, {
    bool fresh = false,
  }) async {
    try {
      final response = await api.dio.get(
        '/api/teacher/grading/classes/${Uri.encodeComponent(classId)}'
        '/assessments/${Uri.encodeComponent(assessmentId)}',
        // A user pull must bypass the cached read while still refreshing the
        // entry for the next open.
        options: fresh ? Options(headers: {'x-zentra-fresh': '1'}) : null,
      );
      return ClassRecord.fromJson(
        Map<String, dynamic>.from(response.data as Map),
      );
    } on DioException catch (error) {
      // 404: the server has no such row (a phone-minted assessment that has not
      // synced yet). No response: the request never reached the server. 5xx: the
      // server is down (e.g. a suspended deploy answering 503 on every route),
      // which is just as unusable as being offline. All three fall back to the
      // full class record, which the read cache serves offline and which merges
      // the queued create from the outbox — without this an assessment added
      // offline opens on "couldn't connect" / "something went wrong on our side"
      // instead of its score sheet while the row is still queued.
      final status = error.response?.statusCode;
      if (status == 404 ||
          (status != null && status >= 500) ||
          (error.response == null &&
              error.type != DioExceptionType.cancel)) {
        return load(classId);
      }
      rethrow;
    }
  }

  /// Adds assessments the teacher created while offline. They live in the
  /// outbox until the queued create syncs, so the Class Record, Assessments
  /// list and score editor all see them immediately. Matched by the client id
  /// (the server stores the same id), and scoped to the current term.
  void _mergeQueuedAssessments(ClassRecord record, String classId) {
    if (!Hive.isBoxOpen(AppConfig.outboxBox)) return;
    String? termId, schoolYearId;
    if (Hive.isBoxOpen(AppConfig.termScopeBox)) {
      final termBox = Hive.box(AppConfig.termScopeBox);
      termId = termBox.get('termId')?.toString();
      schoolYearId = termBox.get('schoolYearId')?.toString();
    }
    final path = Outbox.assessmentCreatePath(classId);
    final known = {for (final assessment in record.assessments) assessment.id};
    for (final raw in Hive.box(AppConfig.outboxBox).values) {
      if (raw is! Map) continue;
      final op = Map<String, dynamic>.from(raw);
      if (op['method']?.toString().toUpperCase() != 'POST') continue;
      if (op['path'] != path) continue;
      if (termId != null && op['termId'] != termId) continue;
      if (schoolYearId != null && op['schoolYearId'] != schoolYearId) continue;
      final body = op['body'];
      if (body is! Map) continue;
      final meta = op['meta'];
      final id =
          (meta is Map ? meta['assessmentId']?.toString() : null) ??
          body['id']?.toString();
      final type = body['componentType']?.toString();
      if (id == null || id.isEmpty || type == null || !known.add(id)) continue;
      final rawDate = body['dateGiven']?.toString();
      record.assessments.add(
        RecordAssessment({
          'id': id,
          'title': body['title']?.toString() ?? 'Assessment',
          'maxScore': body['maxScore'] ?? 0,
          'dateGiven': rawDate == null || rawDate.isEmpty
              ? ''
              : (rawDate.length >= 10 ? rawDate.substring(0, 10) : rawDate),
          'audience': body['audience']?.toString() ?? 'regular',
          'scores': const <String, Object?>{},
        }, type),
      );
    }
  }

  /// Saves the three grading weights in one round-trip (server requires 100%).
  Future<void> saveWeights(String classId, Map<String, int> weights) async {
    await api.dio.post(
      '/api/teacher/grading/classes/${Uri.encodeComponent(classId)}/components/batch',
      data: {
        'weights': [
          for (final entry in weights.entries)
            {'componentType': entry.key, 'weightPercentage': entry.value},
        ],
      },
    );
  }

  Future<void> score(String assessmentId, String learnerId, double raw) async {
    await api.dio.post(
      '/api/grades/assessments/${Uri.encodeComponent(assessmentId)}/score',
      data: {'studentId': learnerId, 'rawScore': raw},
    );
  }

  Future<Map<String, dynamic>> scores(
    String assessmentId,
    List<Map<String, dynamic>> scores,
  ) async {
    final response = await api.dio.post(
      '/api/grades/assessments/${Uri.encodeComponent(assessmentId)}/scores',
      data: {'scores': scores},
    );
    return Map<String, dynamic>.from(response.data as Map);
  }

  /// Creates the assessment and returns the row the server created (id,
  /// title, max score, date, audience, empty scores). The gradebook inserts
  /// that row locally instead of refetching the whole workspace.
  Future<Map<String, dynamic>> add(
    String classId, {
    required String type,
    required String title,
    required double maxScore,
    required String audience,
    DateTime? dateGiven,
  }) async {
    final response = await api.dio.post(
      '/api/teacher/grading/classes/${Uri.encodeComponent(classId)}/assessments',
      data: {
        'componentType': type,
        'title': title,
        'maxScore': maxScore,
        'audience': audience,
        if (dateGiven != null) 'dateGiven': dateGiven.toUtc().toIso8601String(),
      },
    );
    return Map<String, dynamic>.from(response.data as Map);
  }
}
