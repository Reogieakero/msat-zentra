// Offline writes stay FIFO and keep their account and original term scope.
import 'dart:async';

import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:hive_flutter/hive_flutter.dart';
import 'package:uuid/uuid.dart';

import 'api_client.dart';
import 'config.dart';
import 'save_history.dart';
import '../shared/user_messages.dart';
import '../shared/models.dart';

final outboxProvider = Provider<Outbox>(
  (ref) => Outbox(ref.watch(apiClientProvider)),
);

class Outbox {
  final ApiClient api;
  Outbox(this.api);
  Future<int>? _flight;
  Box get _box => Hive.box(AppConfig.outboxBox);

  Future<String> enqueue({
    required String method,
    required String path,
    required Map<String, dynamic> body,
    Map<String, dynamic>? meta,
  }) async {
    final id = const Uuid().v4();
    final owner = saveHistoryOwner(await api.accessToken());
    final expected = Zone.current[#saveTaskOwner] as String?;
    if (expected != null && owner != expected) {
      throw ApiException(
        'SCOPE_CHANGED',
        'The account changed. Review your changes before saving.',
      );
    }
    final scope = Hive.isBoxOpen(AppConfig.termScopeBox)
        ? Hive.box(AppConfig.termScopeBox)
        : null;
    final expectedScope = Zone.current[#saveTaskScope];
    if (expectedScope != null &&
        '${scope?.get('schoolYearId')}:${scope?.get('termId')}' !=
            expectedScope) {
      throw ApiException(
        'SCOPE_CHANGED',
        'The selected term changed. Review your changes before saving.',
      );
    }
    await _box.add({
      'opId': id,
      'owner': owner,
      'method': method,
      'path': path,
      'body': body,
      'meta': ?meta,
      'at': DateTime.now().toIso8601String(),
      'termId': scope?.get('termId'),
      'schoolYearId': scope?.get('schoolYearId'),
    });
    return id;
  }

  List<Map<String, dynamic>> get pending => [
    for (final v in _box.values) Map<String, dynamic>.from(v as Map),
  ];
  int get pendingCount => _box.length;

  /// Canonical create path so the Class Record overlay and the queue agree.
  static String assessmentCreatePath(String classId) =>
      '/api/teacher/grading/classes/${Uri.encodeComponent(classId)}/assessments';

  static String assessmentScorePath(String assessmentId) =>
      '/api/grades/assessments/${Uri.encodeComponent(assessmentId)}/score';

  /// One anecdotal record create. Kept as a named path so the flush, the
  /// anecdotal desks and the Bama chat all agree on what is queued.
  static const anecdotalCreatePath = '/api/anecdotal';

  static bool _isAnecdotalCreate(String method, String path) =>
      method.toUpperCase() == 'POST' && path == anecdotalCreatePath;

  static final _scorePathPattern = RegExp(
    r'^/api/grades/assessments/([^/]+)/(score|scores)$',
  );

  static bool _isAssessmentCreate(String method, String path) =>
      method.toUpperCase() == 'POST' && path.endsWith('/assessments');

  /// The phone-minted id for a queued create. Older ops carried it in the body;
  /// new ops keep it in metadata so the request body stays backend-clean.
  static String? _tempAssessmentId(Map<String, dynamic> op) {
    final meta = op['meta'];
    if (meta is Map) {
      final id = meta['assessmentId']?.toString();
      if (id != null && id.isNotEmpty) return id;
    }
    final body = op['body'];
    if (body is Map) {
      final id = body['id']?.toString();
      if (id != null && id.isNotEmpty) return id;
    }
    return null;
  }

  static String? _classIdFromCreatePath(String path) {
    const prefix = '/api/teacher/grading/classes/';
    const suffix = '/assessments';
    if (!path.startsWith(prefix) || !path.endsWith(suffix)) return null;
    final encoded = path.substring(prefix.length, path.length - suffix.length);
    if (encoded.isEmpty) return null;
    return Uri.decodeComponent(encoded);
  }

  /// Reads the class record fresh and returns the assessment the server
  /// actually created for a queued offline create. Used when an earlier POST
  /// may have succeeded but its response was lost, so the retry can adopt that
  /// row instead of creating a duplicate. Throws on a transport failure, which
  /// keeps the operation queued for the next attempt.
  Future<String?> reconcileAssessment({
    required String classId,
    required Map<String, dynamic> body,
    required List<String> knownAssessmentIds,
    String? schoolYearId,
    String? termId,
  }) async {
    final response = await api.dio.get(
      '/api/teacher/grading/classes/${Uri.encodeComponent(classId)}',
      options: Options(
        headers: {
          // Skip the server cache too: the create just invalidated it, and the
          // whole point is to see whether that row exists now.
          'x-zentra-fresh': '1',
          if (schoolYearId != null && schoolYearId.isNotEmpty)
            'x-school-year-id': schoolYearId,
          if (termId != null && termId.isNotEmpty) 'x-term-id': termId,
        },
        // A read-back must see the server, never a cached pre-create record.
        extra: {'outboxScope': true, 'cache': 'no-store'},
      ),
    );
    final data = response.data;
    if (data is! Map) return null;
    final components = data['components'];
    if (components is! List) return null;
    final title = body['title']?.toString().trim() ?? '';
    final max = body['maxScore'];
    final audience = body['audience']?.toString() ?? 'regular';
    final dateText = body['dateGiven']?.toString() ?? '';
    final day = dateText.length >= 10 ? dateText.substring(0, 10) : dateText;
    final type = body['componentType']?.toString() ?? '';
    final known = knownAssessmentIds.toSet();
    String? match;
    for (final component in components) {
      if (component is! Map) continue;
      if (component['type']?.toString() != type) continue;
      final assessments = component['assessments'];
      if (assessments is! List) continue;
      for (final raw in assessments) {
        if (raw is! Map) continue;
        final id = raw['id']?.toString();
        if (id == null || id.isEmpty || known.contains(id)) continue;
        if ((raw['title']?.toString().trim() ?? '') != title) continue;
        final rawMax = raw['maxScore'];
        if (max is num &&
            rawMax is num &&
            rawMax.toDouble() != max.toDouble()) {
          continue;
        }
        if ((raw['audience']?.toString() ?? 'regular') != audience) continue;
        final rawDate = raw['dateGiven']?.toString() ?? '';
        final rawDay = rawDate.length >= 10
            ? rawDate.substring(0, 10)
            : rawDate;
        if (day.isNotEmpty && rawDay.isNotEmpty && rawDay != day) continue;
        match = id;
      }
    }
    return match;
  }

  /// Finds the record a lost/5xx anecdotal POST may already have created. The
  /// create has no idempotency key on the server, so a blind retry after a
  /// dropped response would file the same confidential record twice. Matching
  /// the learner, category, incident text and observation instant is enough to
  /// adopt the existing row.
  Future<String?> reconcileAnecdotal({
    required Map<String, dynamic> body,
    String? schoolYearId,
    String? termId,
  }) async {
    final response = await api.dio.get(
      '/api/anecdotal/mine',
      options: Options(
        headers: {
          // A read-back must see the server, never a cached pre-create list.
          'x-zentra-fresh': '1',
          if (schoolYearId != null && schoolYearId.isNotEmpty)
            'x-school-year-id': schoolYearId,
          if (termId != null && termId.isNotEmpty) 'x-term-id': termId,
        },
        extra: {'outboxScope': true, 'cache': 'no-store'},
      ),
    );
    final data = response.data;
    final list = data is List
        ? data
        : data is Map && data['records'] is List
        ? data['records'] as List
        : null;
    if (list == null) return null;
    final studentId = body['studentId']?.toString() ?? '';
    final category = body['category']?.toString() ?? '';
    final incident = (body['descriptionOfIncident']?.toString() ?? '').trim();
    final when = body['observationDatetime']?.toString() ?? '';
    for (final raw in list) {
      if (raw is! Map) continue;
      if (raw['studentId']?.toString() != studentId) continue;
      if ((raw['category']?.toString() ?? '') != category) continue;
      if ((raw['incident']?.toString() ?? '').trim() != incident) continue;
      final rawWhen = raw['observationDatetime']?.toString() ?? '';
      if (when.isNotEmpty &&
          rawWhen.isNotEmpty &&
          !_sameInstant(when, rawWhen)) {
        continue;
      }
      final id = raw['id']?.toString();
      if (id != null && id.isNotEmpty) return id;
    }
    return null;
  }

  static bool _sameInstant(String a, String b) {
    final left = DateTime.tryParse(a);
    final right = DateTime.tryParse(b);
    if (left == null || right == null) return a == b;
    return left.toUtc() == right.toUtc();
  }

  /// Re-points every score op queued against [temp] at [real]. Used by the
  /// startup recovery for scores left behind by a pre-reconciliation build.
  Future<int> remapAssessmentScores(String owner, String temp, String real) =>
      _remapScorePaths(owner, temp, real);

  Future<int> _remapScorePaths(String owner, String temp, String real) async {
    if (!Hive.isBoxOpen(AppConfig.outboxBox)) return 0;
    final encoded = Uri.encodeComponent(real);
    var count = 0;
    for (final key in _box.keys.toList()) {
      final value = _box.get(key);
      if (value is! Map) continue;
      final op = Map<String, dynamic>.from(value);
      if (op['owner']?.toString() != owner) continue;
      final match = _scorePathPattern.firstMatch(op['path']?.toString() ?? '');
      if (match == null) continue;
      if (Uri.decodeComponent(match.group(1)!) != temp) continue;
      op['path'] = '/api/grades/assessments/$encoded/${match.group(2)}';
      await _box.put(key, op);
      count++;
    }
    return count;
  }

  /// Every assessment id already adopted for this owner. A later identical
  /// offline create must not adopt one of these rows again.
  static Set<String> _mappedAssessmentIds(Box history, String owner) {
    final prefix = '${Uri.encodeComponent(owner)}.assessment.';
    final ids = <String>{};
    for (final key in history.keys) {
      final name = key.toString();
      if (!name.startsWith(prefix)) continue;
      final value = history.get(key);
      if (value is String && value.isNotEmpty) ids.add(value);
    }
    return ids;
  }

  /// Applies every stored temp→real assessment mapping before the FIFO run, so
  /// score operations queued behind a synced create can never hit a stale id.
  Future<void> _applyAssessmentMappings(Box history) async {
    for (final key in _box.keys.toList()) {
      final value = _box.get(key);
      if (value is! Map) continue;
      final op = Map<String, dynamic>.from(value);
      final owner = op['owner']?.toString();
      if (owner == null) continue;
      final match = _scorePathPattern.firstMatch(op['path']?.toString() ?? '');
      if (match == null) continue;
      final temp = Uri.decodeComponent(match.group(1)!);
      final real = history.get(saveAssessmentMapKey(owner, temp));
      if (real is! String || real.isEmpty || real == temp) continue;
      op['path'] =
          '/api/grades/assessments/${Uri.encodeComponent(real)}/${match.group(2)}';
      await _box.put(key, op);
    }
  }

  Future<void> _markAttempted(dynamic key, Map<String, dynamic> op) async {
    final meta = op['meta'] is Map
        ? Map<String, dynamic>.from(op['meta'] as Map)
        : <String, dynamic>{};
    meta['attempted'] = true;
    op['meta'] = meta;
    await _box.put(key, op);
  }

  /// Assessments created offline and not yet acknowledged by the server.
  List<Map<String, dynamic>> pendingAssessmentCreates(String classId) {
    if (!Hive.isBoxOpen(AppConfig.outboxBox)) return const [];
    final path = assessmentCreatePath(classId);
    final result = <Map<String, dynamic>>[];
    for (final value in _box.values) {
      if (value is! Map) continue;
      final op = Map<String, dynamic>.from(value);
      if (op['method']?.toString().toUpperCase() != 'POST') continue;
      if (op['path'] != path) continue;
      result.add(op);
    }
    return result;
  }

  bool hasPendingAssessmentCreate(String assessmentId) {
    if (!Hive.isBoxOpen(AppConfig.outboxBox)) return false;
    for (final value in _box.values) {
      if (value is! Map) continue;
      final op = Map<String, dynamic>.from(value);
      if (op['method']?.toString().toUpperCase() != 'POST') continue;
      if (op['path']?.toString().endsWith('/assessments') != true) continue;
      if (_tempAssessmentId(op) == assessmentId) return true;
    }
    return false;
  }

  /// Removes specific queued operations (by their op ids). Used when the
  /// server permanently rejects a queued save and the teacher discards it, so
  /// one bad operation cannot keep blocking every later write.
  Future<void> discardOperations(Iterable<String> opIds) async {
    if (!Hive.isBoxOpen(AppConfig.outboxBox)) return;
    final ids = opIds.toSet();
    if (ids.isEmpty) return;
    final doomed = <dynamic>[];
    for (final key in _box.keys.toList()) {
      final value = _box.get(key);
      if (value is! Map) continue;
      final op = Map<String, dynamic>.from(value);
      if (ids.contains(op['opId']?.toString())) doomed.add(key);
    }
    if (doomed.isNotEmpty) await _box.deleteAll(doomed);
  }

  /// Removes a queued assessment and every score queued against it, so a
  /// permanent server rejection cannot keep blocking the FIFO queue.
  Future<void> discardAssessmentCreate(String assessmentId) async {
    if (!Hive.isBoxOpen(AppConfig.outboxBox)) return;
    final scorePath = assessmentScorePath(assessmentId);
    final doomed = <dynamic>[];
    for (final key in _box.keys.toList()) {
      final value = _box.get(key);
      if (value is! Map) continue;
      final op = Map<String, dynamic>.from(value);
      final path = op['path']?.toString() ?? '';
      final isCreate =
          path.endsWith('/assessments') &&
          _tempAssessmentId(op) == assessmentId;
      if (isCreate || path == scorePath) doomed.add(key);
    }
    if (doomed.isNotEmpty) await _box.deleteAll(doomed);
  }

  /// Concurrent sync taps share one FIFO run.
  Future<int> flush() =>
      _flight ??= _flush().whenComplete(() => _flight = null);

  Future<int> _flush() async {
    final owner = saveHistoryOwner(await api.accessToken());
    // Legacy operations with no provable owner must never replay into a
    // different account. Keep them for manual review, not automatic submission.
    if (owner == null) return 0;
    final history = await openSaveHistory();
    var done = 0;
    // A previous run may already know the real assessment id for these scores.
    await _applyAssessmentMappings(history);
    for (final key in _box.keys.toList()) {
      final value = _box.get(key);
      if (value is! Map) continue;
      final op = Map<String, dynamic>.from(value);
      if (op['owner'] != owner) continue;
      if (saveHistoryOwner(await api.accessToken()) != owner) break;
      final id = op['opId'] as String;
      final receiptKey = saveReceiptKey(owner, id);
      final receipt = history.get(receiptKey);
      if (receipt is Map && receipt['status'] == 'saved') {
        await _box.delete(key);
        continue;
      }
      try {
        final method = (op['method'] as String).toUpperCase();
        final path = op['path'] as String;
        final isCreate = _isAssessmentCreate(method, path);
        final temp = isCreate ? _tempAssessmentId(op) : null;
        final meta = op['meta'] is Map
            ? Map<String, dynamic>.from(op['meta'] as Map)
            : const <String, dynamic>{};
        if (isCreate && temp != null) {
          final mapped = history.get(saveAssessmentMapKey(owner, temp));
          if (mapped is String && mapped.isNotEmpty) {
            await _remapScorePaths(owner, temp, mapped);
            await history.put(receiptKey, {'status': 'saved'});
            await _box.delete(key);
            done++;
            continue;
          }
          // A previous attempt (or a lost 5xx response) may already have
          // created the row. Adopt the server row, never a duplicate.
          final classId =
              meta['classId']?.toString() ?? _classIdFromCreatePath(path);
          if (classId != null && classId.isNotEmpty) {
            final known = <String>{
              if (meta['knownAssessmentIds'] is List)
                ...(meta['knownAssessmentIds'] as List).map(
                  (value) => value.toString(),
                ),
              // Rows already adopted for another queued create must not be
              // adopted twice (two identical assessments created offline).
              ..._mappedAssessmentIds(history, owner),
            };
            final real = await reconcileAssessment(
              classId: classId,
              body: Map<String, dynamic>.from(op['body'] as Map),
              knownAssessmentIds: known.toList(),
              schoolYearId: op['schoolYearId']?.toString(),
              termId: op['termId']?.toString(),
            );
            if (real != null && real.isNotEmpty) {
              await history.put(saveAssessmentMapKey(owner, temp), real);
              await _remapScorePaths(owner, temp, real);
              await history.put(receiptKey, {'status': 'saved'});
              await _box.delete(key);
              done++;
              continue;
            }
          }
          // Persist before the POST: if the app dies after the server created
          // the row, the next run must reconcile, not retry blind.
          await _markAttempted(key, op);
        }
        if (_isAnecdotalCreate(method, path)) {
          // No server idempotency key: after a lost/5xx response, adopt the row
          // the server already wrote instead of filing a second confidential
          // record. The first attempt still just marks and posts.
          if (meta['attempted'] == true) {
            final real = await reconcileAnecdotal(
              body: Map<String, dynamic>.from(op['body'] as Map),
              schoolYearId: op['schoolYearId']?.toString(),
              termId: op['termId']?.toString(),
            );
            if (real != null && real.isNotEmpty) {
              await history.put(receiptKey, {'status': 'saved'});
              await _box.delete(key);
              done++;
              continue;
            }
          }
          await _markAttempted(key, op);
        }
        final body = Map<String, dynamic>.from(op['body'] as Map)
          ..['opId'] = id;
        final response = await api.dio.request(
          path,
          data: body,
          options: Options(
            method: method,
            headers: {
              if (op['termId'] != null) 'x-term-id': op['termId'],
              if (op['schoolYearId'] != null)
                'x-school-year-id': op['schoolYearId'],
            },
            extra: {'outboxScope': true, 'saveOwner': owner},
          ),
        );
        if (path == '/api/attendance/bulk' &&
            (response.data is! Map ||
                response.data['count'] != (body['records'] as List).length)) {
          throw const FormatException('Incomplete attendance acknowledgement');
        }
        if (isCreate && temp != null) {
          final data = response.data;
          final real = data is Map ? data['id']?.toString() : null;
          if (real != null && real.isNotEmpty && real != temp) {
            // The backend generated its own id: remember it and re-point every
            // score queued behind this create before they are flushed.
            await history.put(saveAssessmentMapKey(owner, temp), real);
            await _remapScorePaths(owner, temp, real);
          }
        }
        // Write the explicit receipt before deleting the operation. If closing
        // interrupts cleanup, the next sync won't resend an acknowledged row.
        await history.put(receiptKey, {'status': 'saved'});
        await _box.delete(key);
        done++;
      } catch (error) {
        await history.put(receiptKey, {
          'status': 'failed',
          'error': userMessage(error),
        });
        break;
      }
    }
    return done;
  }
}
