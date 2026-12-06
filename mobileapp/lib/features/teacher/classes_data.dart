import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';

import '../../core/api_client.dart';
import '../../core/cache/cache_policy.dart';
import '../../core/cache/query_cache.dart';
import '../../core/session.dart';
import '../../shared/models.dart';
import '../adviser/schedule_timing.dart';

class TeachingClass {
  TeachingClass(Map<String, dynamic> json)
    : subjectId = json['subjectId'] as String,
      sectionId = json['sectionId'] as String,
      subject = json['subjectName'] as String,
      section = json['sectionName'] as String,
      grade = json['gradeLevel'] as String;

  final String subjectId, sectionId, subject, section, grade;
  String get id => '$subjectId|$sectionId';
}

class TeachingPeriod {
  TeachingPeriod(Map<String, dynamic> json)
    : day = json['day'] as int,
      period = json['period'] as int,
      subjectId = (json['subject'] as Map)['id'] as String,
      sectionId = (json['section'] as Map)['id'] as String;

  final int day, period;
  final String subjectId, sectionId;
  String get classId => '$subjectId|$sectionId';
}

class TeachingWeek {
  TeachingWeek({
    required this.classes,
    required this.periods,
    required this.config,
    this.noClassDays = const [],
    this.linked = true,
  });
  final List<TeachingClass> classes;
  final List<TeachingPeriod> periods;
  final SchoolDayConfig config;

  /// False when this login has not claimed a teacher-name row yet, so the desk
  /// can show the link card instead of an empty published grid.
  final bool linked;

  /// Administrator no-class declarations inside the loaded term.
  final List<PortalNoClassDay> noClassDays;

  /// The declaration covering [date], if the administrator declared one.
  PortalNoClassDay? noClassOn(DateTime date) {
    final key = DateFormat('yyyy-MM-dd').format(date);
    for (final day in noClassDays) {
      if (day.date == key) return day;
    }
    return null;
  }
}

// Kept alive for the app session: the Class desk and the Overview share this
// published load, so returning to Class paints the last grid instantly instead
// of re-fetching behind the shimmer. Freshness comes from the Class desk's 20s
// poll, pull-to-refresh, and the Overview's own reload (which invalidates it);
// auth and term changes still recompute it through the watched providers.
// `keepAlive()` instead of dropping `autoDispose` keeps the provider's runtime
// type stable, so this change can hot-reload.
final teachingWeekProvider = FutureProvider.autoDispose<TeachingWeek>((
  ref,
) async {
  ref.keepAlive();
  final auth = ref.watch(authProvider);
  final term = ref.watch(termProvider);
  if (!auth.loggedIn ||
      (auth.role != 'adviser' && auth.role != 'subject_teacher')) {
    throw ApiException(
      'FORBIDDEN',
      'Sign in as a teacher to view your classes.',
    );
  }
  if (term == null) {
    throw ApiException('NO_TERM', 'Select a school year and term.');
  }
  final api = ref.watch(apiClientProvider);
  final cancel = CancelToken();
  ref.onDispose(() => cancel.cancel());
  try {
    final response = await api.dio.get(
      // Strict term scope: this desk only needs the selected term's published
      // grid, never a prior term's stand-in classes.
      '/api/teacher/my-load?strict=1',
      cancelToken: cancel,
      // The Class desk must never paint a stale pre-publish payload: the read
      // cache can hold an empty load from before the admin published (or from
      // before this account's teacher name was linked), and a background
      // refresh can be swallowed while offline. Revalidate on every open/poll
      // like the web desk does after a realtime invalidation.
      options: Options(headers: {'x-zentra-fresh': '1'}),
    );
    final json = Map<String, dynamic>.from(response.data as Map);
    return parseTeachingWeek(json);
  } on DioException catch (error) {
    throw api.toApiException(error);
  }
});

/// Parses one `/api/teacher/my-load` payload. Shared with the offline Grades
/// screen, which feeds it the payload already saved on this phone.
TeachingWeek parseTeachingWeek(Map<String, dynamic> json) {
  final classes = [
    for (final raw in json['classes'] as List)
      TeachingClass(Map<String, dynamic>.from(raw as Map)),
  ];
  final periods =
      [
        for (final raw in json['slots'] as List)
          TeachingPeriod(Map<String, dynamic>.from(raw as Map)),
      ]..sort((a, b) {
        final day = a.day.compareTo(b.day);
        return day == 0 ? a.period.compareTo(b.period) : day;
      });
  final config = SchoolDayConfig.fromJson(
    Map<String, dynamic>.from(json['config'] as Map),
  );
  final noClassDays = [
    for (final raw in (json['noClassDays'] as List? ?? []))
      PortalNoClassDay.fromJson(Map<String, dynamic>.from(raw as Map)),
  ];
  if (periods.any(
    (slot) =>
        slot.day < 1 ||
        slot.day > 7 ||
        slot.period < 0 ||
        slot.period >= config.periods.length ||
        !classes.any((entry) => entry.id == slot.classId),
  )) {
    throw const FormatException('Invalid published teaching schedule');
  }
  return TeachingWeek(
    classes: classes,
    periods: periods,
    config: config,
    noClassDays: noClassDays,
    linked: json['linked'] as bool? ?? true,
  );
}

/// The last `/api/teacher/my-load` payload saved on this phone, read with no
/// network attempt at all. The normal provider waits on a fresh request (with
/// the 20s connect timeout on a dead network); the offline Grades screen must
/// paint now, so it reads the read cache directly. The `strict=1` load the
/// Class desk writes is preferred, with the plain warmup payload as fallback.
final cachedTeachingWeekProvider = Provider<TeachingWeek?>((ref) {
  final cache = QueryCache.active;
  if (cache == null) return null;
  const attempts = [
    {
      'path': '/api/teacher/my-load',
      'query': {'strict': '1'},
    },
    {'path': '/api/teacher/my-load', 'query': null},
  ];
  for (final attempt in attempts) {
    final path = attempt['path'] as String;
    final policy = cachePolicyForGet(path);
    final key = cache.keyFor(
      RequestOptions(
        path: path,
        method: 'GET',
        queryParameters: (attempt['query'] as Map<String, dynamic>?) ?? const {},
      ),
    );
    if (policy == null || key == null) continue;
    final entry = cache.read(key, policy);
    if (entry == null) continue;
    try {
      // The store keeps the payload as its JSON text, the same body the
      // interceptor decodes for a cached GET.
      final body = jsonDecode(entry.body);
      if (body is! Map) continue;
      return parseTeachingWeek(Map<String, dynamic>.from(body));
    } catch (_) {
      // A payload from an older app version: fall through to the next cache
      // key instead of throwing at the offline desk.
    }
  }
  return null;
});
