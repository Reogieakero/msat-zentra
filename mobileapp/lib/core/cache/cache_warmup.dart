// Zentra mobile — landing-read warmup.
//
// After sign-in (and after a term switch) the first tap should already have
// data. This asks the same Dio client for the handful of reads the landing
// screens use, so the cache is populated before the user navigates. It is
// best-effort: offline, signed-out and failed requests are all ignored.

import 'dart:async';

import 'package:connectivity_plus/connectivity_plus.dart';
import 'package:dio/dio.dart';

import '../api_client.dart';
import 'cache_policy.dart';
import 'query_cache.dart';

class CacheWarmup {
  static bool _running = false;
  static String? _doneFor;

  /// How many ADM case files the coordinator warmup saves. One case is one
  /// detail read; a board can hold dozens, so this stays small on purpose.
  static const _admCaseWarmLimit = 10;

  /// How many subjects get their Grade/Attendance Record saved. A term grid is
  /// normally 6–10 subjects and each costs two reads, so this is capped to keep
  /// the shared disk tier for the landing desks.
  static const _subjectWarmLimit = 8;

  /// Warms the reads for [role]/[portal] once per account + term. The landing
  /// screen's own request usually lands first; each path is skipped when its
  /// cache entry is already fresh, so warmup never duplicates that work.
  static Future<void> run({
    required ApiClient api,
    required String? userId,
    required String? role,
    required String? portal,
    required String? termId,
    required String? childId,
  }) async {
    if (userId == null || userId.isEmpty) return;
    final scope = '$userId|$role|$portal|$termId|$childId';
    if (_running || _doneFor == scope) return;
    _running = true;
    try {
      final connectivity = await Connectivity().checkConnectivity();
      if (connectivity.contains(ConnectivityResult.none)) return;

      final reads = <({String path, Map<String, dynamic>? query})>[];
      if (portal == 'student') {
        final term = _termQuery(termId);
        reads.addAll([
          (path: '/api/student/me', query: term),
          (path: '/api/student/terms', query: null),
          (path: '/api/student/home', query: term),
          (path: '/api/student/grades', query: term),
          (path: '/api/student/attendance', query: term),
          (path: '/api/student/schedule', query: term),
          (
            path: '/api/student/modules',
            query: {...?term, 'page': 1, 'pageSize': 15},
          ),
          (path: '/api/student/self-reflection', query: term),
          (path: '/api/student/sessions', query: null),
          (path: '/api/notifications/', query: null),
        ]);
      } else if (portal == 'parent') {
        final term = _termQuery(termId);
        reads.addAll([
          (path: '/api/parent/me', query: null),
          (path: '/api/parent/children', query: null),
          (path: '/api/notifications/', query: null),
        ]);
        if (childId != null && childId.isNotEmpty) {
          final base = '/api/parent/children/$childId';
          reads.addAll([
            (path: '$base/home', query: term),
            (path: '$base/grades', query: term),
            (path: '$base/attendance', query: term),
            (path: '$base/schedule', query: term),
            (
              path: '$base/modules',
              query: {...?term, 'page': 1, 'pageSize': 15},
            ),
            (path: '$base/sessions', query: null),
          ]);
        }
      } else if (role == 'adm_coordinator') {
        reads.addAll([
          (path: '/api/adm/dashboard', query: null),
          (path: '/api/adm/devices', query: null),
          (path: '/api/notifications/', query: null),
          (path: '/api/adm/settings/profile', query: null),
          // Every desk cohort, so the five boards paint on a cold offline
          // launch without the user having opened each filter online.
          (path: '/api/adm/referrals/all', query: const {'all': '1'}),
          for (final stage in const [
            'enrollment_monitoring',
            'completion',
            'certification',
            'principal_approval',
          ])
            (
              path: '/api/adm/referrals/all',
              query: {'all': '1', 'stage': stage},
            ),
          (path: '/api/adm/approvals', query: const {'all': '1'}),
        ]);
      } else if (role == 'adviser' || role == 'subject_teacher') {
        reads.addAll([
          (path: '/api/teacher/overview', query: const {'scope': 'critical'}),
          // The overview header's counts only — the full secondary gradebook
          // payload is fetched when the Gradebook desk opens, so signing in
          // does not race the landing screen with it.
          (path: '/api/teacher/overview', query: const {'scope': 'attention'}),
          (path: '/api/teacher/overview/insights', query: const {'days': 14}),
          (path: '/api/teacher/my-load', query: null),
          // Everything the offline gate, Bama, and attendance access need
          // before the first tap (see first_time_gate.dart).
          (path: '/api/teacher/schedule/teachers/me', query: null),
          (path: '/api/teacher/advisory/sections', query: null),
          (path: '/api/teacher/grade-flags/options', query: null),
          (path: '/api/academics/school-years', query: null),
          (path: '/api/notifications/', query: null),
        ]);
        if (role == 'adviser') {
          reads.add((path: '/api/teacher/advisory/students', query: null));
          // Bama asks for the advisory-scoped picker (`?scope=advisory`). The
          // cache key includes the query, so warming only the unscoped payload
          // left Bama with nothing to open on a cold offline launch.
          reads.add((
            path: '/api/teacher/grade-flags/options',
            query: const {'scope': 'advisory'},
          ));
          reads.add((
            path: '/api/teacher/advisory/self-reflections',
            query: null,
          ));
        }
      }

      _doneFor = scope;
      for (var i = 0; i < reads.length; i += 3) {
        final batch = reads.skip(i).take(3).toList();
        await Future.wait([
          for (final read in batch) _fetch(api, read.path, read.query),
        ]);
      }
      if (role == 'adviser' || role == 'subject_teacher') {
        await _warmClassRecords(api);
      }
      if (role == 'adm_coordinator') {
        await _warmAdmCases(api);
      }
      // Grade Record / Attendance Record: the learner's own detail screens are
      // the ones that must open with no signal after an app kill.
      if (portal == 'student') {
        await _warmLearnerRecords(
          api,
          gradesPath: '/api/student/grades',
          detailBase: '/api/student/subjects',
          term: _termQuery(termId),
        );
      } else if (portal == 'parent' &&
          childId != null &&
          childId.isNotEmpty) {
        await _warmLearnerRecords(
          api,
          gradesPath: '/api/parent/children/$childId/grades',
          detailBase: '/api/parent/children/$childId/subjects',
          term: _termQuery(termId),
        );
      }
    } catch (_) {
      // Warmup is an optimization; a failure must never block the app.
    } finally {
      _running = false;
    }
  }

