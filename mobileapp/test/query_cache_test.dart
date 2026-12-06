import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:hive_flutter/hive_flutter.dart';
import 'package:zentra_mobile/core/cache/cache_policy.dart';
import 'package:zentra_mobile/core/cache/query_cache.dart';
import 'package:zentra_mobile/core/config.dart';

const _storeBox = 'zentra.test.query';

QueryCache makeCache({
  String user = 'user-1',
  String role = 'adviser',
  String? year = 'year-1',
  String? term = 'term-1',
}) {
  final portal = Hive.box(AppConfig.portalBox);
  final termBox = Hive.box(AppConfig.termScopeBox);
  portal.put('userId', user);
  portal.put('role', role);
  if (year == null) {
    termBox.delete('schoolYearId');
  } else {
    termBox.put('schoolYearId', year);
  }
  if (term == null) {
    termBox.delete('termId');
  } else {
    termBox.put('termId', term);
  }
  return QueryCache(
    box: Hive.box(_storeBox),
    portalBox: portal,
    termBox: termBox,
    schema: 1,
  );
}

RequestOptions req({
  String path = '/api/teacher/advisory/students',
  Map<String, dynamic>? query,
}) => RequestOptions(path: path, method: 'GET', queryParameters: query);

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  setUpAll(() async {
    await Hive.openBox(_storeBox, bytes: Uint8List(0));
    await Hive.openBox(AppConfig.portalBox, bytes: Uint8List(0));
    await Hive.openBox(AppConfig.termScopeBox, bytes: Uint8List(0));
  });

  setUp(() async {
    await Hive.box(_storeBox).clear();
    QueryCache.install(null);
  });

  tearDownAll(() async {
    QueryCache.install(null);
    await Hive.close();
  });

  test('policy allowlist covers the desks and excludes documents', () {
    final overview = cachePolicyForGet('/api/teacher/overview');
    expect(overview, isNotNull);
    expect(overview!.disk, isTrue);

    final myLoad = cachePolicyForGet('/api/teacher/my-load');
    expect(myLoad, isNotNull);

    final roster = cachePolicyForGet('/api/teacher/advisory/students');
    expect(roster, isNotNull);

    // Class Record / Class List survive a cold offline launch.
    final gradebook = cachePolicyForGet('/api/teacher/grading/classes/a%7Cb');
    expect(gradebook, isNotNull);
    expect(gradebook!.disk, isTrue);
    expect(gradebook.maxStale, const Duration(days: 30));

    // The score editor reads one assessment + its marks; it reopens as often as
    // the Class Record and must paint offline too.
    final scores = cachePolicyForGet(
      '/api/teacher/grading/classes/a%7Cb/assessments/quiz-1',
    );
    expect(scores, isNotNull);
    expect(scores!.disk, isTrue);
    expect(scores.ttl, const Duration(minutes: 2));
    expect(scores.maxStale, const Duration(days: 30));

    final attendanceRoster = cachePolicyForGet(
      '/api/attendance/section-roster',
    );
    expect(attendanceRoster!.ttl, const Duration(seconds: 60));
    expect(attendanceRoster.disk, isTrue);

    final matrix = cachePolicyForGet('/api/attendance/section-subject-matrix');
    expect(matrix!.ttl, const Duration(seconds: 60));

    // Marks stay live: the sheet and history poll every 20s.
    final days = cachePolicyForGet('/api/attendance/subject-days');
    expect(days!.ttl, const Duration(seconds: 60));
    final marks = cachePolicyForGet('/api/teacher/advisory/attendance');
    expect(marks!.ttl, const Duration(seconds: 15));
    expect(marks.disk, isTrue);
    expect(marks.maxStale, const Duration(days: 3));

    final pdf = cachePolicyForGet('/api/anecdotal/abc/pdf');
    expect(pdf, isNull);
    expect(cachePolicyForGet('/api/teacher/settings/photo'), isNull);
    expect(cachePolicyForGet('/api/auth/login'), isNull);
    expect(cachePolicyForGet('/api/student/home'), isNotNull);
    expect(cachePolicyForGet('/api/parent/children/abc/home'), isNotNull);
    expect(cachePolicyForGet('/api/parent/children'), isNotNull);
  });

  test(
    'the coordinator case file and documents survive a cold offline launch',
    () {
      // Case/student files, history and the approvals source are disk-backed:
      // an app kill must not turn a saved learner record into an error.
      for (final path in [
        '/api/adm/case/profile-1',
        '/api/adm/cases/profile-1',
        '/api/adm/history',
        '/api/adm/meetings/meeting-1',
        '/api/adm/referral/ref-1/meetings',
        '/api/adm/profile-1/meetings',
        '/api/adm/approvals',
        '/api/adm/staff',
        '/api/adm/dashboard',
        '/api/adm/devices',
      ]) {
        final policy = cachePolicyForGet(path);
        expect(policy, isNotNull, reason: path);
        expect(policy!.disk, isTrue, reason: path);
        expect(policy.maxStale, const Duration(days: 30), reason: path);
      }

      // The adviser's own monitoring board keeps its existing policy.
      expect(cachePolicyForGet('/api/adm/my-cases'), isNotNull);
      expect(cachePolicyForGet('/api/adm/my-cases/abc'), isNotNull);

      // PDFs stay out of the JSON store: they live in the document store.
      expect(cachePolicyForGet('/api/referrals/ref-1/gcform03.pdf'), isNull);
    },
  );

  test('learner Grade/Attendance Record survive a cold offline launch', () {
    // Both detail screens are the point of the offline copy: an app kill must
    // not turn a learner's saved record into an error screen. Student and
    // guardian read the same screens, so both paths are disk-backed.
    for (final path in [
      '/api/student/subjects/subject-1/record',
      '/api/student/subjects/subject-1/attendance',
      '/api/parent/children/child-1/subjects/subject-1/record',
      '/api/parent/children/child-1/subjects/subject-1/attendance',
    ]) {
      final policy = cachePolicyForGet(path);
      expect(policy, isNotNull, reason: path);
      expect(policy!.disk, isTrue, reason: path);
      expect(policy.maxStale, const Duration(days: 30), reason: path);
      expect(policy.mode, CacheMode.grace, reason: path);
    }

    // Documents and exports still never land in the JSON store.
    expect(cachePolicyForGet('/api/student/subjects/1/record.pdf'), isNull);
  });

  test('keys are scoped by account, role, term and query order', () {
    final cache = makeCache();
    final base = cache.keyFor(req());
    expect(base, isNotNull);
    expect(cache.keyFor(req()), base);

    portalUserId('user-2');
    expect(cache.keyFor(req()), isNot(base));

    final other = makeCache(term: 'term-2');
    expect(other.keyFor(req()), isNot(base));

    final coordinator = makeCache(role: 'adm_coordinator');
    expect(coordinator.keyFor(req()), isNot(base));

    final cache3 = makeCache();
    expect(
      cache3.keyFor(req(query: {'b': 2, 'a': 1})),
      cache3.keyFor(req(query: {'a': 1, 'b': 2})),
    );
    expect(
      cache3.keyFor(req(query: {'a': 1})),
      isNot(cache3.keyFor(req(query: {'a': 2}))),
    );
  });

  test('long cache keys stay inside Hive\'s 255-byte limit', () {
    // Hive writes a string key's byte length in one byte. A longer key wraps
    // the length, the remainder is read as the value, and the next cold start
    // cannot open the box (the "white screen" report).
    final cache = makeCache();
    final longQuery = {
      'sectionId': '11111111-1111-1111-1111-111111111111',
      'subjectId': '22222222-2222-2222-2222-222222222222',
      'date': '2026-12-02',
      'slot': 1,
      'teacherId': '33333333-3333-3333-3333-333333333333',
      'schoolYearId': '44444444-4444-4444-4444-444444444444',
      'termId': '55555555-5555-5555-5555-555555555555',
      'extra': List.generate(20, (i) => 'value-$i').join(','),
    };
    String attendance(Map<String, dynamic> query) => cache.keyFor(
      req(path: '/api/teacher/advisory/attendance', query: query),
    )!;

    final key = attendance(longQuery);
    expect(utf8.encode(key).length, lessThanOrEqualTo(255));
    // The readable prefix survives, so account/term/path invalidation matches.
    expect(
      key,
      startsWith(
        'v1|user-1|adviser|year-1|term-1|GET|/api/teacher/advisory/attendance',
      ),
    );
    expect(attendance(longQuery), key);
    final changed = attendance({...longQuery, 'date': '2026-12-03'});
    expect(changed, isNot(key));
    expect(utf8.encode(changed).length, lessThanOrEqualTo(255));
  });

  test('no cached identity means no cache key', () {
    final cache = makeCache();
    Hive.box(AppConfig.portalBox).delete('userId');
    expect(cache.keyFor(req()), isNull);
  });

  test('freshness, resume staleness and maxStale', () {
    final cache = makeCache();
    final key = cache.keyFor(req())!;
    final policy = const CachePolicy(
      ttl: Duration(minutes: 1),
      mode: CacheMode.grace,
    );
    final entry = cache.write(key, '/api/teacher/advisory/students', {
      'students': [],
    }, policy);
    expect(entry, isNotNull);
    expect(cache.isFresh(entry!, policy), isTrue);
    expect(cache.read(key, policy)!.body, contains('students'));

    cache.markResumed();
    expect(cache.isFresh(entry, policy), isFalse);

    final expired = const CachePolicy(
      ttl: Duration(minutes: 1),
      mode: CacheMode.grace,
      maxStale: Duration.zero,
    );
    cache.markResumed();
    expect(cache.read(key, expired), isNull);
  });

  test('a write marks reads stale but never drops them', () {
    final cache = makeCache();
    final key = cache.keyFor(req())!;
    final entry = cache.write(key, '/api/teacher/advisory/students', {
      'students': [],
    }, _policy);
    expect(cache.isFresh(entry!, _policy), isTrue);

    final epoch = cache.epoch;
    cache.markAllStale();

    expect(cache.epoch, greaterThan(epoch));
    expect(cache.isFresh(entry, _policy), isFalse, reason: 'must revalidate');
    // Offline-first: the payload is still there for the fallback read.
    expect(cache.read(key, _policy), isNotNull);
  });

  test('purging one account leaves the other account readable', () {
    final cache = makeCache(user: 'user-1');
    final keyA = cache.keyFor(req())!;
    cache.write(keyA, '/api/teacher/advisory/students', {'a': 1}, _policy);
    portalUserId('user-2');
    final keyB = cache.keyFor(req())!;
    cache.write(keyB, '/api/teacher/advisory/students', {'b': 2}, _policy);

    cache.purgeCurrentUser();
    expect(cache.read(keyB, _policy), isNull);
    expect(cache.read(keyA, _policy), isNotNull);
  });

  test('path invalidation only drops the matching reads', () {
    final cache = makeCache();
    final students = cache.keyFor(req())!;
    final inbox = cache.keyFor(req(path: '/api/notifications/'))!;
    cache.write(students, '/api/teacher/advisory/students', {'a': 1}, _policy);
    cache.write(inbox, '/api/notifications/', {'rows': []}, _policy);

    cache.invalidatePath('/api/notifications');
    expect(cache.read(students, _policy), isNotNull);
    expect(cache.read(inbox, _policy), isNull);
  });

  test('push invalidation drops the inbox and the source reads', () {
    final cache = makeCache();
    final inbox = cache.keyFor(req(path: '/api/notifications/'))!;
    final interventions = cache.keyFor(
      req(path: '/api/teacher/advisory/interventions'),
    )!;
    final students = cache.keyFor(req())!;
    cache.write(inbox, '/api/notifications/', {'rows': []}, _policy);
    cache.write(interventions, '/api/teacher/advisory/interventions', {
      'rows': [],
    }, _policy);
    cache.write(students, '/api/teacher/advisory/students', {
      'rows': [],
    }, _policy);

    cache.invalidateForNotification(
      sourceTable: 'interventions',
      type: 'intervention_detected',
    );
    expect(cache.read(inbox, _policy), isNull);
    expect(cache.read(interventions, _policy), isNull);
    expect(cache.read(students, _policy), isNotNull);
  });

  test('learner notifications drop guardian and student reads', () {
    final cache = makeCache(user: 'parent-1', role: 'parent');
    final inbox = cache.keyFor(req(path: '/api/notifications/'))!;
    final grades = cache.keyFor(
      req(path: '/api/parent/children/child-1/grades'),
    )!;
    final teacherRoster = cache.keyFor(req())!;
    cache.write(inbox, '/api/notifications/', {'rows': []}, _policy);
    cache.write(grades, '/api/parent/children/child-1/grades', {
      'subjects': [],
    }, _policy);
    cache.write(teacherRoster, '/api/teacher/advisory/students', {
      'rows': [],
    }, _policy);

    cache.invalidateForNotification(
      sourceTable: 'final_grades',
      type: 'learner_grade_locked',
    );
    expect(cache.read(inbox, _policy), isNull);
    expect(cache.read(grades, _policy), isNull);
    expect(cache.read(teacherRoster, _policy), isNotNull);
  });

  test(
    'disk tier survives a new store instance and prunes old schemas',
    () async {
      final cache = makeCache();
      final key = cache.keyFor(req(path: '/api/teacher/overview'))!;
      cache.write(key, '/api/teacher/overview', {
        'kpi': {},
      }, _policy.copyWith(disk: true));

      final reopened = makeCache();
      final hit = reopened.read(key, _policy.copyWith(disk: true));
      expect(hit, isNotNull);
      expect(hit!.body, contains('kpi'));

      await Hive.box(_storeBox)
          .put('v0|legacy', {'v': 0, 'at': 0, 'ms': 1, 'b': '{}'});
      await reopened.pruneOnBoot();
      expect(Hive.box(_storeBox).get('v0|legacy'), isNull);
    },
  );

  test('term change only keeps the selected teacher scope', () {
    final cache = makeCache(term: 'term-1');
    final term1 = cache.keyFor(req(path: '/api/teacher/overview'))!;
    cache.write(term1, '/api/teacher/overview', {'term': 1}, _policy);

    Hive.box(AppConfig.termScopeBox).put('termId', 'term-2');
    cache.onTermChanged();
    expect(cache.read(term1, _policy), isNull);

    final term2 = cache.keyFor(req(path: '/api/teacher/overview'))!;
    cache.write(term2, '/api/teacher/overview', {'term': 2}, _policy);
    expect(cache.read(term2, _policy), isNotNull);
  });

  test('oversized payloads are not stored', () {
    final cache = makeCache();
    final key = cache.keyFor(req(path: '/api/teacher/overview'))!;
    final huge = {'rows': List.filled(600000, 'x').join()};
    expect(cache.write(key, '/api/teacher/overview', huge, _policy), isNull);
    expect(cache.read(key, _policy), isNull);
  });
}

const _policy = CachePolicy(ttl: Duration(minutes: 1), mode: CacheMode.grace);

void portalUserId(String id) => Hive.box(AppConfig.portalBox).put('userId', id);