  /// Allows a new account/term to warm even when the previous warmup used the
  /// same role (sign-out then sign-in as another teacher, for example).
  static void reset() => _doneFor = null;

  /// Persists the teacher's class records so Class List / Gradebook open on a
  /// cold offline launch. Bounded so the disk tier (4 MB) keeps the landing
  /// reads; classes opened later still write through on their own read.
  static Future<void> _warmClassRecords(ApiClient api) async {
    try {
      final response = await api.dio.get<dynamic>('/api/teacher/my-load');
      final data = response.data;
      if (data is! Map) return;
      final classes = data['classes'];
      if (classes is! List) return;
      final ids = <String>[];
      for (final row in classes.take(6)) {
        if (row is! Map) continue;
        final subject = row['subjectId'];
        final section = row['sectionId'];
        if (subject is String && section is String) {
          ids.add('$subject|$section');
        }
      }
      for (var i = 0; i < ids.length; i += 3) {
        await Future.wait([
          for (final id in ids.skip(i).take(3))
            _fetch(
              api,
              '/api/teacher/grading/classes/${Uri.encodeComponent(id)}',
              null,
            ),
        ]);
      }
    } catch (_) {
      // Best effort: a screen that cannot be warmed still loads online.
    }
  }

  /// Saves the newest case files so a coordinator can open a learner record on
  /// a cold offline launch. Deliberately small (each case is one detail read
  /// against a board that can hold dozens) and never refetched once saved, so
  /// an app resume does not multiply the reads.
  static Future<void> _warmAdmCases(ApiClient api) async {
    try {
      final response = await api.dio.get<dynamic>(
        '/api/adm/referrals/all',
        queryParameters: const {'all': '1'},
      );
      final data = response.data;
      if (data is! Map) return;
      final rows = data['rows'];
      if (rows is! List) return;
      final ids = <String>[];
      for (final row in rows) {
        if (ids.length >= _admCaseWarmLimit) break;
        if (row is! Map) continue;
        final id = row['id'];
        if (id is String && id.isNotEmpty) ids.add(id);
      }
      for (var i = 0; i < ids.length; i += 3) {
        await Future.wait([
          for (final id in ids.skip(i).take(3)) ...[
            _fetch(
              api,
              '/api/adm/case/${Uri.encodeComponent(id)}',
              null,
              onlyIfSaved: true,
            ),
            _fetch(
              api,
              '/api/adm/cases/${Uri.encodeComponent(id)}',
              null,
              onlyIfSaved: true,
            ),
          ],
        ]);
      }
    } catch (_) {
      // Best effort: a case that cannot be warmed still loads online.
    }
  }

  /// Saves each subject's Grade Record and Attendance Record so both detail
  /// screens open from the disk copy on a cold offline launch. Bounded and
  /// best-effort like the class-record warmup; a saved entry is refreshed on
  /// its own read, so this only needs to run once per account + term.
  static Future<void> _warmLearnerRecords(
    ApiClient api, {
    required String gradesPath,
    required String detailBase,
    required Map<String, dynamic>? term,
  }) async {
    try {
      final response = await api.dio.get<dynamic>(
        gradesPath,
        queryParameters: term,
      );
      final data = response.data;
      if (data is! Map) return;
      final grades = data['grades'];
      if (grades is! List) return;
      final ids = <String>[];
      for (final row in grades) {
        if (ids.length >= _subjectWarmLimit) break;
        if (row is! Map) continue;
        final id = row['subjectId'];
        if (id is String && id.isNotEmpty && !ids.contains(id)) ids.add(id);
      }
      for (var i = 0; i < ids.length; i += 3) {
        await Future.wait([
          for (final id in ids.skip(i).take(3)) ...[
            _fetch(api, '$detailBase/${Uri.encodeComponent(id)}/record', term),
            _fetch(
              api,
              '$detailBase/${Uri.encodeComponent(id)}/attendance',
              term,
            ),
          ],
        ]);
      }
    } catch (_) {
      // Best effort: a record that cannot be warmed still loads online.
    }
  }

  static Map<String, dynamic>? _termQuery(String? termId) =>
      termId == null || termId.isEmpty ? null : {'termId': termId};

  static Future<void> _fetch(
    ApiClient api,
    String path,
    Map<String, dynamic>? query, {
    bool onlyIfSaved = false,
  }) async {
    final cache = QueryCache.active;
    if (cache != null) {
      final policy = cachePolicyForGet(path);
      final key = cache.keyFor(
        RequestOptions(path: path, method: 'GET', queryParameters: query),
      );
      if (policy != null && key != null) {
        final entry = cache.read(key, policy);
        // `onlyIfSaved` keeps a case already on disk from being re-downloaded
        // on every resume; the default still refreshes an aged landing read.
        if (entry != null && (onlyIfSaved || cache.isFresh(entry, policy))) {
          return;
        }
      }
    }
    try {
      await api.dio.get<dynamic>(path, queryParameters: query);
    } on DioException {
      // Missing data / not placed yet: the screen owns that message.
    }
  }
}
